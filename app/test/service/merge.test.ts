import { describe, expect, it } from 'vitest';
import { tokenOf } from '../../src/core/adf/canonical.js';
import { keys } from '../../src/core/keys.js';
import { merge } from '../../src/core/service/merge.js';
import { propose } from '../../src/core/service/propose.js';
import { view } from '../../src/core/service/view.js';
import type { Changeset } from '../../src/core/types.js';
import { actorOf, docOf, issueWith, makeTestEnv, proposeInput } from '../support/builders.js';

describe('merge service (T-B04)', () => {
  it('merge: SELF_MERGE_BLOCKED when the proposer merges and allowSelfMerge is off', async () => {
    const env = makeTestEnv();
    await env.store.set(keys.cfg('SW'), {
      schema: 1,
      projectKey: 'SW',
      reviewMode: 'review_all',
      allowSelfMerge: false,
      safetyNetEnabled: false,
      damageRemovedPct: 30,
      retentionDays: 90,
      updatedAt: env.clock.now().toISOString(),
      scan: {},
    });

    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'sm-1' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toMatchObject({ code: 'SELF_MERGE_BLOCKED' });

    // Another editor can merge
    const mRes = await merge(env.depsFor('user-2'), actorOf('user-2'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(mRes.changeset.status).toBe('merged');
  });

  it('merge: at most one Jira write per merge call', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'one-write' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    const beforeWrites = env.jira.callCounts.putFields;
    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(env.jira.callCounts.putFields - beforeWrites).toBe(1);
  });

  it('merge: a timeout on putFields reads back and finalizes when the tokens match', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'timeout-ok' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    // Timeout happens after Jira applied the write
    env.jira.failNext('putFields', { status: 'timeout', applied: true });

    const mRes = await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(mRes.changeset.status).toBe('merged');
    expect(mRes.verification.ok).toBe(true);
    expect(env.jira.callCounts.putFields).toBe(1); // PUT was never retried
  });

  it('E-C13 The write call times out or the network drops', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'timeout-fail' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    // Timeout before Jira processed the write
    env.jira.failNext('putFields', { status: 'timeout', applied: false });

    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toMatchObject({ code: 'JIRA_WRITE_FAILED' });
    expect(env.jira.callCounts.putFields).toBe(1);
    const failedCs = await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId));
    expect(failedCs?.status).toBe('failed');
  });

  it('merge: normalizedByJira is set when Jira changes only normalization', async () => {
    const env = makeTestEnv();
    env.jira.setDescriptionNormalizer((doc) => {
      if (!doc) return doc;
      return {
        ...doc,
        content: doc.content.map((n) => ({
          ...n,
          attrs: { ...(n.attrs ?? {}), jiraExtraAttr: 'v1' },
        })),
      };
    });

    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'norm-1' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    const mRes = await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(mRes.verification.ok).toBe(true);
    expect(mRes.verification.normalizedByJira).toBe(true);
  });

  it('E-C18 Jira stores the description in its own normal form', async () => {
    const env = makeTestEnv();
    env.jira.setDescriptionNormalizer((doc) =>
      doc ? { ...doc, content: doc.content.map((n) => ({ ...n, attrs: { ...n.attrs, id: 'gen' } })) } : doc
    );
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'e-c18' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    const mRes = await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(mRes.verification.normalizedByJira).toBe(true);
  });

  it('E-C19 Jira stored something different from what was sent', async () => {
    const env = makeTestEnv();
    env.jira.setDescriptionNormalizer(() => docOf(['Completely mangled by remote workflow post-function']));
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'e-c19' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    const mRes = await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(mRes.verification.ok).toBe(false);
  });

  it('merge: a 4xx from Jira sets status failed and the merge can be retried', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'retry-4xx' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    env.jira.failNext('putFields', { status: 400, messages: ['Field description is not on the edit screen'] });

    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toMatchObject({
      code: 'JIRA_WRITE_FAILED',
      details: { status: 400 },
    });

    const failed = await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId));
    expect(failed?.status).toBe('failed');
    expect(failed?.failure?.code).toBe('JIRA_WRITE_FAILED');

    // Retry by hand succeeds
    const retried = await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(retried.changeset.status).toBe('merged');
  });

  it("E-C06 The reviewer's tokens no longer match the issue, or the computed result differs from the one …", async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'stale-view' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    env.jira.editAsColleague('SW-12', 'user-2', {
      description: docOf(['Colleague edited something else.', 'Click on the clck button, checkout hangs.']),
    });

    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toMatchObject({
      code: 'STALE_VIEW',
      details: { field: 'description' },
    });
  });

  it('E-C16 Jira refuses the write (400, 403, 404, 409 or 5xx)', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({
        requestId: 'prio-bad',
        changes: [{ field: 'priority', op: 'set', value: 'UnknownPrio' }],
      })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    env.jira.failNext('putFields', { status: 400, messages: ["Priority 'UnknownPrio' is invalid"] });

    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toMatchObject({
      code: 'JIRA_WRITE_FAILED',
      details: { status: 400, messages: ["Priority 'UnknownPrio' is invalid"] },
    });
  });

  it('E-C17 Jira answers 429', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'rate-429' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    env.jira.failNext('putFields', { status: 429, retryAfterSec: 12 });

    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      details: { reason: 'jira', retryAfterSec: 12 },
    });
    expect(env.jira.callCounts.putFields).toBe(1);
    const stillProposed = await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId));
    expect(stillProposed?.status).toBe('proposed');
  });

  it('E-F04 Every write uses asUser of the person who clicked and never asApp', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-2'),
      actorOf('user-2'),
      'rovo',
      proposeInput({ requestId: 'as-user-only' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });
    expect(env.jira.writeLog.length).toBe(1);
    expect(env.jira.writeLog[0]?.asApp).toBe(false);
    expect(env.jira.writeLog[0]?.actorId).toBe('user-1');
  });

  it('E-A13 A delete or replace leaves the whole description empty', async () => {
    const env = makeTestEnv();
    env.jira.seedIssue(issueWith({ key: 'SW-20', id: '10020', doc: docOf(['Only block']) }));

    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-20',
      rationale: 'Clear block',
      changesJson: JSON.stringify([{ field: 'description', op: 'delete_block', blockText: 'Only block' }]),
      requestId: 'empty-desc',
    });
    const cs = (await env.store.get<Changeset>(keys.cs('10020', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-20');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v.currentTokens,
      expectedResultTokens: v.resultTokens,
    });

    expect(env.jira.getStoredIssue('SW-20')?.description).toBeNull();
  });

  it('E-C20 auto_merge_low, tier Low, the caller can Edit, allowSelfMerge on', async () => {
    const env = makeTestEnv();
    await env.store.set(keys.cfg('SW'), {
      schema: 1,
      projectKey: 'SW',
      reviewMode: 'auto_merge_low',
      allowSelfMerge: true,
      safetyNetEnabled: false,
      damageRemovedPct: 30,
      retentionDays: 90,
      updatedAt: env.clock.now().toISOString(),
      scan: {},
    });

    const autoMergeFn = async (d: typeof env.deps, actor: ReturnType<typeof actorOf>, csId: string) => {
      const cfg = await env.store.get<{ reviewMode: string; allowSelfMerge: boolean }>(keys.cfg('SW'));
      const cs = await env.store.get<Changeset>(keys.cs('10012', csId));
      if (!cs || cfg?.reviewMode !== 'auto_merge_low' || !cfg.allowSelfMerge || cs.risk.tier !== 'low') {
        return;
      }
      const perms = await d.jira.asUser().getPermissions(cs.issueKey);
      if (!perms.edit) return;
      const issue = await d.jira.asUser().getIssue(cs.issueKey);
      const v = await view(d, actor, cs, issue, true);
      await merge(d, actor, {
        changesetId: csId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      }, { auto: true });
    };

    const res = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({
        requestId: 'auto-1',
        changes: [{ field: 'labels', op: 'add', value: 'low-risk' }],
      }),
      { autoMergeFn }
    );
    expect(res.status).toBe('merged');
    expect(res.autoMerged).toBe(true);
    expect(tokenOf('labels', ['bug', 'low-risk'])).toBeDefined();
  });

  it('E-F09 & E-F10 workflow or screen restriction returns JIRA_WRITE_FAILED with Jira message', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'wf-fail' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);

    env.jira.failNext('putFields', { status: 400, messages: ['Field description is not on the edit screen'] });
    await expect(
      merge(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      })
    ).rejects.toMatchObject({
      code: 'JIRA_WRITE_FAILED',
      message: expect.stringContaining('not on the edit screen'),
    });
  });
});
