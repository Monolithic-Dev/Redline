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

  it('handles protected-issue revert version recording, summary/priority conflicts, INTERLEAVED, 429, STALE_VIEW, timeout, E-D04, E-D05', async () => {
    const env = makeTestEnv();
    await env.store.set(keys.prot('10012'), {
      issueId: '10012',
      issueKey: 'SW-12',
      projectKey: 'SW',
      source: 'button',
      by: actorOf('user-1'),
      protectedAt: env.clock.now().toISOString(),
      lastScanAt: null,
    });

    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'Multi-field for revert coverage',
      changesJson: JSON.stringify([
        { field: 'description', op: 'delete_block', blockText: 'Workaround: use Chrome until this is fixed.' },
        { field: 'summary', op: 'set', value: 'Updated Title' },
        { field: 'priority', op: 'set', value: 'High' },
      ]),
      requestId: 'rev-cov-1',
    });

    const cs1 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i1 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v1 = await view(env.depsFor('user-1'), actorOf('user-1'), cs1, i1, true);
    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v1.currentTokens,
      expectedResultTokens: v1.resultTokens,
    });

    // Colleague edits summary & priority & deletes remaining neighbours -> summary/priority conflict + E-D04 approximate
    env.jira.editAsColleague('SW-12', 'user-2', {
      summary: 'Colleague Title Override',
      priority: 'Lowest',
      description: docOf(['Completely different remaining block']),
    });

    const cs2 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i2 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v2 = await view(env.depsFor('user-1'), actorOf('user-1'), cs2, i2, true);
    expect(v2.revertPreview?.patchStates[0]?.state).toBe('approximate');

    // STALE_VIEW check on expectedCurrentTokens
    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: { summary: 'badtoken' },
        expectedResultTokens: {},
      })
    ).rejects.toMatchObject({ code: 'STALE_VIEW' });

    // summary and priority conflict without resolution
    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v2.currentTokens,
        expectedResultTokens: {},
      })
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      details: {
        ops: expect.arrayContaining([
          expect.objectContaining({ key: 'summary' }),
          expect.objectContaining({ key: 'priority' }),
        ]),
      },
    });

    // INTERLEAVED on revert pre-write check
    env.jira.setHooks({
      beforePreWriteCheck: () => {
        env.jira.editAsColleague('SW-12', 'user-2', { labelsAdd: ['interleave'] });
      },
    });
    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v2.currentTokens,
        expectedResultTokens: {},
        resolutions: { summary: 'keep-current', priority: 'force-revert' },
      })
    ).rejects.toMatchObject({ code: 'INTERLEAVED' });
    env.jira.clearHooks();

    // Refresh tokens after labels edit
    const i3 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v3 = await view(env.depsFor('user-1'), actorOf('user-1'), cs2, i3, true);

    // 429 RATE_LIMITED during revert
    env.jira.failNext('putFields', { status: 429, retryAfterSec: 4 });
    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v3.currentTokens,
        expectedResultTokens: {},
        resolutions: { summary: 'keep-current', priority: 'force-revert' },
      })
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });

    // Timeout during revert readback (not applied) -> JIRA_WRITE_FAILED, stays merged
    env.jira.failNext('putFields', { status: 'timeout', applied: false });
    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v3.currentTokens,
        expectedResultTokens: {},
        resolutions: { summary: 'keep-current', priority: 'force-revert' },
      })
    ).rejects.toMatchObject({ code: 'JIRA_WRITE_FAILED' });

    // Successful revert writes protected version record
    const revOk = await revert(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v3.currentTokens,
      expectedResultTokens: {},
      resolutions: { summary: 'keep-current', priority: 'force-revert' },
    });
    expect(revOk.changeset.status).toBe('reverted');
    expect(revOk.partial).toBe(true);
    expect(env.jira.getStoredIssue('SW-12')?.priority).toBe('Medium');
    expect(env.jira.getStoredIssue('SW-12')?.summary).toBe('Colleague Title Override');

    const vers = await env.store.list(keys.prefix('ver', '10012'));
    expect(vers.items.length).toBe(2); // merge + revert
  });

  it('E-D05 Someone already restored the old text by hand, plus STALE_VIEW on resultTokens and summary force-revert', async () => {
    const env = makeTestEnv();
    const pRes = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'E-D05 already undone',
      changesJson: JSON.stringify([
        { field: 'summary', op: 'set', value: 'Temp Summary' },
      ]),
      requestId: 'ed05-rev',
    });

    const cs1 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i1 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v1 = await view(env.depsFor('user-1'), actorOf('user-1'), cs1, i1, true);
    await merge(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v1.currentTokens,
      expectedResultTokens: v1.resultTokens,
    });

    // Someone manually restores old summary
    env.jira.editAsColleague('SW-12', 'user-2', { summary: 'Checkout fails on Safari' });
    const cs2 = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const i2 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v2 = await view(env.depsFor('user-1'), actorOf('user-1'), cs2, i2, true);

    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v2.currentTokens,
        expectedResultTokens: {},
      })
    ).rejects.toMatchObject({ code: 'ALREADY_APPLIED' });

    // Test STALE_VIEW on expectedResultTokens when reverting a live change
    env.jira.editAsColleague('SW-12', 'user-2', { summary: 'Colleague Other Summary' });
    const i3 = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const v3 = await view(env.depsFor('user-1'), actorOf('user-1'), cs2, i3, true);
    await expect(
      revert(env.depsFor('user-1'), actorOf('user-1'), {
        changesetId: pRes.changesetId,
        expectedCurrentTokens: v3.currentTokens,
        expectedResultTokens: { summary: 'stale-result-token' },
        resolutions: { summary: 'force-revert' },
      })
    ).rejects.toMatchObject({ code: 'STALE_VIEW' });

    const okForce = await revert(env.depsFor('user-1'), actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: v3.currentTokens,
      expectedResultTokens: {},
      resolutions: { summary: 'force-revert' },
    });
    expect(okForce.changeset.status).toBe('reverted');
    expect(env.jira.getStoredIssue('SW-12')?.summary).toBe('Checkout fails on Safari');
  });
});
