import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { FIELD_MAX_BYTES, MAX_VERSIONS_PER_ISSUE } from '../../src/core/limits.js';
import { ensureBaseline, recordVersion, type VLastRecord } from '../../src/core/safety/versions.js';
import { handleIssueUpdated } from '../../src/core/safety/events.js';
import { listAllByPrefix } from '../../src/core/service/lock.js';
import { merge } from '../../src/core/service/merge.js';
import { propose } from '../../src/core/service/propose.js';
import type { DamageFlag, VersionRecord } from '../../src/core/types.js';
import { actorOf, docOf, issueWith, makeTestEnv, p, proposeInput } from '../support/builders.js';

describe('versions and snapshots storage (T-E01)', () => {
  async function enableSafetyNet(env: ReturnType<typeof makeTestEnv>, thresholdPct = 30) {
    await env.store.set(keys.cfg('SW'), {
      schema: 1,
      projectKey: 'SW',
      reviewMode: 'review_all',
      allowSelfMerge: true,
      safetyNetEnabled: true,
      damageRemovedPct: thresholdPct,
      retentionDays: 90,
      updatedAt: env.clock.now().toISOString(),
      scan: {},
    });
  }

  function updateIssue(
    env: ReturnType<typeof makeTestEnv>,
    key: string,
    patch: Partial<{ description: ReturnType<typeof docOf>; updated: string }>
  ) {
    const cur = env.jira.getStoredIssue(key)!;
    env.jira.seedIssue({ ...cur, ...patch });
  }

  it('versions: an equal-token event records nothing', async () => {
    const env = makeTestEnv();
    const deps = env.depsFor('user-1');
    const issue = await deps.jira.asUser().getIssue('SW-12');
    const base = await ensureBaseline(deps, issue, 'button', actorOf('user-1'));
    expect(base.created).toBe(true);

    const beforeWrites = env.store.callCounts.set + env.store.callCounts.transact;
    const second = await recordVersion(deps, {
      issue,
      actor: actorOf('user-2'),
      source: 'event',
    });
    expect(second.recorded).toBe(false);
    expect(env.store.callCounts.set + env.store.callCounts.transact).toBe(beforeWrites);
  });

  it('versions: a changed description records ver, vlast and one snapshot in one transact', async () => {
    const env = makeTestEnv();
    const deps = env.depsFor('user-1');
    const initial = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, initial, 'button', actorOf('user-1'));

    updateIssue(env, 'SW-12', {
      description: docOf(['Updated description text only.']),
      updated: '2026-12-03T10:05:00.000Z',
    });
    const updated = await deps.jira.asUser().getIssue('SW-12');

    const txBefore = env.store.callCounts.transact;
    const rec = await recordVersion(deps, {
      issue: updated,
      actor: actorOf('user-2'),
      source: 'event',
    });

    expect(rec.recorded).toBe(true);
    expect(env.store.callCounts.transact - txBefore).toBe(1);
    if (rec.recorded) {
      expect(rec.version.changedFields).toEqual(['description']);
      const vlast = await env.store.get<VLastRecord>(keys.vlast(updated.id));
      expect(vlast?.versionId).toBe(rec.versionId);
      const snap = await env.store.get(keys.snap(rec.version.tokens.description!));
      expect(snap).toBeDefined();
    }
  });

  it('versions: the 101st version deletes the oldest and keeps shared snapshots', async () => {
    const env = makeTestEnv();
    const deps = env.depsFor('user-1');
    const issue0 = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, issue0, 'button', actorOf('user-1'));
    const sharedSummaryTok = (await env.store.get<VLastRecord>(keys.vlast(issue0.id)))!.tokens.summary!;

    for (let i = 1; i <= MAX_VERSIONS_PER_ISSUE; i++) {
      env.clock.advance(1000);
      updateIssue(env, 'SW-12', {
        description: docOf([`Version iteration number ${i}`]),
        updated: env.clock.now().toISOString(),
      });
      const iss = await deps.jira.asUser().getIssue('SW-12');
      const r = await recordVersion(deps, {
        issue: iss,
        actor: actorOf('user-2'),
        source: 'event',
      });
      expect(r.recorded).toBe(true);
    }

    const vers = await listAllByPrefix<VersionRecord>(deps, keys.prefix('ver', issue0.id), 200);
    expect(vers.length).toBe(MAX_VERSIONS_PER_ISSUE);
    expect(await env.store.get(keys.snap(sharedSummaryTok))).toBeDefined();
  });

  it('versions: a field over FIELD_MAX_BYTES gives FIELD_TOO_LARGE and writes nothing', async () => {
    const env = makeTestEnv();
    env.jira.seedIssue(
      issueWith({
        id: '10999',
        key: 'SW-999',
        doc: docOf(['x'.repeat(FIELD_MAX_BYTES + 100)]),
      })
    );
    const deps = env.depsFor('user-1');
    const issue = await deps.jira.asUser().getIssue('SW-999');

    await expect(
      recordVersion(deps, { issue, actor: actorOf('user-1'), source: 'baseline' })
    ).rejects.toMatchObject({ code: 'FIELD_TOO_LARGE' });

    const vers = await env.store.list(keys.prefix('ver', '10999'));
    expect(vers.items.length).toBe(0);
    expect(await env.store.get(keys.vlast('10999'))).toBeUndefined();
  });

  it('versions: merge on a protected issue records a redline-merge version and on an unprotected issue none', async () => {
    const env = makeTestEnv();
    const deps = env.depsFor('user-1');
    const issue = await deps.jira.asUser().getIssue('SW-12');

    // Protected issue -> redline-merge version recorded
    await ensureBaseline(deps, issue, 'button', actorOf('user-1'));
    const p1 = await propose(deps, actorOf('user-1'), 'rovo', proposeInput({ requestId: 'v-merge-1' }));
    const m1 = await merge(deps, actorOf('user-1'), {
      changesetId: p1.changesetId,
      expectedCurrentTokens: {},
      expectedResultTokens: {},
    });
    expect(m1.changeset.status).toBe('merged');

    const vers1 = await env.store.list<VersionRecord>(keys.prefix('ver', issue.id));
    expect(vers1.items.length).toBe(2);
    expect(vers1.items[1]?.value.source).toBe('redline-merge');
    expect(vers1.items[1]?.value.changesetId).toBe(p1.changesetId);

    // Unprotected issue -> zero version records
    env.jira.seedIssue(issueWith({ id: '10055', key: 'SW-55', doc: docOf(['Original line here.']) }));
    const p2 = await propose(deps, actorOf('user-1'), 'rovo', {
      issueKey: 'SW-55',
      rationale: 'Edit unprotected issue',
      changesJson: JSON.stringify([
        { field: 'description', op: 'replace_text', find: 'Original line here.', replace: 'Edited line here.' },
      ]),
      requestId: 'v-merge-2',
    });
    await merge(deps, actorOf('user-1'), {
      changesetId: p2.changesetId,
      expectedCurrentTokens: {},
      expectedResultTokens: {},
    });
    const vers2 = await env.store.list<VersionRecord>(keys.prefix('ver', '10055'));
    expect(vers2.items.length).toBe(0);
  });

  it('E-G08 A burst of ten edits in a minute (autosave)', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');
    const issue = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, issue, 'button', actorOf('user-1'));

    const writesBefore = env.store.callCounts.set + env.store.callCounts.transact;
    for (let i = 0; i < 10; i++) {
      env.clock.advance(3000);
      // Alternating 4 distinct edits with 6 unchanged/attribute-only saves
      if (i % 3 === 0) {
        updateIssue(env, 'SW-12', {
          description: docOf([
            'Customers on Safari cannot complete checkout.',
            `Autosave edit revision ${i}`,
          ]),
          updated: env.clock.now().toISOString(),
        });
      }
      await handleIssueUpdated(deps, {
        issue: { id: issue.id, key: issue.key },
        atlassianId: 'user-2',
      });
    }

    const vers = await env.store.list<VersionRecord>(keys.prefix('ver', issue.id));
    expect(vers.items.length).toBe(5); // 1 baseline + 4 changed edits
    expect(env.store.callCounts.set + env.store.callCounts.transact - writesBefore).toBeLessThan(60);
  });

  it('E-G10 A second damaging edit after the first', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');

    env.jira.seedIssue(
      issueWith({
        id: '10088',
        key: 'SW-88',
        doc: docOf([
          { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'm1', type: 'file', collection: 'c' } }] },
          { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('Cell')] }] }] },
          p('Important body text stays intact.'),
        ]),
      })
    );
    const baseIssue = await deps.jira.asUser().getIssue('SW-88');
    await ensureBaseline(deps, baseIssue, 'button', actorOf('user-1'));

    // First damaging edit removes media
    env.clock.advance(5000);
    updateIssue(env, 'SW-88', {
      description: docOf([
        { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('Cell')] }] }] },
        p('Important body text stays intact.'),
      ]),
      updated: env.clock.now().toISOString(),
    });
    await handleIssueUpdated(deps, { issue: { id: '10088', key: 'SW-88' }, atlassianId: 'user-2' });
    const firstFlag = await env.store.get<DamageFlag>(keys.dmg('10088'));
    expect(firstFlag?.lost).toMatchObject({ media: 1 });

    // Second damaging edit removes table
    env.clock.advance(5000);
    updateIssue(env, 'SW-88', {
      description: docOf([p('Important body text stays intact.')]),
      updated: env.clock.now().toISOString(),
    });
    await handleIssueUpdated(deps, { issue: { id: '10088', key: 'SW-88' }, atlassianId: 'user-3' });
    const secondFlag = await env.store.get<DamageFlag>(keys.dmg('10088'));
    expect(secondFlag?.lost).toMatchObject({ tables: 1 });
    expect(secondFlag?.versionId).not.toBe(firstFlag?.versionId);

    const vers = await env.store.list<VersionRecord>(keys.prefix('ver', '10088'));
    expect(vers.items.length).toBe(3);
    expect(vers.items[1]?.value.damage?.lost).toMatchObject({ media: 1 });
    expect(vers.items[2]?.value.damage?.lost).toMatchObject({ tables: 1 });
  });
});
