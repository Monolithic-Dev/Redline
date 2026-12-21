import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { propose } from '../../src/core/service/propose.js';
import { view, viewList } from '../../src/core/service/view.js';
import type { Changeset } from '../../src/core/types.js';
import { actorOf, docOf, issueWith, makeTestEnv, proposeInput } from '../support/builders.js';

describe('view service (T-B03)', () => {
  it('builds live view for proposed changesets with blockers when self-merge is off', async () => {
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
      proposeInput({ requestId: 'view-1' })
    );

    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');

    // Proposer cannot self-merge
    const selfView = await view(env.depsFor('user-1'), actorOf('user-1'), cs, issue, true);
    expect(selfView.actions.canMerge).toBe(false);
    expect(selfView.actions.canWithdraw).toBe(true);
    expect(selfView.actions.blockers.some((b) => b.includes('self-merge'))).toBe(true);

    // Another editor can merge
    const otherView = await view(env.depsFor('user-2'), actorOf('user-2'), cs, issue, true);
    expect(otherView.actions.canMerge).toBe(true);
    expect(otherView.actions.canWithdraw).toBe(false);
  });

  it('builds stored view with revertPreview for merged changesets and sorts viewList newest first', async () => {
    const env = makeTestEnv();
    const p1 = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ agent: 'A1', requestId: 'v-list-1' })
    );
    env.clock.advance(10);
    const p2 = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({
        agent: 'A2',
        requestId: 'v-list-2',
        changes: [{ field: 'labels', op: 'add', value: 'v2' }],
      })
    );

    const cs1 = (await env.store.get<Changeset>(keys.cs('10012', p1.changesetId)))!;
    const cs2 = (await env.store.get<Changeset>(keys.cs('10012', p2.changesetId)))!;
    const rows = viewList([cs1, cs2]);
    expect(rows.map((r) => r.id)).toEqual([cs2.id, cs1.id]);

    // Simulate merged record view
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');
    const mergedCs: Changeset = {
      ...cs1,
      status: 'merged',
      merge: {
        by: actorOf('user-1'),
        at: env.clock.now().toISOString(),
        auto: false,
        partial: false,
        appliedOps: [0],
        skippedOps: [],
        resultTokens: { description: 'tok' },
        risk: cs1.risk,
        preserve: cs1.preserve,
        verification: { ok: true, normalizedByJira: false, interleaved: false, checkedAt: env.clock.now().toISOString() },
        patches: { labels: { added: ['v2'], removed: [] } },
      },
    };
    const mv = await view(env.depsFor('user-1'), actorOf('user-1'), mergedCs, issue, true);
    expect(mv.actions.canRevert).toBe(true);
    expect(mv.actions.canMerge).toBe(false);
    expect(mv.revertPreview).toBeDefined();
    expect(mv.revertPreview?.patchStates).toEqual([]);
  });

  it('populates peerOverlaps for sibling open proposals modifying the same field', async () => {
    const env = makeTestEnv();
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');

    const pDesc1 = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'First description proposal',
      agent: 'Rovo Planner',
      changes: [
        {
          field: 'description',
          op: 'insert_block_after',
          position: 'end',
          markdown: 'QA section note.',
        },
      ],
      requestId: 'peer-1',
    });
    env.clock.advance(5);
    const pDesc2 = await propose(env.depsFor('user-2'), actorOf('user-2'), 'mcp', {
      issueKey: 'SW-12',
      rationale: 'Second overlapping description proposal',
      agent: 'Claude MCP',
      changes: [
        {
          field: 'description',
          op: 'insert_block_after',
          position: 'end',
          markdown: 'Release blocker note.',
        },
      ],
      requestId: 'peer-2',
    });
    env.clock.advance(5);
    await propose(env.depsFor('user-2'), actorOf('user-2'), 'panel', {
      issueKey: 'SW-12',
      rationale: 'Independent label-only proposal',
      changes: [{ field: 'labels', op: 'add', value: 'peer-safe' }],
      requestId: 'peer-label',
    });

    const cs1 = (await env.store.get<Changeset>(keys.cs('10012', pDesc1.changesetId)))!;
    const view1 = await view(env.depsFor('user-1'), actorOf('user-1'), cs1, issue, true);
    expect(view1.peerOverlaps).toEqual([
      {
        id: pDesc2.changesetId,
        agentName: 'Claude MCP',
        via: 'mcp',
        rationale: 'Second overlapping description proposal',
        fields: ['description'],
        riskTier: expect.any(String),
        thisFirstOk: true,
        peerFirstOk: true,
        recommendedOrder: 'either',
      },
    ]);
  });

  it('simulates asymmetric and conflicting merge orders across overlapping open proposals', async () => {
    const env = makeTestEnv();
    env.jira.seedIssue(
      issueWith({
        key: 'SW-88',
        id: '10088',
        doc: docOf(['First anchor paragraph.', 'Second trailing paragraph.']),
      })
    );
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-88');

    // A inserts after an anchor sentence; B renames that anchor sentence.
    // A -> B succeeds (anchor still exists when A runs, then B renames it).
    // B -> A conflicts (anchor text changed before A runs).
    const pAnchorInsert = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-88',
      rationale: 'Insert note after step one',
      agent: 'Rovo Planner',
      changes: [
        {
          field: 'description',
          op: 'insert_block_after',
          afterText: 'First anchor paragraph.',
          markdown: 'Added checklist note.',
        },
      ],
      requestId: 'order-a',
    });
    env.clock.advance(5);
    const pAnchorRename = await propose(env.depsFor('user-2'), actorOf('user-2'), 'mcp', {
      issueKey: 'SW-88',
      rationale: 'Rename first paragraph sentence',
      agent: 'Claude MCP',
      changes: [
        {
          field: 'description',
          op: 'replace_text',
          find: 'First anchor paragraph.',
          replace: 'Updated opening paragraph.',
        },
      ],
      requestId: 'order-b',
    });
    env.clock.advance(5);
    const pMutualConflict = await propose(env.depsFor('user-2'), actorOf('user-2'), 'panel', {
      issueKey: 'SW-88',
      rationale: 'Alternative edit to same first paragraph',
      agent: 'QA Editor',
      changes: [
        {
          field: 'description',
          op: 'replace_text',
          find: 'First anchor paragraph.',
          replace: 'Completely different opening sentence.',
        },
      ],
      requestId: 'order-c',
    });

    const csA = (await env.store.get<Changeset>(keys.cs('10088', pAnchorInsert.changesetId)))!;
    const csB = (await env.store.get<Changeset>(keys.cs('10088', pAnchorRename.changesetId)))!;

    const viewA = await view(env.depsFor('user-1'), actorOf('user-1'), csA, issue, true);
    const peerBFromA = viewA.peerOverlaps?.find((p) => p.id === pAnchorRename.changesetId);
    expect(peerBFromA).toMatchObject({
      thisFirstOk: true,
      peerFirstOk: false,
      recommendedOrder: 'this-first',
    });

    const viewB = await view(env.depsFor('user-2'), actorOf('user-2'), csB, issue, true);
    const peerAFromB = viewB.peerOverlaps?.find((p) => p.id === pAnchorInsert.changesetId);
    expect(peerAFromB).toMatchObject({
      thisFirstOk: false,
      peerFirstOk: true,
      recommendedOrder: 'peer-first',
    });
    const peerCFromB = viewB.peerOverlaps?.find((p) => p.id === pMutualConflict.changesetId);
    expect(peerCFromB).toMatchObject({
      thisFirstOk: false,
      peerFirstOk: false,
      recommendedOrder: 'manual',
    });
  });
});
