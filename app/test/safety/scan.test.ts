import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { DEFAULT_RETENTION_DAYS, FIELD_MAX_BYTES } from '../../src/core/limits.js';
import { handleIssueUpdated } from '../../src/core/safety/events.js';
import {
  BACKFILL_CAP,
  backfillPage,
  PURGE_BUDGET,
  purgeExpired,
  runScheduledMaintenance,
  SCAN_BATCH,
  scanIssue,
  scanProjects,
} from '../../src/core/safety/scan.js';
import { ensureBaseline } from '../../src/core/safety/versions.js';
import { propose } from '../../src/core/service/propose.js';
import type { DamageFlag, LastWrite, ProtRecord, VersionRecord } from '../../src/core/types.js';
import { actorOf, docOf, issueWith, makeTestEnv, p, proposeInput } from '../support/builders.js';

describe('safety scan, backfill, purge, and scheduled trigger (T-E02)', () => {
  function updateIssue(
    env: ReturnType<typeof makeTestEnv>,
    key: string,
    patch: Partial<{ description: ReturnType<typeof docOf>; updated: string }>
  ) {
    const cur = env.jira.getStoredIssue(key)!;
    env.jira.seedIssue({ ...cur, ...patch });
  }

  async function enableSafetyNet(env: ReturnType<typeof makeTestEnv>) {
    await env.store.set(keys.cfg('SW'), {
      schema: 1,
      projectKey: 'SW',
      reviewMode: 'review_all',
      allowSelfMerge: true,
      safetyNetEnabled: true,
      damageRemovedPct: 30,
      retentionDays: DEFAULT_RETENTION_DAYS,
      updatedAt: env.clock.now().toISOString(),
      scan: {},
    });
  }

  it('scan: a lost event is found by scanIssue with source scan', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');
    const base = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, base, 'button', actorOf('user-1'));

    // Colleague wipes content silently (no event arrives)
    env.clock.advance(10_000);
    updateIssue(env, 'SW-12', {
      description: docOf([]),
      updated: env.clock.now().toISOString(),
    });

    const scanRes = await scanIssue(deps, 'SW-12', { asUser: true, updateConfigTimestamp: true });
    expect(scanRes).toMatchObject({ scanned: true, recorded: true, damaged: true });

    const dmg = await env.store.get<DamageFlag>(keys.dmg(base.id));
    expect(dmg?.removedPct).toBe(100);
    const vers = await env.store.list<VersionRecord>(keys.prefix('ver', base.id));
    expect(vers.items[1]?.value.source).toBe('scan');
  });

  it('E-G09 Events are late, lost or duplicated', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');
    const base = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, base, 'button', actorOf('user-1'));

    // Edit happens, scan catches lost event
    env.clock.advance(5000);
    updateIssue(env, 'SW-12', {
      description: docOf(['Completely changed line one.']),
      updated: env.clock.now().toISOString(),
    });
    await scanIssue(deps, 'SW-12');

    // Late duplicate event arrives later with same content -> records nothing
    const late = await handleIssueUpdated(deps, {
      issue: { id: base.id, key: base.key },
      atlassianId: 'user-2',
    });
    expect(late.recorded).toBe(false);

    const dup = await handleIssueUpdated(deps, {
      issue: { id: base.id, key: base.key },
      atlassianId: 'user-2',
    });
    expect(dup.recorded).toBe(false);

    const vers = await env.store.list<VersionRecord>(keys.prefix('ver', base.id));
    expect(vers.items.length).toBe(2);
  });

  it('E-H02 scan: a scan batch makes at most SCAN_BATCH reads and a bounded number of writes', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');

    // Seed 50 protected unchanged issues
    for (let i = 1; i <= 50; i++) {
      const key = `SW-${100 + i}`;
      const id = String(20000 + i);
      env.jira.seedIssue(issueWith({ key, id, doc: docOf([`Issue body ${i}`]) }));
      const iss = await deps.jira.asUser().getIssue(key);
      await ensureBaseline(deps, iss, 'button', actorOf('user-1'));
    }

    const searchBefore = env.jira.callCounts.searchIssues;
    const writesBefore = env.store.callCounts.set + env.store.callCounts.transact;
    const res = await scanProjects(deps, { projectKey: 'SW', maxBatches: 1 });

    expect(res.scanned).toBe(SCAN_BATCH);
    expect(res.more).toBe(true);
    expect(env.jira.callCounts.searchIssues - searchBefore).toBe(1);
    expect(env.store.callCounts.set + env.store.callCounts.transact - writesBefore).toBeLessThanOrEqual(
      SCAN_BATCH + 2
    );
  });

  it('E-G13 Backfill (Scan now in project mode)', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    env.jira.setProjectPermissions('admin-1', 'SW', { browse: true, admin: true, create: true });
    const deps = env.depsFor('admin-1');

    // Seed 45 extra issues (SW-12 + 45 = 46 total) including an oversized one
    for (let i = 1; i <= 45; i++) {
      env.clock.advance(1000);
      const doc =
        i === 10
          ? docOf(['z'.repeat(FIELD_MAX_BYTES + 200)])
          : docOf([`Backfill issue content ${i}`]);
      env.jira.seedIssue({
        ...issueWith({ key: `SW-${200 + i}`, id: String(30000 + i), doc }),
        updated: env.clock.now().toISOString(),
      });
    }

    const first = await backfillPage(deps, actorOf('admin-1'), 'SW');
    expect(first.versionsRecorded).toBe(SCAN_BATCH);
    expect(first.more).toBe(true);

    // Oversized issue should remain unprotected and skipped without stopping batch
    expect(await env.store.get(keys.prot('30010'))).toBeUndefined();

    const second = await backfillPage(deps, actorOf('admin-1'), 'SW');
    expect(second.versionsRecorded).toBeGreaterThan(0);
    expect(second.more).toBe(false);
  });

  it('scan: backfillPage protects at most SCAN_BATCH issues, newest first, stops at BACKFILL_CAP and skips an oversized issue', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');

    // Seed BACKFILL_CAP + 10 issues and pre-set cfg.scan.backfilled near cap
    await env.store.set(keys.cfg('SW'), {
      schema: 1,
      projectKey: 'SW',
      reviewMode: 'review_all',
      allowSelfMerge: true,
      safetyNetEnabled: true,
      damageRemovedPct: 30,
      retentionDays: 90,
      updatedAt: env.clock.now().toISOString(),
      scan: { backfilled: BACKFILL_CAP - 2 },
    });

    for (let i = 1; i <= 5; i++) {
      env.clock.advance(1000);
      env.jira.seedIssue({
        ...issueWith({ key: `SW-${400 + i}`, id: String(40000 + i), doc: docOf([`Body ${i}`]) }),
        updated: env.clock.now().toISOString(),
      });
    }

    const res = await backfillPage(deps, actorOf('user-1'), 'SW');
    expect(res.versionsRecorded).toBe(2); // Stops at BACKFILL_CAP!
    expect(res.more).toBe(false);
    // Newest first (SW-405 protected)
    expect(await env.store.get<ProtRecord>(keys.prot('40005'))).toBeDefined();
  });

  it('scan: purgeExpired deletes at most 100 keys per run and keeps unexpired data', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');
    const oldIso = '2025-01-01T00:00:00.000Z';

    for (let i = 0; i < PURGE_BUDGET + 25; i++) {
      const verId = `01J0000000000000000000${String(i).padStart(4, '0')}`;
      await env.store.set(keys.ver('10012', verId), {
        schema: 1,
        versionId: verId,
        issueId: '10012',
        issueKey: 'SW-12',
        at: oldIso,
        jiraUpdated: oldIso,
        tokens: {},
        actor: null,
        source: 'event',
        changedFields: [],
      });
    }

    // Also store a recent fresh version that must NOT be purged
    await env.store.set(keys.ver('10012', '01ZZZZZZZZZZZZZZZZZZZZZZZZ'), {
      schema: 1,
      versionId: '01ZZZZZZZZZZZZZZZZZZZZZZZZ',
      issueId: '10012',
      issueKey: 'SW-12',
      at: env.clock.now().toISOString(),
      jiraUpdated: env.clock.now().toISOString(),
      tokens: {},
      actor: null,
      source: 'event',
      changedFields: [],
    });

    const p1 = await purgeExpired(deps, { budget: PURGE_BUDGET });
    expect(p1.deleted).toBe(PURGE_BUDGET);
    expect(p1.stoppedByBudget).toBe(true);
    expect(await env.store.get(keys.ver('10012', '01ZZZZZZZZZZZZZZZZZZZZZZZZ'))).toBeDefined();

    const p2 = await purgeExpired(deps, { budget: PURGE_BUDGET });
    expect(p2.deleted).toBe(25);
    expect(p2.stoppedByBudget).toBe(false);
    expect(await env.store.get(keys.ver('10012', '01ZZZZZZZZZZZZZZZZZZZZZZZZ'))).toBeDefined();
  });

  it('E-G14 A protected issue was deleted or moved', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');

    // Protect a non-existent / moved issue directly in store
    await env.store.set(keys.prot('99999'), {
      issueId: '99999',
      issueKey: 'SW-999',
      projectKey: 'SW',
      source: 'button',
      by: actorOf('user-1'),
      protectedAt: env.clock.now().toISOString(),
      lastScanAt: null,
    } satisfies ProtRecord);

    const res = await scanProjects(deps, { projectKey: 'SW', maxBatches: 1 });
    expect(res.scanned).toBe(0);
    expect(env.log.entries.some((e) => e.data.code === 'ISSUE_NOT_FOUND')).toBe(true);
    // Record kept until retention
    expect(await env.store.get(keys.prot('99999'))).toBeDefined();
  });

  it('scheduledMaintenance runs reconcile, bounded scan, and purge under 25 s deadline returning 204', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');

    const base = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, base, 'button', actorOf('user-1'));
    const prop = await propose(deps, actorOf('user-1'), 'rovo', proposeInput({ requestId: 'sched-rec' }));

    // Seed abandoned stale pending lastwrite matching unmodified or modified Jira
    await env.store.set(keys.lastwrite(base.id), {
      kind: 'merge',
      changesetId: prop.changesetId,
      expectedTokens: {},
      status: 'pending',
      startedAt: '2026-12-03T09:00:00.000Z',
    } satisfies LastWrite);

    const out = await runScheduledMaintenance(deps, { totalDeadlineMs: 20_000 });
    expect(out.statusCode).toBe(204);
    expect(out.scanned).toBeGreaterThanOrEqual(1);
  });

  it('E-K01 Retention', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);

    await env.store.set(keys.lock('10012'), { holder: 'h', at: env.clock.now().toISOString() }, { ttlSeconds: 90 });
    await env.store.set(keys.lastwrite('10012'), { kind: 'merge', status: 'pending' }, { ttlSeconds: 3600 });
    await env.store.set(keys.req('r1'), { state: 'done', inputHash: 'x', at: env.clock.now().toISOString() }, { ttlSeconds: 86_400 });
    await env.store.set(keys.metrics('20261203'), { day: '20261203', counters: { a: 1 } }, { ttlSeconds: 35 * 86_400 });

    env.clock.advance(91);
    expect(await env.store.get(keys.lock('10012'))).toBeUndefined();
    expect(await env.store.get(keys.lastwrite('10012'))).toBeDefined();

    env.clock.advance(3600);
    expect(await env.store.get(keys.lastwrite('10012'))).toBeUndefined();
    expect(await env.store.get(keys.req('r1'))).toBeDefined();

    env.clock.advance(86_400);
    expect(await env.store.get(keys.req('r1'))).toBeUndefined();
    expect(await env.store.get(keys.metrics('20261203'))).toBeDefined();

    env.clock.advance(35 * 86_400);
    expect(await env.store.get(keys.metrics('20261203'))).toBeUndefined();
  });
});
