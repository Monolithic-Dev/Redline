import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { merge } from '../../src/core/service/merge.js';
import { propose } from '../../src/core/service/propose.js';
import { revert } from '../../src/core/service/revert.js';
import { view } from '../../src/core/service/view.js';
import type { Changeset } from '../../src/core/types.js';
import { actorOf, docOf, issueWith, makeTestEnv, proposeInput } from '../support/builders.js';

describe('revert service (T-B05)', () => {
  it('revert: reverting twice gives NOT_PROPOSED and one write in total', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'rev-twice' })
    );

    const cs1 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i1 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v1 = await view(env.depsFor('user-1'), actorOf('user-1'), cs1, i1, true);

    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v1.currentTokens,
      expectedResultTokens: v1.resultTokens,
    });

    const cs2 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i2 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v2 = await view(env.depsFor('user-1'), actorOf('user-1'), cs2, i2, true);

    const writesBeforeRevert = env.jira.callCounts.putFields;
    const rev1 = await revert(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v2.currentTokens,
      expectedResultTokens: v2.revertPreview!.resultTokens,
    });
    expect(rev1.changeset.status).toBe('reverted');
    expect(env.jira.callCounts.putFields - writesBeforeRevert).toBe(1);

    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v2.currentTokens,
        expectedResultTokens: v2.revertPreview!.resultTokens,
      })
    ).rejects.toMatchObject({
      code: 'NOT_PROPOSED',
      details: { status: 'reverted' },
    });
    expect(env.jira.callCounts.putFields - writesBeforeRevert).toBe(1);
  });

  it('E-D06 Undo is clicked twice', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'ed06' })
    );
    const cs1 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i1 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v1 = await view(env.depsFor('user-1'), actorOf('user-1'), cs1, i1, true);
    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v1.currentTokens,
      expectedResultTokens: v1.resultTokens,
    });

    const cs2 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i2 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v2 = await view(env.depsFor('user-1'), actorOf('user-1'), cs2, i2, true);

    await revert(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v2.currentTokens,
      expectedResultTokens: v2.revertPreview!.resultTokens,
    });

    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v2.currentTokens,
        expectedResultTokens: v2.revertPreview!.resultTokens,
      })
    ).rejects.toMatchObject({
      code: 'NOT_PROPOSED',
      details: { status: 'reverted' },
    });
  });

  it('E-D03 Undo after a later edit to the same block', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'ed03' })
    );
    const cs1 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i1 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v1 = await view(env.depsFor('user-1'), actorOf('user-1'), cs1, i1, true);
    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v1.currentTokens,
      expectedResultTokens: v1.resultTokens,
    });

    // Colleague edits the SAME block completely differently after merge
    env.jira.editAsColleague('SW-12', 'user-2', {
      description: docOf([
        'Customers on Safari cannot complete checkout.',
        'Open the store in Safari 17.',
        'Completely rewritten step 3 by colleague after merge.',
        'Workaround: use Chrome until this is fixed.',
      ]),
    });

    const cs2 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i2 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v2 = await view(env.depsFor('user-1'), actorOf('user-1'), cs2, i2, true);
    expect(v2.revertPreview?.patchStates[0]?.state).toBe('conflict');

    // Without resolution -> CONFLICT with key
    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v2.currentTokens,
        expectedResultTokens: {},
      })
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      details: {
        ops: expect.arrayContaining([expect.objectContaining({ key: 'description:0' })]),
      },
    });

    // Force-revert puts the old text back
    const forced = await revert(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v2.currentTokens,
      expectedResultTokens: {},
      resolutions: { 'description:0': 'force-revert' },
    });
    expect(forced.changeset.status).toBe('reverted');
    expect(JSON.stringify(env.jira.getStoredIssue('SW-12')?.description)).toContain(
      'Click on the clck button, checkout hangs.'
    );
  });

  it('E-D07 Undo of a partial merge', async () => {
    const env = makeTestEnv();
    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'Two ops for partial merge',
      changesJson: JSON.stringify([
        { field: 'description', op: 'replace_text', find: 'Click on the clck button, checkout hangs.', replace: 'Click Pay button.' },
        { field: 'labels', op: 'add', value: 'partial-added' },
      ]),
      requestId: 'ed07',
    });

    // Edit the sentence before merge so op 0 conflicts, op 1 stays ready
    env.jira.editAsColleague('SW-12', 'user-2', {
      description: docOf([
        'Customers on Safari cannot complete checkout.',
        'Open the store in Safari 17.',
        'Colleague edited step 3.',
        'Workaround: use Chrome until this is fixed.',
      ]),
    });

    const cs1 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i1 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v1 = await view(env.depsFor('user-1'), actorOf('user-1'), cs1, i1, true);

    const mRes = await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v1.currentTokens,
      expectedResultTokens: v1.resultTokens,
      partial: true,
    });
    expect(mRes.partial).toBe(true);
    expect(mRes.mergedFields).toEqual(['labels']);

    const cs2 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i2 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v2 = await view(env.depsFor('user-1'), actorOf('user-1'), cs2, i2, true);

    const revRes = await revert(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v2.currentTokens,
      expectedResultTokens: v2.revertPreview!.resultTokens,
    });
    expect(revRes.revertedFields).toEqual(['labels']);
    expect(env.jira.getStoredIssue('SW-12')?.labels).not.toContain('partial-added');
    expect(JSON.stringify(env.jira.getStoredIssue('SW-12')?.description)).toContain('Colleague edited step 3.');
  });

  it('E-D08 Undo a merge that added a label the issue already had', async () => {
    const env = makeTestEnv();
    env.jira.seedIssue(issueWith({ key: 'SW-33', id: '10033', labels: ['existing-lbl'] }));

    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-33',
      rationale: 'Add existing label and summary change',
      changesJson: JSON.stringify([
        { field: 'labels', op: 'add', value: 'existing-lbl' },
        { field: 'summary', op: 'set', value: 'New title' },
      ]),
      requestId: 'ed08',
    });

    const cs1 = (await env.store.get<Changeset>(keys.cs('10033', pRes.changesetId)))!;
    const i1 = await env.depsFor('user-1').jira.asUser().getIssue('SW-33');
    const v1 = await view(env.depsFor('user-1'), actorOf('user-1'), cs1, i1, true);
    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v1.currentTokens,
      expectedResultTokens: v1.resultTokens,
    });

    const cs2 = (await env.store.get<Changeset>(keys.cs('10033', pRes.changesetId)))!;
    const i2 = await env.depsFor('user-1').jira.asUser().getIssue('SW-33');
    const v2 = await view(env.depsFor('user-1'), actorOf('user-1'), cs2, i2, true);
    await revert(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v2.currentTokens,
      expectedResultTokens: v2.revertPreview!.resultTokens,
    });

    expect(env.jira.getStoredIssue('SW-33')?.labels).toContain('existing-lbl');
    expect(env.jira.getStoredIssue('SW-33')?.summary).toBe('Checkout fails on Safari');
  });

  it('failed revert leaves changeset status as merged and logs event', async () => {
    const env = makeTestEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'rev-fail-merged' })
    );
    const cs1 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i1 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v1 = await view(env.depsFor('user-1'), actorOf('user-1'), cs1, i1, true);
    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v1.currentTokens,
      expectedResultTokens: v1.resultTokens,
    });

    const cs2 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i2 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v2 = await view(env.depsFor('user-1'), actorOf('user-1'), cs2, i2, true);

    env.jira.failNext('putFields', { status: 400, messages: ['Workflow blocks update'] });
    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v2.currentTokens,
        expectedResultTokens: v2.revertPreview!.resultTokens,
      })
    ).rejects.toMatchObject({ code: 'JIRA_WRITE_FAILED' });

    const after = await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId));
    expect(after?.status).toBe('merged');
    expect(after?.events[after.events.length - 1]?.type).toBe('failed');
  });
});
