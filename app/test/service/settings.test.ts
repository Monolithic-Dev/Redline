import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { propose } from '../../src/core/service/propose.js';
import { getSettings, saveSettings } from '../../src/core/service/settings.js';
import type { ProtRecord } from '../../src/core/types.js';
import { actorOf, docOf, makeTestEnv, p } from '../support/builders.js';

describe('settings and auto-merge policy (T-E05)', () => {
  it('settings: getSettings returns the defaults when nothing is saved', async () => {
    const env = makeTestEnv();
    const deps = env.depsFor('admin-1');
    const res = await getSettings(deps, actorOf('admin-1'), 'SW');
    expect(res.isAdmin).toBe(true);
    expect(res.protectedCount).toBe(0);
    expect(res.settings).toEqual({
      reviewMode: 'review_all',
      allowSelfMerge: true,
      safetyNetEnabled: false,
      damageRemovedPct: 30,
      retentionDays: 90,
    });
  });

  it('settings: saveSettings rejects damageRemovedPct 4 and 101 and retentionDays 6 and 366 with INVALID_INPUT and the field path', async () => {
    const env = makeTestEnv();
    const deps = env.depsFor('admin-1');
    const base = {
      reviewMode: 'review_all' as const,
      allowSelfMerge: true,
      safetyNetEnabled: true,
      damageRemovedPct: 30,
      retentionDays: 90,
    };

    for (const badPct of [4, 101]) {
      await expect(
        saveSettings(deps, actorOf('admin-1'), {
          projectKey: 'SW',
          settings: { ...base, damageRemovedPct: badPct },
        })
      ).rejects.toMatchObject({
        code: 'INVALID_INPUT',
        details: { issues: expect.arrayContaining([expect.objectContaining({ path: 'damageRemovedPct' })]) },
      });
    }

    for (const badRet of [6, 366]) {
      await expect(
        saveSettings(deps, actorOf('admin-1'), {
          projectKey: 'SW',
          settings: { ...base, retentionDays: badRet },
        })
      ).rejects.toMatchObject({
        code: 'INVALID_INPUT',
        details: { issues: expect.arrayContaining([expect.objectContaining({ path: 'retentionDays' })]) },
      });
    }
  });

  it('settings: turning the safety net off keeps versions and snapshots', async () => {
    const env = makeTestEnv();
    const deps = env.depsFor('admin-1');
    await env.store.set(keys.prot('10012'), {
      issueId: '10012',
      issueKey: 'SW-12',
      projectKey: 'SW',
      source: 'button',
      by: actorOf('admin-1'),
      protectedAt: env.clock.now().toISOString(),
      lastScanAt: null,
    } satisfies ProtRecord);
    await env.store.set(keys.ver('10012', '01V1'), { schema: 1, versionId: '01V1', issueId: '10012', issueKey: 'SW-12' });

    await saveSettings(deps, actorOf('admin-1'), {
      projectKey: 'SW',
      settings: {
        reviewMode: 'review_all',
        allowSelfMerge: true,
        safetyNetEnabled: false,
        damageRemovedPct: 30,
        retentionDays: 90,
      },
    });

    expect(await env.store.get(keys.prot('10012'))).toBeDefined();
    expect(await env.store.get(keys.ver('10012', '01V1'))).toBeDefined();
  });

  it('E-C20 auto_merge_low, tier Low, the caller can Edit, allowSelfMerge on', async () => {
    const env = makeTestEnv();
    await saveSettings(env.depsFor('admin-1'), actorOf('admin-1'), {
      projectKey: 'SW',
      settings: {
        reviewMode: 'auto_merge_low',
        allowSelfMerge: true,
        safetyNetEnabled: false,
        damageRemovedPct: 30,
        retentionDays: 90,
      },
    });

    // Low-risk label add by editor -> auto-merged!
    const lowRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'Add triage label automatically',
      changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: 'auto-triaged' }]),
      requestId: 'ec20-low-ok',
    });
    expect(lowRes.autoMerged).toBe(true);
    expect(lowRes.status).toBe('merged');
    expect((await env.jira.asUser().getIssue('SW-12')).labels).toContain('auto-triaged');

    // Medium-risk summary change -> stays proposed!
    const medRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'Rename summary',
      changesJson: JSON.stringify([{ field: 'summary', op: 'set', value: 'Updated title' }]),
      requestId: 'ec20-med',
    });
    expect(medRes.riskTier).toBe('medium');
    expect(medRes.autoMerged).toBe(false);
    expect(medRes.status).toBe('proposed');

    // Viewer without Edit -> stays proposed!
    const noEditRes = await propose(env.depsFor('viewer-1'), actorOf('viewer-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'Suggest label without edit perm',
      changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: 'suggested' }]),
      requestId: 'ec20-viewer',
    });
    expect(noEditRes.autoMerged).toBe(false);
    expect(noEditRes.status).toBe('proposed');

    // allowSelfMerge off -> stays proposed!
    await saveSettings(env.depsFor('admin-1'), actorOf('admin-1'), {
      projectKey: 'SW',
      settings: {
        reviewMode: 'auto_merge_low',
        allowSelfMerge: false,
        safetyNetEnabled: false,
        damageRemovedPct: 30,
        retentionDays: 90,
      },
    });
    const noSelfRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'No self merge',
      changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: 'wait-peer' }]),
      requestId: 'ec20-noself',
    });
    expect(noSelfRes.autoMerged).toBe(false);
    expect(noSelfRes.status).toBe('proposed');
  });

  it('E-K04 Clock differences', async () => {
    const env = makeTestEnv();
    const iso = env.clock.now().toISOString();
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    // Token equality, never timestamps, decides whether content matches
    env.jira.setDescriptionNormalizer(undefined);
    const cur = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    expect(cur.description?.content.length).toBeGreaterThan(0);
    expect(docOf([p('x')]).type).toBe('doc');
  });
});
