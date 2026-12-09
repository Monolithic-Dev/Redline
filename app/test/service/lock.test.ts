import { describe, expect, it } from 'vitest';
import { tokenOf } from '../../src/core/adf/canonical.js';
import { keys } from '../../src/core/keys.js';
import { LOCK_TTL_SECONDS, RECONCILE_AFTER_SECONDS } from '../../src/core/limits.js';
import {
  acquireLock,
  reconcile,
  releaseLock,
  writeIntent,
} from '../../src/core/service/lock.js';
import { propose } from '../../src/core/service/propose.js';
import type { Changeset, LastWrite } from '../../src/core/types.js';
import { actorOf, docOf, makeTestEnv, proposeInput } from '../support/builders.js';

describe('lock and reconcile (T-B04)', () => {
  it('lock: a held lock gives RATE_LIMITED with reason lock and releases only for its holder', async () => {
    const env = makeTestEnv();

    await acquireLock(env.deps, '10012', 'holder-A');
    await expect(acquireLock(env.deps, '10012', 'holder-B')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      details: { reason: 'lock', retryAfterSec: 2 },
    });

    // Wrong holder cannot release
    await releaseLock(env.deps, '10012', 'holder-B');
    expect(await env.store.get(keys.lock('10012'))).toBeDefined();

    // Correct holder releases
    await releaseLock(env.deps, '10012', 'holder-A');
    expect(await env.store.get(keys.lock('10012'))).toBeUndefined();
  });

  it('E-C11 The lock holder died', async () => {
    const env = makeTestEnv();

    await acquireLock(env.deps, '10012', 'crashed-holder');
    env.clock.advance(LOCK_TTL_SECONDS - 1);
    await expect(acquireLock(env.deps, '10012', 'new-holder')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });

    env.clock.advance(1);
    await expect(acquireLock(env.deps, '10012', 'new-holder')).resolves.toBeUndefined();
  });

  it('lock: reconcile finalizes a pending intent whose tokens match and deletes one whose tokens do not', async () => {
    const env = makeTestEnv();
    const res = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'rec-1' })
    );

    const newDoc = docOf([
      'Customers on Safari cannot complete checkout.',
      'Open the store in Safari 17.',
      'Click the Pay button, checkout hangs.',
      'Workaround: use Chrome until this is fixed.',
    ]);
    const expectedTokens = { description: tokenOf('description', newDoc) };

    // Case 1: Jira has the written tokens, function died before finalize
    await env.depsFor('user-1').jira.asUser().putFields('SW-12', { description: newDoc });
    await writeIntent(env.deps, '10012', {
      kind: 'merge',
      changesetId: res.changesetId,
      expectedTokens,
    });

    // Not ready before RECONCILE_AFTER_SECONDS
    expect(await reconcile(env.depsFor('user-1'), '10012')).toEqual({ reconciled: false });

    env.clock.advance(RECONCILE_AFTER_SECONDS + 1);
    const outcome = await reconcile(env.depsFor('user-1'), '10012');
    expect(outcome).toEqual({ reconciled: true, outcome: 'recovered' });

    const csAfter = await env.store.get<Changeset>(keys.cs('10012', res.changesetId));
    expect(csAfter?.status).toBe('merged');
    expect(csAfter?.merge?.recovered).toBe(true);
    expect(await env.store.get<LastWrite>(keys.lastwrite('10012'))).toMatchObject({ status: 'done' });

    // Case 2: pending intent where tokens do NOT match
    const res2 = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({
        agent: 'Other',
        requestId: 'rec-2',
        changes: [{ field: 'labels', op: 'add', value: 'x' }],
      })
    );
    await writeIntent(env.deps, '10012', {
      kind: 'merge',
      changesetId: res2.changesetId,
      expectedTokens: { labels: 'ffffffffffffffffffffffffffffffff' },
    });
    env.clock.advance(RECONCILE_AFTER_SECONDS + 1);
    const outcome2 = await reconcile(env.depsFor('user-1'), '10012');
    expect(outcome2).toEqual({ reconciled: true, outcome: 'dropped' });
    expect(await env.store.get(keys.lastwrite('10012'))).toBeUndefined();
    expect((await env.store.get<Changeset>(keys.cs('10012', res2.changesetId)))?.status).toBe('proposed');
  });
});
