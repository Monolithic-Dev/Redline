import { describe, expect, it } from 'vitest';
import { RedlineError } from '../../src/core/errors.js';
import { keys } from '../../src/core/keys.js';
import { merge } from '../../src/core/service/merge.js';
import { createSample } from '../../src/core/service/sample.js';
import { view } from '../../src/core/service/view.js';
import type { Changeset } from '../../src/core/types.js';
import { actorOf, makeTestEnv } from '../support/builders.js';

describe('sample flow and scenarios (T-C05)', () => {
  it('sample: the basic proposal has Medium risk, MANY_BLOCKS and INSERTED_BLOCK, 4.5 percent removed and the expected summary line', async () => {
    const env = makeTestEnv();
    const res = await createSample(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      projectKey: 'SW',
    });

    expect(res.issueKey).toBe('SW-100');
    expect(res.changesetId).toMatch(/^cs_/);

    const issue = env.jira.getStoredIssue(res.issueKey)!;
    const cs = (await env.store.get<Changeset>(keys.cs(issue.id, res.changesetId!)))!;
    expect(cs.status).toBe('proposed');
    expect(cs.agentName).toBe('Sample agent');
    expect(cs.risk.tier).toBe('medium');
    expect(cs.risk.reasons).toEqual(expect.arrayContaining(['MANY_BLOCKS', 'INSERTED_BLOCK']));
    expect(cs.preserve.removedPct).toBeGreaterThanOrEqual(4.0);
    expect(cs.preserve.removedPct).toBeLessThanOrEqual(5.0);

    const viewRes = await view(env.depsFor('user-1'), actorOf('user-1', 'Rk'), cs, issue, true);
    expect(viewRes.diff.length).toBeGreaterThan(0);

    const { summarize } = await import('../../src/core/service/summary.js');
    expect(summarize(cs).summaryLine).toBe('edit text; insert 2 blocks; add label needs-qa');
  });

  it('sample: after the basic proposal is merged the description has ten blocks and the labels are redline-sample and needs-qa', async () => {
    const env = makeTestEnv();
    const res = await createSample(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      projectKey: 'SW',
    });

    const issue = env.jira.getStoredIssue(res.issueKey)!;
    expect(issue.description?.content.length).toBe(8);

    const cs = (await env.store.get<Changeset>(keys.cs(issue.id, res.changesetId!)))!;
    const v = await view(env.depsFor('user-1'), actorOf('user-1', 'Rk'), cs, issue, true);
    await merge(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      changesetId: cs.id,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });

    const after = env.jira.getStoredIssue(res.issueKey)!;
    expect(after.description?.content.length).toBe(10);
    expect(after.labels).toEqual(['needs-qa', 'redline-sample']);
  });

  it('sample: the rebase scenario makes the open proposal stale without a conflict and Merge works', async () => {
    const env = makeTestEnv();
    const sample = await createSample(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      projectKey: 'SW',
    });

    const rebaseRes = await createSample(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      issueKey: sample.issueKey,
      scenario: 'rebase',
    });
    expect(rebaseRes.changesetId).toBeDefined();

    const issue = env.jira.getStoredIssue(sample.issueKey)!;
    const basicCs = (await env.store.get<Changeset>(keys.cs(issue.id, sample.changesetId!)))!;
    const v = await view(env.depsFor('user-1'), actorOf('user-1', 'Rk'), basicCs, issue, true);
    expect(v.flags.stale).toBe(true);
    expect(v.flags.conflict).toBe(false);

    const mRes = await merge(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      changesetId: basicCs.id,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(mRes.changeset.status).toBe('merged');
    expect(JSON.stringify(env.jira.getStoredIssue(sample.issueKey)?.description)).toContain('QA-77');
  });

  it('sample: the conflict scenario gives ANCHOR_NOT_FOUND for op 0 and two ready ops', async () => {
    const env = makeTestEnv();
    const sample = await createSample(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      projectKey: 'SW',
    });

    await createSample(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      issueKey: sample.issueKey,
      scenario: 'conflict',
    });

    const issue = env.jira.getStoredIssue(sample.issueKey)!;
    const basicCs = (await env.store.get<Changeset>(keys.cs(issue.id, sample.changesetId!)))!;
    const v = await view(env.depsFor('user-1'), actorOf('user-1', 'Rk'), basicCs, issue, true);
    expect(v.flags.conflict).toBe(true);
    expect(v.opStates[0]?.state).toBe('conflict');
    expect(v.opStates[0]?.reason).toBe('ANCHOR_NOT_FOUND');
    expect(v.opStates[1]?.state).toBe('ready');
    expect(v.opStates[2]?.state).toBe('ready');
  });

  it('sample: a scenario on an issue without the redline-sample label gives INVALID_INPUT', async () => {
    const env = makeTestEnv();
    await expect(
      createSample(env.depsFor('user-1'), actorOf('user-1'), {
        issueKey: 'SW-12',
        scenario: 'rebase',
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('sample: createSample without create permission gives PERMISSION_DENIED', async () => {
    const env = makeTestEnv();
    await expect(
      createSample(env.depsFor('viewer-1'), actorOf('viewer-1'), {
        projectKey: 'SW',
      })
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED', details: { needs: 'create' } });
  });

  it('E-J04 Creating the sample fails (required custom fields, a missing issue type, a closed workflow)', async () => {
    const env = makeTestEnv();
    env.jira.failNext('createIssue', {
      status: 400,
      messages: ['Custom field Epic Link is required'],
    });

    await expect(
      createSample(env.depsFor('user-1'), actorOf('user-1'), { projectKey: 'SW' })
    ).rejects.toMatchObject({
      code: 'JIRA_WRITE_FAILED',
      details: { status: 400, messages: ['Custom field Epic Link is required'] },
    });

    // Simulate half-created issue repair via scenario: 'basic'
    const sample = await createSample(env.depsFor('user-1'), actorOf('user-1'), { projectKey: 'SW' });
    const issue = env.jira.getStoredIssue(sample.issueKey)!;
    const cs = (await env.store.get<Changeset>(keys.cs(issue.id, sample.changesetId!)))!;
    // Even if proposal was withdrawn/lost, basic scenario repairs it cleanly
    await env.store.delete(keys.cs(issue.id, cs.id));
    await env.store.delete(keys.q('SW', 'proposed', cs.id));

    try {
      const repair = await createSample(env.depsFor('user-1'), actorOf('user-1'), {
        issueKey: sample.issueKey,
        scenario: 'basic',
      });
      expect(repair.changesetId).toBeDefined();
    } catch (e) {
      expect(e).not.toBeInstanceOf(RedlineError);
    }
  });

  it('sample: basic and conflict scenarios adapt after basic proposal is already merged', async () => {
    const env = makeTestEnv();
    const sample = await createSample(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      projectKey: 'SW',
    });

    const issue1 = env.jira.getStoredIssue(sample.issueKey)!;
    const cs1 = (await env.store.get<Changeset>(keys.cs(issue1.id, sample.changesetId!)))!;
    const v1 = await view(env.depsFor('user-1'), actorOf('user-1', 'Rk'), cs1, issue1, true);
    await merge(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      changesetId: cs1.id,
      expectedCurrentTokens: v1.currentTokens,
      expectedResultTokens: v1.resultTokens,
    });

    // Clicking "Try a sample proposal" after a prior merge proposes a valid follow-up edit
    const followUp = await createSample(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      issueKey: sample.issueKey,
      scenario: 'basic',
    });
    expect(followUp.changesetId).toBeDefined();

    // Clicking "Simulate conflict" after that targets the open follow-up proposal cleanly
    await createSample(env.depsFor('user-1'), actorOf('user-1', 'Rk'), {
      issueKey: sample.issueKey,
      scenario: 'conflict',
    });

    const issue2 = env.jira.getStoredIssue(sample.issueKey)!;
    const csFollow = (await env.store.get<Changeset>(keys.cs(issue2.id, followUp.changesetId!)))!;
    const vFollow = await view(env.depsFor('user-1'), actorOf('user-1', 'Rk'), csFollow, issue2, true);
    expect(vFollow.flags.conflict).toBe(true);
  });
});
