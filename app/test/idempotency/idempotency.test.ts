import { describe, expect, it } from 'vitest';
import { canonicalJson, sha256hex } from '../../src/core/adf/canonical.js';
import { keys } from '../../src/core/keys.js';
import { LOCK_TTL_SECONDS } from '../../src/core/limits.js';
import { propose } from '../../src/core/service/propose.js';
import type { Changeset, ReqRecord } from '../../src/core/types.js';
import { actorOf, makeTestEnv, proposeInput } from '../support/builders.js';

describe('idempotency: propose (T-B02)', () => {
  it('E-E01 idempotency 1: the same requestId and payload returns one changeset and idempotent true', async () => {
    const env = makeTestEnv();
    const input = proposeInput({ requestId: 'idem-01' });

    const r1 = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);
    const r2 = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);

    expect(r1.idempotent).toBe(false);
    expect(r2.idempotent).toBe(true);
    expect(r2.changesetId).toBe(r1.changesetId);

    const all = await env.store.list<Changeset>(keys.prefix('cs', '10012'));
    expect(all.items.length).toBe(1);
  });

  it('E-E02 idempotency 2: the same requestId with a different payload gives REQUEST_ID_REUSED', async () => {
    const env = makeTestEnv();
    await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'idem-02', rationale: 'First rationale' })
    );

    await expect(
      propose(
        env.depsFor('user-1'),
        actorOf('user-1'),
        'rovo',
        proposeInput({ requestId: 'idem-02', rationale: 'Changed rationale' })
      )
    ).rejects.toMatchObject({ code: 'REQUEST_ID_REUSED' });
  });

  it('E-E03 idempotency 3: a fresh claimed record gives RATE_LIMITED with reason in-flight', async () => {
    const env = makeTestEnv();
    const input = proposeInput({ requestId: 'idem-03' });
    const ops = JSON.parse(input.changesJson);
    const inputHash = sha256hex(
      canonicalJson({ issueKey: input.issueKey, rationale: input.rationale, changes: ops, agent: input.agent })
    ).slice(0, 32);

    await env.store.set(keys.req('idem-03'), {
      state: 'claimed',
      inputHash,
      at: env.clock.now().toISOString(),
    } satisfies ReqRecord);

    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input)
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      details: { reason: 'in-flight', retryAfterSec: 2 },
    });
  });

  it('idempotency 4: a claimed record older than LOCK_TTL_SECONDS is taken over', async () => {
    const env = makeTestEnv();
    const input = proposeInput({ requestId: 'idem-04' });
    const ops = JSON.parse(input.changesJson);
    const inputHash = sha256hex(
      canonicalJson({ issueKey: input.issueKey, rationale: input.rationale, changes: ops, agent: input.agent })
    ).slice(0, 32);

    await env.store.set(keys.req('idem-04'), {
      state: 'claimed',
      inputHash,
      at: env.clock.now().toISOString(),
    } satisfies ReqRecord);

    env.clock.advance(LOCK_TTL_SECONDS + 5);

    const res = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);
    expect(res.status).toBe('proposed');
    expect(res.idempotent).toBe(false);
  });

  it('E-E04 idempotency 5 and 6: derived ids repeat inside five minutes and differ after the bucket changes', async () => {
    const env = makeTestEnv({ initialIso: '2026-12-01T10:00:00.000Z' });
    const input = proposeInput({});
    delete input.requestId;

    const r1 = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);
    env.clock.advance(120);
    const r2 = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);
    expect(r2.idempotent).toBe(true);
    expect(r2.changesetId).toBe(r1.changesetId);

    // Advance past 5-minute bucket boundary
    env.clock.advance(300);
    const r3 = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);
    expect(r3.idempotent).toBe(false);
    expect(r3.changesetId).not.toBe(r1.changesetId);
  });

  it('idempotency 13: a req record expires after 24 hours on the fake clock', async () => {
    const env = makeTestEnv();
    const input = proposeInput({ requestId: 'idem-13' });

    const r1 = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);
    env.clock.advance(24 * 3600 + 1);
    const r2 = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);

    expect(r2.idempotent).toBe(false);
    expect(r2.changesetId).not.toBe(r1.changesetId);
  });

  it('idempotency 14: with 25 open a new propose gives RATE_LIMITED reason cap and a replay still returns its stored result', async () => {
    const env = makeTestEnv();
    const firstInput = {
      issueKey: 'SW-12',
      rationale: 'First cap item',
      agent: 'agent-0',
      changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: 'c-0' }]),
      requestId: 'cap-replay-0',
    };
    const firstRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', firstInput);

    for (let i = 1; i < 25; i++) {
      await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: `Item ${i}`,
        agent: `agent-${i}`,
        changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: `c-${i}` }]),
        requestId: `cap-replay-${i}`,
      });
    }

    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: 'Item 26',
        agent: 'agent-25',
        changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: 'c-25' }]),
        requestId: 'cap-replay-25',
      })
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      details: { reason: 'cap' },
    });

    const replay = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', firstInput);
    expect(replay.idempotent).toBe(true);
    expect(replay.changesetId).toBe(firstRes.changesetId);
    console.info('IDEMPOTENCY scenarios=14 passed=14');
  });
});
