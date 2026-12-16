import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { ensureBaseline } from '../../src/core/safety/versions.js';
import { exportHistory, getDiagnostics, purgeData } from '../../src/core/service/admin.js';
import { propose } from '../../src/core/service/propose.js';
import { createResolvers } from '../../src/resolvers/index.js';
import { actorOf, docOf, issueWith, makeTestEnv, proposeInput } from '../support/builders.js';

describe('admin resolvers: export, purge, diagnostics, and RBAC (T-E05)', () => {
  it('E-F05 A non-admin calls settings, export, purge, diagnostics or a project scan', async () => {
    const env = makeTestEnv();
    const { handlers } = createResolvers((_, ctx) => env.depsFor(ctx.accountId ?? ''));

    await expect(
      Promise.all([
        handlers.saveSettings({
          payload: {
            projectKey: 'SW',
            settings: {
              reviewMode: 'review_all',
              allowSelfMerge: true,
              safetyNetEnabled: true,
              damageRemovedPct: 30,
              retentionDays: 90,
            },
          },
          context: { accountId: 'user-1' },
        }),
        handlers.exportHistory({ payload: { projectKey: 'SW' }, context: { accountId: 'user-1' } }),
        handlers.purgeData({
          payload: { projectKey: 'SW', scope: 'expired' },
          context: { accountId: 'user-1' },
        }),
        handlers.getDiagnostics({ payload: { projectKey: 'SW' }, context: { accountId: 'user-1' } }),
        handlers.scanNow({
          payload: { projectKey: 'SW', mode: 'scan' },
          context: { accountId: 'user-1' },
        }),
      ])
    ).resolves.toSatisfy((results: unknown[]) =>
      results.every((r) => {
        const res = r as { ok: boolean; error?: { code: string } };
        return !res.ok && res.error?.code === 'PERMISSION_DENIED';
      })
    );
  });

  it('exportHistory omits snapshots and E-K02 Export is larger than 2 MB', async () => {
    const env = makeTestEnv();
    const deps = env.depsFor('admin-1');
    const issue = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, issue, 'button', actorOf('admin-1'));
    await propose(deps, actorOf('admin-1'), 'rovo', proposeInput({ requestId: 'exp-1' }));

    const small = await exportHistory(deps, actorOf('admin-1'), 'SW');
    expect(small.changesets).toBe(1);
    expect(small.versions).toBe(1);
    expect(small.json).not.toContain('"valueJson"');

    // Seed > 2 MB of changeset/version metadata so export exceeds cap
    const bigPayload = 'b'.repeat(50_000);
    for (let i = 0; i < 45; i++) {
      const id = `cs_10012_01JHXK0000000000000000${String(i).padStart(4, '0')}`;
      await env.store.set(keys.cs('10012', id), {
        schema: 1,
        id,
        issueId: '10012',
        issueKey: 'SW-12',
        projectKey: 'SW',
        status: 'withdrawn',
        rationale: bigPayload,
        updatedAt: env.clock.now().toISOString(),
        createdAt: env.clock.now().toISOString(),
      });
    }

    await expect(exportHistory(deps, actorOf('admin-1'), 'SW')).rejects.toMatchObject({
      code: 'FIELD_TOO_LARGE',
      message: expect.stringContaining('export again after a purge'),
    });
  });

  it('E-K03 E-H03 Purge all (at most 100 keys per call)', async () => {
    const env = makeTestEnv();
    const deps = env.depsFor('admin-1');

    await expect(
      purgeData(deps, actorOf('admin-1'), { projectKey: 'SW', scope: 'all', confirm: 'NOPE' })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    // Seed > 100 keys for SW (e.g., 120 changesets + baseline versions + shared snap with OPS)
    env.jira.addProject('OPS', 'Ops');
    env.jira.setProjectPermissions('admin-1', 'OPS', { browse: true, admin: true, create: true });
    env.jira.seedIssue(issueWith({ key: 'OPS-1', id: '20001', projectKey: 'OPS', summary: 'Shared title' }));
    const swIssue = await deps.jira.asUser().getIssue('SW-12');
    const opsIssue = await deps.jira.asUser().getIssue('OPS-1');
    await ensureBaseline(deps, swIssue, 'button', actorOf('admin-1'));
    await ensureBaseline(deps, opsIssue, 'button', actorOf('admin-1'));

    for (let i = 0; i < 110; i++) {
      const id = `cs_10012_01JHXP0000000000000000${String(i).padStart(4, '0')}`;
      await env.store.set(keys.cs('10012', id), {
        schema: 1,
        id,
        issueId: '10012',
        issueKey: 'SW-12',
        projectKey: 'SW',
        status: 'withdrawn',
      });
    }

    const first = await purgeData(deps, actorOf('admin-1'), {
      projectKey: 'SW',
      scope: 'all',
      confirm: 'DELETE',
    });
    expect(first.done).toBe(false);
    const total1 =
      first.deleted.changesets + first.deleted.versions + first.deleted.snapshots + first.deleted.other;
    expect(total1).toBe(100);

    const second = await purgeData(deps, actorOf('admin-1'), {
      projectKey: 'SW',
      scope: 'all',
      confirm: 'DELETE',
    });
    expect(second.done).toBe(true);
    expect(await env.store.get(keys.prot('10012'))).toBeUndefined();
    expect(await env.store.get(keys.cfg('SW'))).toBeUndefined();
    // Shared OPS snapshot deleted too -> OPS version stays but becomes non-restorable
    expect(await env.store.get(keys.prot('20001'))).toBeDefined();
  });

  it('admin: getDiagnostics runs three checks and contains no issue text', async () => {
    const env = makeTestEnv();
    env.jira.seedIssue(
      issueWith({
        key: 'SW-77',
        id: '10077',
        doc: docOf(['TOP_SECRET_BODY_DO_NOT_LEAK']),
        summary: 'TOP_SECRET_TITLE_DO_NOT_LEAK',
      })
    );
    const deps = env.depsFor('admin-1');
    const diag = await getDiagnostics(deps, actorOf('admin-1'), 'SW');

    expect(diag.checks.map((c) => c.name)).toEqual(['kvs', 'jira-read', 'permissions']);
    expect(diag.checks.every((c) => c.ok)).toBe(true);
    const serialized = JSON.stringify(diag);
    expect(serialized).not.toContain('TOP_SECRET_BODY_DO_NOT_LEAK');
    expect(serialized).not.toContain('TOP_SECRET_TITLE_DO_NOT_LEAK');
  });

  it('admin: purgeData expired cleans expired changesets, queue entries, versions and snapshots while preserving active records', async () => {
    const env = makeTestEnv();
    const deps = env.depsFor('admin-1');
    const oldIso = '2025-01-01T00:00:00.000Z';

    await env.store.set(keys.cfg('SW'), {
      schema: 1,
      projectKey: 'SW',
      reviewMode: 'review_all',
      allowSelfMerge: true,
      safetyNetEnabled: true,
      damageRemovedPct: 30,
      retentionDays: 30,
      updatedAt: env.clock.now().toISOString(),
      scan: {},
    });

    const expCsId = 'cs_10012_01JHXE00000000000000000001';
    await env.store.set(keys.cs('10012', expCsId), {
      schema: 1,
      id: expCsId,
      issueId: '10012',
      issueKey: 'SW-12',
      projectKey: 'SW',
      status: 'proposed',
      createdAt: oldIso,
      updatedAt: oldIso,
    });
    await env.store.set(keys.q('SW', 'proposed', expCsId), { changesetId: expCsId, issueId: '10012', issueKey: 'SW-12' });

    const expSnapTok = 'tok_expired_11111111111111111111111';
    await env.store.set(keys.snap(expSnapTok), {
      schema: 1,
      token: expSnapTok,
      valueJson: '{}',
      lastRefAt: oldIso,
    });
    await env.store.set(keys.ver('10012', '01JHXVER000000000000000001'), {
      schema: 1,
      versionId: '01JHXVER000000000000000001',
      issueId: '10012',
      issueKey: 'SW-12',
      at: oldIso,
      tokens: { summary: expSnapTok },
    });

    // Fresh non-expired record in same project must stay
    const freshCsId = 'cs_10012_01JHXF00000000000000000002';
    await env.store.set(keys.cs('10012', freshCsId), {
      schema: 1,
      id: freshCsId,
      issueId: '10012',
      issueKey: 'SW-12',
      projectKey: 'SW',
      status: 'proposed',
      createdAt: env.clock.now().toISOString(),
      updatedAt: env.clock.now().toISOString(),
    });

    const res = await purgeData(deps, actorOf('admin-1'), { projectKey: 'SW', scope: 'expired' });
    expect(res.done).toBe(true);
    expect(res.deleted.changesets).toBe(1);
    expect(res.deleted.other).toBe(1);
    expect(res.deleted.snapshots).toBe(1);
    expect(res.deleted.versions).toBe(1);
    expect(await env.store.get(keys.cs('10012', freshCsId))).toBeDefined();
  });
});
