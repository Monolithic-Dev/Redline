import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { MAX_COMMENT_CHARS } from '../../src/core/limits.js';
import { merge } from '../../src/core/service/merge.js';
import { propose } from '../../src/core/service/propose.js';
import { reject, supersede, withdraw } from '../../src/core/service/reject.js';
import { view } from '../../src/core/service/view.js';
import type { Changeset } from '../../src/core/types.js';
import { actorOf, makeTestEnv, proposeInput } from '../support/builders.js';

describe('reject, withdraw, supersede (T-B05)', () => {
  it('reject: an empty comment gives INVALID_INPUT', async () => {
    const env = makeTestEnv();
    const p = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'rej-empty' })
    );

    await expect(
      reject(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: p.changesetId,
        comment: '   ',
      })
    ).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      details: { issues: expect.arrayContaining([expect.objectContaining({ path: 'comment' })]) },
    });
  });

  it('reject: a comment over MAX_COMMENT_CHARS gives INVALID_INPUT', async () => {
    const env = makeTestEnv();
    const p = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'rej-long' })
    );

    await expect(
      reject(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: p.changesetId,
        comment: 'x'.repeat(MAX_COMMENT_CHARS + 1),
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    const ok = await reject(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: p.changesetId,
      comment: 'Needs better repro steps',
    });
    expect(ok.changeset.status).toBe('rejected');
    expect(await env.store.get(keys.q('SW', 'proposed', p.changesetId))).toBeUndefined();
  });

  it('reject: only the proposer can withdraw', async () => {
    const env = makeTestEnv();
    const p = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'wd-own' })
    );

    await expect(
      withdraw(env.depsFor('user-2'), actorOf('user-2'), { changesetId: p.changesetId })
    ).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      details: { needs: 'proposer' },
    });

    const ok = await withdraw(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: p.changesetId,
    });
    expect(ok.changeset.status).toBe('withdrawn');
  });

  it('E-E09 Someone other than the proposer withdraws', async () => {
    const env = makeTestEnv();
    const p1 = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'e-e09-a' })
    );

    await expect(
      withdraw(env.depsFor('user-2'), actorOf('user-2'), { changesetId: p1.changesetId })
    ).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      details: { needs: 'proposer' },
    });

    // Merge then withdraw -> NOT_PROPOSED
    const cs = (await env.store.get<Changeset>(keys.cs('10012', p1.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);
    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: p1.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });

    await expect(
      withdraw(env.depsFor('user-1'), actorOf('user-1'), { changesetId: p1.changesetId })
    ).rejects.toMatchObject({
      code: 'NOT_PROPOSED',
      details: { status: 'merged' },
    });
  });

  it('E-C15 Reject or withdraw while a merge runs', async () => {
    const env = makeTestEnv();
    const p = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'ec15' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', p.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: p.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });

    await expect(
      reject(env.depsFor('user-2'), actorOf('user-2'), {
        changesetId: p.changesetId,
        comment: 'Too late',
      })
    ).rejects.toMatchObject({
      code: 'NOT_PROPOSED',
      details: { status: 'merged' },
    });
  });

  it('supersede marks older proposal superseded and removes it from queue', async () => {
    const env = makeTestEnv();
    const p1 = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'sup-fn-1' })
    );

    const res = await supersede(env.depsFor('user-1'), actorOf('user-1'), p1.changesetId, 'cs_10012_01JHXK3M8Q4Z7T5V0000000099');
    expect(res.changeset.status).toBe('superseded');
    expect(await env.store.get(keys.q('SW', 'proposed', p1.changesetId))).toBeUndefined();
  });
});
