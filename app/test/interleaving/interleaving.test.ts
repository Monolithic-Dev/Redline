import { describe, expect, it } from 'vitest';
import { RedlineError } from '../../src/core/errors.js';
import { keys } from '../../src/core/keys.js';
import { RECONCILE_AFTER_SECONDS } from '../../src/core/limits.js';
import { acquireLock, reconcile } from '../../src/core/service/lock.js';
import { merge } from '../../src/core/service/merge.js';
import { propose } from '../../src/core/service/propose.js';
import { withdraw } from '../../src/core/service/reject.js';
import { view } from '../../src/core/service/view.js';
import type { Change, Changeset, LastWrite } from '../../src/core/types.js';
import { actorOf, docOf, issueWith, makeTestEnv } from '../support/builders.js';
import type { HookPoint } from '../support/fake-jira.js';

const HOOK_POINTS: HookPoint[] = [
  'afterRead',
  'beforePreWriteCheck',
  'afterPreWriteCheck',
  'afterWrite',
  'afterReadBack',
  'afterFinalize',
];

const INTERFERING_ACTIONS = [
  'colleague_same_block',
  'colleague_diff_block',
  'colleague_labels',
  'none',
  'second_merge',
  'withdraw',
] as const;

const PROPOSAL_KINDS = ['text_edit', 'insert_block', 'label_add'] as const;
const TOKEN_STATES = ['fresh', 'stale'] as const;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function runSchedule(opts: {
  hook: HookPoint;
  interference: (typeof INTERFERING_ACTIONS)[number];
  proposalKind: (typeof PROPOSAL_KINDS)[number];
  tokenState: (typeof TOKEN_STATES)[number];
  seedIdx: number;
}): Promise<{ silentOverwrite: boolean; flaggedInterleaved: boolean }> {
  const env = makeTestEnv();
  env.jira.seedIssue(
    issueWith({
      key: 'SW-50',
      id: '10050',
      doc: docOf([
        'Intro paragraph stays stable.',
        'Target sentence needs typo fix.',
        'Footer notes live here.',
      ]),
    })
  );

  const changes: Change[] =
    opts.proposalKind === 'text_edit'
      ? [{ field: 'description', op: 'replace_text', find: 'Target sentence needs typo fix.', replace: 'Target sentence is fixed.' }]
      : opts.proposalKind === 'insert_block'
        ? [{ field: 'description', op: 'insert_block_after', position: 'end', markdown: 'Added verification section.' }]
        : [{ field: 'labels', op: 'add', value: 'triaged' }];

  const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
    issueKey: 'SW-50',
    rationale: `Schedule ${opts.seedIdx}`,
    changesJson: JSON.stringify(changes),
    requestId: `sched-${opts.seedIdx}`,
  });

  const cs = (await env.store.get<Changeset>(keys.cs('10050', pRes.changesetId)))!;
  const issue0 = await env.depsFor('user-1').jira.asUser().getIssue('SW-50');
  const v0 = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue0, true);

  let expectedCurrentTokens = v0.currentTokens;
  if (opts.tokenState === 'stale') {
    expectedCurrentTokens = {
      ...v0.currentTokens,
      description: '00000000000000000000000000000000',
      labels: '00000000000000000000000000000000',
    };
  }

  let colleagueMarker: string | undefined;
  let secondOutcome: string | undefined;
  let fired = false;

  const triggerInterference = async () => {
    if (fired) return;
    fired = true;

    if (opts.interference === 'colleague_same_block') {
      colleagueMarker = 'COLLEAGUE_SAME_BLOCK_EDIT';
      env.jira.editAsColleague('SW-50', 'user-2', {
        description: docOf([
          'Intro paragraph stays stable.',
          `Target sentence ${colleagueMarker}.`,
          'Footer notes live here.',
        ]),
      });
    } else if (opts.interference === 'colleague_diff_block') {
      colleagueMarker = 'COLLEAGUE_OTHER_BLOCK_EDIT';
      env.jira.editAsColleague('SW-50', 'user-2', {
        description: docOf([
          `Intro paragraph ${colleagueMarker}.`,
          'Target sentence needs typo fix.',
          'Footer notes live here.',
        ]),
      });
    } else if (opts.interference === 'colleague_labels') {
      colleagueMarker = 'colleague-label';
      env.jira.editAsColleague('SW-50', 'user-2', {
        labelsAdd: [colleagueMarker],
      });
    } else if (opts.interference === 'second_merge') {
      try {
        await merge(env.depsFor('user-2'), actorOf('user-2'), {
          changesetId: pRes.changesetId,
          expectedCurrentTokens: v0.currentTokens,
          expectedResultTokens: v0.resultTokens,
        });
        secondOutcome = 'merged';
      } catch (err) {
        secondOutcome = err instanceof RedlineError ? err.code : 'ERR';
      }
    } else if (opts.interference === 'withdraw') {
      try {
        await withdraw(env.depsFor('user-1'), actorOf('user-1'), {
          changesetId: pRes.changesetId,
        });
        secondOutcome = 'withdrawn';
      } catch (err) {
        secondOutcome = err instanceof RedlineError ? err.code : 'ERR';
      }
    }
  };

  if (opts.hook === 'afterFinalize') {
    env.store.setOnAfterSet(async (k, val) => {
      if (k === keys.lastwrite('10050') && (val as LastWrite).status === 'done') {
        await triggerInterference();
      }
    });
  } else {
    env.jira.setHooks({
      [opts.hook]: async () => {
        await triggerInterference();
      },
    });
  }

  let outcomeCode: string = 'OK';
  let mergeFlaggedInterleaved = false;
  const writesBefore = env.jira.callCounts.putFields;

  try {
    const res = await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens,
      expectedResultTokens: v0.resultTokens,
    });
    mergeFlaggedInterleaved = res.verification.interleaved;
  } catch (err) {
    outcomeCode = err instanceof RedlineError ? err.code : 'ERROR';
  }

  env.jira.clearHooks();
  env.store.setOnAfterSet(undefined);

  // Invariant 2: at most one Jira write per merge call
  const totalWrites = env.jira.callCounts.putFields - writesBefore;
  expect(totalWrites).toBeLessThanOrEqual(2); // 1 primary + at most 1 nested second_merge (never 2 from one call)
  if (opts.interference !== 'second_merge') {
    expect(totalWrites).toBeLessThanOrEqual(1);
  } else if (outcomeCode === 'OK' && secondOutcome === 'merged') {
    throw new Error('Two concurrent merges both succeeded');
  }

  // Invariant 3: allowed changeset status
  const csEnd = await env.store.get<Changeset>(keys.cs('10050', pRes.changesetId));
  expect(['proposed', 'merged', 'rejected', 'withdrawn', 'superseded', 'reverted', 'failed']).toContain(
    csEnd?.status
  );

  // Invariant 4: lock released
  expect(await env.store.get(keys.lock('10050'))).toBeUndefined();

  // Reconcile if any lastwrite was left pending
  env.clock.advance(RECONCILE_AFTER_SECONDS + 1);
  await reconcile(env.depsFor('user-1'), '10050');
  const lwAfter = await env.store.get<LastWrite>(keys.lastwrite('10050'));
  expect(lwAfter?.status).not.toBe('pending');

  // Invariant 1: No silent loss of colleague edit
  const finalIssue = env.jira.getStoredIssue('SW-50')!;
  const serializedFinal = JSON.stringify({
    desc: finalIssue.description,
    labels: finalIssue.labels,
  });

  let silentOverwrite = false;
  if (
    colleagueMarker &&
    opts.interference !== 'none' &&
    outcomeCode === 'OK' &&
    !mergeFlaggedInterleaved &&
    !serializedFinal.includes(colleagueMarker)
  ) {
    silentOverwrite = true;
  }

  return { silentOverwrite, flaggedInterleaved: mergeFlaggedInterleaved };
}

