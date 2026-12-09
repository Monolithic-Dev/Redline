import { describe, expect, it } from 'vitest';
import { RedlineError } from '../../src/core/errors.js';
import { merge } from '../../src/core/service/merge.js';
import { propose } from '../../src/core/service/propose.js';
import { reject } from '../../src/core/service/reject.js';
import { view } from '../../src/core/service/view.js';
import { keys } from '../../src/core/keys.js';
import type { Changeset } from '../../src/core/types.js';
import { actorOf, makeTestEnv, proposeInput } from '../support/builders.js';

describe('idempotency: merge and reject (T-B04)', () => {
  it('idempotency 7 to 9: a replay after merge returns merged; two merges at once write once; merge then merge gives NOT_PROPOSED', async () => {
    const env = makeTestEnv();
    const input = proposeInput({ requestId: 'im-789' });
    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    // Concurrent merge while first holds lock
    let secondErr: unknown;
    env.jira.setHooks({
      afterRead: async () => {
        try {
          await merge(env.depsFor('user-2'), actorOf('user-2'), {
            changesetId: pRes.changesetId,
            expectedCurrentTokens: v.currentTokens,
            expectedResultTokens: v.resultTokens,
          });
        } catch (err) {
          secondErr = err;
        }
      },
    });

    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(secondErr).toBeInstanceOf(RedlineError);
    expect(['RATE_LIMITED', 'NOT_PROPOSED']).toContain((secondErr as RedlineError).code);
    expect(env.jira.callCounts.putFields).toBe(1);

    // Scenario 7: Replay propose after merge returns live status merged
    const replay = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);
    expect(replay.idempotent).toBe(true);
    expect(replay.status).toBe('merged');

    // Scenario 9: Merge again gives NOT_PROPOSED and no extra write
    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toMatchObject({ code: 'NOT_PROPOSED', details: { status: 'merged' } });
    expect(env.jira.callCounts.putFields).toBe(1);
  });

  it('idempotency 11: reject during a merge is serialized and one caller gets NOT_PROPOSED', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'im-11' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    let rejectDuringMerge: unknown;
    env.jira.setHooks({
      afterRead: async () => {
        try {
          await reject(env.depsFor('user-2'), actorOf('user-2'), {
            changesetId: pRes.changesetId,
            comment: 'Too slow',
          });
        } catch (err) {
          rejectDuringMerge = err;
        }
      },
    });

    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect((rejectDuringMerge as RedlineError).code).toBe('RATE_LIMITED');

    await expect(
      reject(env.depsFor('user-2'), actorOf('user-2'), {
        changesetId: pRes.changesetId,
        comment: 'After merge finished',
      })
    ).rejects.toMatchObject({ code: 'NOT_PROPOSED', details: { status: 'merged' } });
  });

  it('idempotency 12: propose, supersede by the same agent and person, merge the old one gives NOT_PROPOSED', async () => {
    const env = makeTestEnv();
    const p1 = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ agent: 'Planner', requestId: 'sup-1' })
    );
    const cs1 = (await env.store.get<Changeset>(keys.cs('10012', p1.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v1 = await view(env.depsFor('user-1'), actorOf('user-1'), cs1, issue, true);

    await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ agent: 'Planner', requestId: 'sup-2', rationale: 'Updated proposal' })
    );

    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: p1.changesetId,
        expectedCurrentTokens: v1.currentTokens,
        expectedResultTokens: v1.resultTokens,
      })
    ).rejects.toMatchObject({
      code: 'NOT_PROPOSED',
      details: { status: 'superseded' },
    });
  });
});
