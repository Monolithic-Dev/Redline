import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { FIELD_MAX_BYTES } from '../../src/core/limits.js';
import { handleIssueUpdated } from '../../src/core/safety/events.js';
import { revert } from '../../src/core/service/revert.js';
import { restoreVersion } from '../../src/core/service/restore.js';
import { createResolvers } from '../../src/resolvers/index.js';
import type { DamageFlag, VersionRecord } from '../../src/core/types.js';
import { actorOf, docOf, issueWith, makeTestEnv, p } from '../support/builders.js';

describe('protect, damage dismiss, and restore workflow (T-E02)', () => {
  function updateIssue(
    env: ReturnType<typeof makeTestEnv>,
    key: string,
    patch: Partial<{ description: ReturnType<typeof docOf>; updated: string }>
  ) {
    const cur = env.jira.getStoredIssue(key)!;
    env.jira.seedIssue({ ...cur, ...patch });
  }

  async function setupSafetyEnv() {
    const env = makeTestEnv();
    await env.store.set(keys.cfg('SW'), {
      schema: 1,
      projectKey: 'SW',
      reviewMode: 'review_all',
      allowSelfMerge: true,
      safetyNetEnabled: true,
      damageRemovedPct: 30,
      retentionDays: 90,
      updatedAt: env.clock.now().toISOString(),
      scan: {},
    });
    const { handlers } = createResolvers((_, ctx) => env.depsFor(ctx.accountId ?? ''));
    return { env, handlers };
  }

  it('E-G02 Protect this issue', async () => {
    const { env, handlers } = await setupSafetyEnv();

    const first = await handlers.protectIssue({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    expect(first).toMatchObject({ ok: true, data: { protected: true } });
    const firstVersionId = first.ok ? (first.data as { versionId: string }).versionId : '';

    // Already protected returns existing version and writes nothing
    const writesBefore = env.store.callCounts.set + env.store.callCounts.transact;
    const second = await handlers.protectIssue({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    expect(second).toMatchObject({ ok: true, data: { protected: true, versionId: firstVersionId } });
    expect(env.store.callCounts.set + env.store.callCounts.transact).toBe(writesBefore);

    // Oversized field fails with FIELD_TOO_LARGE and leaves issue unprotected
    env.jira.seedIssue(
      issueWith({
        id: '10888',
        key: 'SW-888',
        doc: docOf(['x'.repeat(FIELD_MAX_BYTES + 10)]),
      })
    );
    const bigRes = await handlers.protectIssue({
      payload: { issueKey: 'SW-888' },
      context: { accountId: 'user-1' },
    });
    expect(bigRes).toMatchObject({ ok: false, error: { code: 'FIELD_TOO_LARGE' } });
    expect(await env.store.get(keys.prot('10888'))).toBeUndefined();
  });

  it('restore: protectIssue twice writes once and an oversized field leaves the issue unprotected', async () => {
    const { env, handlers } = await setupSafetyEnv();

    const p1 = await handlers.protectIssue({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    const txAfterFirst = env.store.callCounts.transact;
    const p2 = await handlers.protectIssue({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    expect(p1).toEqual(p2);
    expect(env.store.callCounts.transact).toBe(txAfterFirst);

    env.jira.seedIssue(
      issueWith({ id: '10889', key: 'SW-889', doc: docOf(['y'.repeat(FIELD_MAX_BYTES + 5)]) })
    );
    const failed = await handlers.protectIssue({
      payload: { issueKey: 'SW-889' },
      context: { accountId: 'user-1' },
    });
    expect(failed).toMatchObject({ ok: false, error: { code: 'FIELD_TOO_LARGE' } });
    expect(await env.store.get(keys.prot('10889'))).toBeUndefined();
  });

  it('restore: restoreVersion records a restore changeset that revertChangeset can undo', async () => {
    const { env, handlers } = await setupSafetyEnv();
    const deps = env.depsFor('user-1');

    const prot = await handlers.protectIssue({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    const baseVerId = prot.ok ? (prot.data as { versionId: string }).versionId : '';

    // Colleague accidentally wipes description
    env.clock.advance(5000);
    updateIssue(env, 'SW-12', {
      description: docOf(['Accidentally wiped description.']),
      updated: env.clock.now().toISOString(),
    });
    await handleIssueUpdated(deps, {
      issue: { id: '10012', key: 'SW-12' },
      atlassianId: 'user-2',
    });

    const diffRes = await handlers.getVersionDiff({
      payload: { issueKey: 'SW-12', versionId: baseVerId, against: 'current' },
      context: { accountId: 'user-1' },
    });
    expect(diffRes).toMatchObject({ ok: true, data: { restorable: true } });
    const curTokens = diffRes.ok ? (diffRes.data as { currentTokens: Record<string, string> }).currentTokens : {};

    const restored = await restoreVersion(deps, actorOf('user-1'), {
      issueKey: 'SW-12',
      versionId: baseVerId,
      expectedCurrentTokens: curTokens,
      fields: ['description'],
    });
    expect(restored.changeset.status).toBe('merged');
    expect(restored.changeset.via).toBe('safety-net');
    expect(restored.restoredFields).toEqual(['description']);

    // Issue now matches original content
    const afterRestore = await deps.jira.asUser().getIssue('SW-12');
    expect(afterRestore.description?.content.length).toBe(4);

    // Undo the restore via revert!
    const revertOut = await revert(deps, actorOf('user-1'), {
      changesetId: restored.changeset.id,
      expectedCurrentTokens: {},
      expectedResultTokens: {},
    });
    expect(revertOut.changeset.status).toBe('reverted');
    const afterUndo = await deps.jira.asUser().getIssue('SW-12');
    expect(afterUndo.description?.content[0]).toMatchObject(p('Accidentally wiped description.'));
  });

  it('E-D09 Restore with expectedCurrentTokens that no longer match', async () => {
    const { env, handlers } = await setupSafetyEnv();
    const deps = env.depsFor('user-1');

    const prot = await handlers.protectIssue({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    const baseVerId = prot.ok ? (prot.data as { versionId: string }).versionId : '';

    updateIssue(env, 'SW-12', {
      description: docOf(['Concurrent edit happened right before restore']),
    });

    await expect(
      restoreVersion(deps, actorOf('user-1'), {
        issueKey: 'SW-12',
        versionId: baseVerId,
        expectedCurrentTokens: { description: '00000000000000000000000000000000' },
      })
    ).rejects.toMatchObject({ code: 'STALE_VIEW' });
  });

  it('E-D10 Restore a version whose snapshot was purged', async () => {
    const { env, handlers } = await setupSafetyEnv();
    const deps = env.depsFor('user-1');

    const prot = await handlers.protectIssue({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    const baseVerId = prot.ok ? (prot.data as { versionId: string }).versionId : '';
    const ver = await env.store.get<VersionRecord>(keys.ver('10012', baseVerId));
    expect(ver).toBeDefined();

    // Purge description snapshot of baseline version
    await env.store.delete(keys.snap(ver!.tokens.description!));

    updateIssue(env, 'SW-12', { description: docOf(['Newer text']) });

    const listRes = await handlers.listVersions({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    expect(listRes).toMatchObject({
      ok: true,
      data: { items: [expect.objectContaining({ versionId: baseVerId, restorable: false })] },
    });

    await expect(
      restoreVersion(deps, actorOf('user-1'), {
        issueKey: 'SW-12',
        versionId: baseVerId,
        expectedCurrentTokens: {},
      })
    ).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      message: 'That version can no longer be restored',
    });
  });

  it('E-G11 Damage banner dismissed, then another damaging edit', async () => {
    const { env, handlers } = await setupSafetyEnv();
    const deps = env.depsFor('user-1');

    await handlers.protectIssue({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });

    // First damaging edit
    env.clock.advance(5000);
    updateIssue(env, 'SW-12', { description: docOf([]) });
    await handleIssueUpdated(deps, { issue: { id: '10012', key: 'SW-12' }, atlassianId: 'user-2' });
    const firstFlag = await env.store.get<DamageFlag>(keys.dmg('10012'));
    expect(firstFlag?.dismissedAt).toBeUndefined();

    // Dismiss banner
    await handlers.dismissDamage({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    const dismissedState = await handlers.getIssueState({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    expect(dismissedState).toMatchObject({ ok: true, data: { damage: null } });

    // Rebuild content then wipe again -> fresh un-dismissed DamageFlag appears
    env.clock.advance(5000);
    updateIssue(env, 'SW-12', { description: docOf(['Fresh long content rebuilt in Jira']) });
    await handleIssueUpdated(deps, { issue: { id: '10012', key: 'SW-12' }, atlassianId: 'user-2' });

    env.clock.advance(5000);
    updateIssue(env, 'SW-12', { description: docOf([]) });
    await handleIssueUpdated(deps, { issue: { id: '10012', key: 'SW-12' }, atlassianId: 'user-3' });

    const newState = await handlers.getIssueState({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    expect(newState).toMatchObject({
      ok: true,
      data: { damage: expect.objectContaining({ removedPct: 100 }) },
    });
  });

  it('restore: rejects when safetyNet is disabled or versionId does not exist', async () => {
    const { env } = await setupSafetyEnv();
    const deps = env.depsFor('user-1');

    await expect(
      restoreVersion(deps, actorOf('user-1'), {
        issueKey: 'SW-12',
        versionId: '01JHXNONEXISTENT00000000001',
        expectedCurrentTokens: {},
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await env.store.set(keys.cfg('SW'), {
      schema: 1,
      projectKey: 'SW',
      reviewMode: 'review_all',
      allowSelfMerge: true,
      safetyNetEnabled: false,
      damageRemovedPct: 30,
      retentionDays: 90,
      updatedAt: env.clock.now().toISOString(),
      scan: {},
    });

    await expect(
      restoreVersion(deps, actorOf('user-1'), {
        issueKey: 'SW-12',
        versionId: '01JHXNONEXISTENT00000000001',
        expectedCurrentTokens: {},
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