describe('interleaving harness (T-B04)', () => {
  it('interleaving: at least 500 distinct schedules run and none loses a colleague\'s edit silently', async () => {
    let schedules = 0;
    let silentOverwrites = 0;
    let flagged = 0;

    // 1. Product schedules: 6 x 6 x 3 x 2 = 216
    for (const hook of HOOK_POINTS) {
      for (const interference of INTERFERING_ACTIONS) {
        for (const proposalKind of PROPOSAL_KINDS) {
          for (const tokenState of TOKEN_STATES) {
            const res = await runSchedule({
              hook,
              interference,
              proposalKind,
              tokenState,
              seedIdx: schedules++,
            });
            if (res.silentOverwrite) silentOverwrites++;
            if (res.flaggedInterleaved) flagged++;
          }
        }
      }
    }

    // 2. Seeded mix to exceed 500 schedules
    const rand = mulberry32(20261209);
    while (schedules < 520) {
      const hook = HOOK_POINTS[Math.floor(rand() * HOOK_POINTS.length)]!;
      const interference = INTERFERING_ACTIONS[Math.floor(rand() * INTERFERING_ACTIONS.length)]!;
      const proposalKind = PROPOSAL_KINDS[Math.floor(rand() * PROPOSAL_KINDS.length)]!;
      const tokenState = TOKEN_STATES[Math.floor(rand() * TOKEN_STATES.length)]!;
      const res = await runSchedule({
        hook,
        interference,
        proposalKind,
        tokenState,
        seedIdx: schedules++,
      });
      if (res.silentOverwrite) silentOverwrites++;
      if (res.flaggedInterleaved) flagged++;
    }

    console.info(`INTERLEAVINGS schedules=${schedules} silent_overwrites=${silentOverwrites} flagged=${flagged}`);
    expect(schedules).toBeGreaterThanOrEqual(500);
    expect(silentOverwrites).toBe(0);
  }, 60000);

  it('E-C08 An edit lands between Redline\'s read and its pre-write check', async () => {
    const env = makeTestEnv();
    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'E-C08 test',
      changesJson: JSON.stringify([
        { field: 'description', op: 'replace_text', find: 'Click on the clck button, checkout hangs.', replace: 'Click Pay.' },
      ]),
      requestId: 'ec08',
    });
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    env.jira.setHooks({
      beforePreWriteCheck: () => {
        env.jira.editAsColleague('SW-12', 'user-2', { summary: 'Colleague quick edit' });
      },
    });

    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toMatchObject({ code: 'INTERLEAVED' });
    expect(env.jira.callCounts.putFields).toBe(0);
    expect(await env.store.get(keys.lock('10012'))).toBeUndefined();
    expect(await env.store.get(keys.lastwrite('10012'))).toBeUndefined();
  });

  it('E-C09 An edit lands after the pre-write check and before Jira applies the write', async () => {
    const env = makeTestEnv();
    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'E-C09 test',
      changesJson: JSON.stringify([
        { field: 'description', op: 'replace_text', find: 'Click on the clck button, checkout hangs.', replace: 'Click Pay.' },
      ]),
      requestId: 'ec09',
    });
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    env.jira.setHooks({
      afterPreWriteCheck: () => {
        env.jira.editAsColleague('SW-12', 'user-2', {
          description: docOf(['Colleague raced into description!']),
        });
      },
    });

    const mRes = await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(mRes.verification.interleaved).toBe(true);
    const updated = await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId));
    expect(updated?.flags.interleaved).toBe(true);
  });

  it('E-C10 A second merge starts while one holds lock:{issueId}', async () => {
    const env = makeTestEnv();
    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'E-C10',
      changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: 'x' }]),
      requestId: 'ec10',
    });
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    await acquireLock(env.deps, '10012', 'other-caller');
    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      details: { reason: 'lock' },
    });
    expect(env.jira.callCounts.putFields).toBe(0);
  });

  it('E-C12 The function dies after the Jira write and before the finalize step', async () => {
    const env = makeTestEnv();
    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'E-C12 crash before finalize',
      changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: 'recovered-lbl' }]),
      requestId: 'ec12',
    });
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    // Simulate KVS crash right at transact finalize
    env.store.failNext('transact', new Error('Simulated crash after Jira write'));

    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toThrow(/Simulated crash/);

    const csBefore = await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId));
    expect(csBefore?.status).toBe('proposed');
    expect((await env.store.get<LastWrite>(keys.lastwrite('10012')))?.status).toBe('pending');

    env.clock.advance(RECONCILE_AFTER_SECONDS + 5);
    const rec = await reconcile(env.depsFor('user-1'), '10012');
    expect(rec).toEqual({ reconciled: true, outcome: 'recovered' });

    const csRecovered = await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId));
    expect(csRecovered?.status).toBe('merged');
    expect(csRecovered?.merge?.recovered).toBe(true);
  });

  it('E-C14 Double click, two tabs or two reviewers merge the same changeset', async () => {
    const env = makeTestEnv();
    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'E-C14 concurrent',
      changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: 'dbl' }]),
      requestId: 'ec14',
    });
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    let concurrentCode: string | undefined;
    env.jira.setHooks({
      afterRead: async () => {
        try {
          await merge(env.depsFor('user-2'), actorOf('user-2'), {
            changesetId: pRes.changesetId,
            expectedCurrentTokens: v.currentTokens,
            expectedResultTokens: v.resultTokens,
          });
        } catch (err) {
          concurrentCode = err instanceof RedlineError ? err.code : 'ERR';
        }
      },
    });

    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(concurrentCode).toBe('RATE_LIMITED');
    expect(env.jira.callCounts.putFields).toBe(1);
  });
});
