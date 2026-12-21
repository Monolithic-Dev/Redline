import { diffFields } from '../adf/diff';
import { naiveLoss } from '../adf/naive';
import { planRevert } from '../adf/patches';
import { displayLines } from '../adf/plain';
import { preserveReport } from '../adf/preserve';
import { assessRisk } from '../adf/risk';
import type { ChangesetSummary, ChangesetView, PeerOverlapSummary } from '../api';
import { keys } from '../keys';
import type { Deps, IssueSnapshot } from '../ports';
import type {
  Actor,
  AdfNode,
  Changeset,
  DiffBlock,
  FieldDiff,
  FieldName,
  FieldSet,
  OpState,
  Patches,
} from '../types';
import { SCHEMA } from '../version';
import { readProjectConfig } from './authorize';
import { issueToFieldSet, listAllByPrefix, tokensForFieldSet } from './lock';
import { planMerge } from './plan';
import { summarize } from './summary';

function touchedFieldsOf(cs: Changeset): FieldName[] {
  const s = new Set<FieldName>(Object.keys(cs.baseTokens) as FieldName[]);
  for (const op of cs.ops) s.add(op.field);
  if (cs.restore) {
    for (const f of cs.restore.fields) s.add(f);
  }
  return Array.from(s);
}

const SIMULATE_DESC_MAX_BYTES = 50_000;
const SIMULATE_PEER_CAP = 3;

function simulateMergeOrder(
  curFs: FieldSet,
  cs: Changeset,
  other: Changeset
): Pick<PeerOverlapSummary, 'thisFirstOk' | 'peerFirstOk' | 'recommendedOrder'> {
  const firstRun = planMerge(curFs, cs.ops, cs.baseTokens);
  const afterThis = !firstRun.conflict
    ? planMerge(firstRun.result, other.ops, other.baseTokens)
    : undefined;
  const thisFirstOk = Boolean(afterThis && !afterThis.conflict);

  const peerRun = planMerge(curFs, other.ops, other.baseTokens);
  const afterPeer = !peerRun.conflict
    ? planMerge(peerRun.result, cs.ops, cs.baseTokens)
    : undefined;
  const peerFirstOk = Boolean(afterPeer && !afterPeer.conflict);

  const recommendedOrder: PeerOverlapSummary['recommendedOrder'] =
    thisFirstOk && peerFirstOk
      ? 'either'
      : thisFirstOk
        ? 'this-first'
        : peerFirstOk
          ? 'peer-first'
          : 'manual';

  return { thisFirstOk, peerFirstOk, recommendedOrder };
}

async function findPeerOverlaps(
  deps: Deps,
  cs: Changeset,
  curFs: FieldSet
): Promise<PeerOverlapSummary[]> {
  const ownFields = new Set(cs.ops.map((op) => op.field));
  if (ownFields.size === 0) return [];

  const siblings = await listAllByPrefix<Changeset>(deps, keys.prefix('cs', cs.issueId), 50);
  const matches: Array<{ summary: PeerOverlapSummary; other: Changeset; createdAt: string }> = [];

  for (const entry of siblings) {
    const other = entry.value;
    if (!other || other.schema !== SCHEMA || other.id === cs.id || other.status !== 'proposed') {
      continue;
    }
    const overlapFields = Array.from(
      new Set(other.ops.map((op) => op.field).filter((f) => ownFields.has(f)))
    );
    if (overlapFields.length === 0) continue;

    matches.push({
      summary: {
        id: other.id,
        agentName: other.agentName,
        via: other.via,
        rationale: other.rationale,
        fields: overlapFields,
        riskTier: other.risk.tier,
      },
      other,
      createdAt: other.createdAt,
    });
  }

  const canSimulate = JSON.stringify(curFs.description).length <= SIMULATE_DESC_MAX_BYTES;
  return matches
    .sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0))
    .slice(0, 5)
    .map((item, idx) =>
      canSimulate && idx < SIMULATE_PEER_CAP
        ? { ...item.summary, ...simulateMergeOrder(curFs, cs, item.other) }
        : item.summary
    );
}

function diffFromPatches(patches: Patches): FieldDiff[] {
  const diffs: FieldDiff[] = [];

  if (patches.description && patches.description.length > 0) {
    const blocks: DiffBlock[] = patches.description.map((p) => {
      if (p.kind === 'insert') {
        const afterNode = p.afterJson ? (JSON.parse(p.afterJson) as AdfNode) : undefined;
        const afterLines = afterNode ? displayLines(afterNode) : [];
        return {
          kind: 'inserted',
          blockType: afterNode?.type ?? 'paragraph',
          lines: afterLines.map((l) => ({ op: 'ins', after: l })),
        };
      }
      if (p.kind === 'delete') {
        const beforeNode = p.beforeJson ? (JSON.parse(p.beforeJson) as AdfNode) : undefined;
        const beforeLines = beforeNode ? displayLines(beforeNode) : [];
        return {
          kind: 'deleted',
          blockType: beforeNode?.type ?? 'paragraph',
          lines: beforeLines.map((l) => ({ op: 'del', before: l })),
        };
      }
      const beforeNode = p.beforeJson ? (JSON.parse(p.beforeJson) as AdfNode) : undefined;
      const afterNode = p.afterJson ? (JSON.parse(p.afterJson) as AdfNode) : undefined;
      const beforeText = beforeNode ? displayLines(beforeNode).join('\n') : '';
      const afterText = afterNode ? displayLines(afterNode).join('\n') : '';
      return {
        kind: 'changed',
        blockType: afterNode?.type ?? beforeNode?.type ?? 'paragraph',
        lines: [{ op: 'mod', before: beforeText, after: afterText }],
      };
    });
    diffs.push({ field: 'description', blocks });
  }

  if (patches.summary) {
    diffs.push({
      field: 'summary',
      before: patches.summary.before,
      after: patches.summary.after,
    });
  }

  if (patches.labels) {
    diffs.push({
      field: 'labels',
      added: patches.labels.added,
      removed: patches.labels.removed,
    });
  }

  if (patches.priority) {
    diffs.push({
      field: 'priority',
      before: patches.priority.before ?? '',
      after: patches.priority.after ?? '',
    });
  }

  return diffs;
}

export async function view(
  deps: Deps,
  actor: Actor,
  cs: Changeset,
  issue: IssueSnapshot,
  canEdit?: boolean
): Promise<ChangesetView> {
  const curFs = issueToFieldSet(issue);
  const editPerm =
    canEdit !== undefined
      ? canEdit
      : (await deps.jira.asUser().getPermissions(issue.key)).edit;
  const cfg = await readProjectConfig(deps, issue.projectKey);
  const isProposer = cs.proposedBy.accountId === actor.accountId;

  if (cs.status === 'proposed' || cs.status === 'failed') {
    const plan = planMerge(curFs, cs.ops, cs.baseTokens);
    const diff = diffFields(curFs, plan.result);
    const preserve = preserveReport(curFs.description, plan.result.description, issue.attachmentCount);

    const descDiff = diff.find((d) => d.field === 'description');
    const blocksTouched = descDiff?.blocks
      ? descDiff.blocks.filter((b) => b.kind !== 'unchanged').length
      : 0;
    const insertedBlocks = descDiff?.blocks
      ? descDiff.blocks.filter((b) => b.kind === 'inserted').length
      : 0;

    const risk = assessRisk({
      ops: cs.ops,
      preserve,
      blocksTouched,
      insertedBlocks,
      summaryChanged: plan.result.summary !== curFs.summary,
    });

    const blockers: string[] = [];
    if (!editPerm) {
      blockers.push('You need Edit permission on this issue to review or merge.');
    }
    if (!cfg.allowSelfMerge && isProposer) {
      blockers.push('You proposed this and self-merge is off.');
    }
    if (plan.conflict) {
      blockers.push('One or more changes conflict with recent edits.');
    }
    if (plan.allApplied) {
      blockers.push('Every change is already present in this issue.');
    }

    const canMerge =
      editPerm && !plan.conflict && !plan.allApplied && (cfg.allowSelfMerge || !isProposer);
    const canPartialMerge = Boolean(
      deps.features.partialMerge &&
        editPerm &&
        plan.conflict &&
        plan.applied.length > 0 &&
        (cfg.allowSelfMerge || !isProposer)
    );

    const [computedNaiveLoss, peerOverlaps] = await Promise.all([
      Promise.resolve(
        deps.features.naiveLossCard ? naiveLoss(curFs.description, plan.result.description, cs.ops) : undefined
      ),
      findPeerOverlaps(deps, cs, curFs),
    ]);

    return {
      issue: { id: issue.id, key: issue.key, summary: issue.summary },
      currentTokens: plan.currentTokens,
      resultTokens: plan.resultTokens,
      flags: {
        stale: plan.stale,
        conflict: plan.conflict,
        interleaved: Boolean(cs.flags.interleaved),
      },
      opStates: plan.opStates,
      diff,
      preserve,
      ...(computedNaiveLoss && computedNaiveLoss.totalLost > 0
        ? { naiveLoss: computedNaiveLoss }
        : {}),
      ...(peerOverlaps.length > 0 ? { peerOverlaps } : {}),
      risk,
      actions: {
        canMerge,
        canPartialMerge,
        canReject: editPerm,
        canWithdraw: isProposer,
        canRevert: false,
        blockers,
      },
    };
  }

  const touched = touchedFieldsOf(cs);
  const currentTokens = tokensForFieldSet(curFs, touched);
  const resultTokens = cs.merge?.resultTokens ?? currentTokens;
  const patches = cs.merge?.patches ?? {};
  const diff = diffFromPatches(patches);
  const preserve = cs.merge?.preserve ?? cs.preserve;
  const risk = cs.merge?.risk ?? cs.risk;

  const opStates: OpState[] = cs.ops.map((_, idx) => {
    const skipped = cs.merge?.skippedOps.find((s) => s.index === idx);
    if (skipped) {
      return {
        index: idx,
        state: skipped.reason === 'ALREADY_APPLIED' ? 'already-applied' : 'conflict',
        reason: skipped.reason,
      };
    }
    return { index: idx, state: 'ready' };
  });

  let revertPreview: ChangesetView['revertPreview'];
  if (cs.status === 'merged' && cs.merge) {
    const rev = planRevert(curFs, cs.merge.patches);
    const revDiff = diffFields(curFs, rev.result);
    revertPreview = {
      diff: revDiff,
      patchStates: rev.patchStates.map((ps) => ({ index: ps.index, state: ps.state })),
      resultTokens: tokensForFieldSet(rev.result, touched),
    };
  }

  const blockers: string[] = [];
  if (cs.status === 'merged' && !editPerm) {
    blockers.push('You need Edit permission on this issue to revert.');
  }

  return {
    issue: { id: issue.id, key: issue.key, summary: issue.summary },
    currentTokens,
    resultTokens,
    flags: {
      stale: false,
      conflict: false,
      interleaved: Boolean(cs.flags.interleaved),
    },
    opStates,
    diff,
    preserve,
    risk,
    actions: {
      canMerge: false,
      canPartialMerge: false,
      canReject: false,
      canWithdraw: false,
      canRevert: cs.status === 'merged' && editPerm && deps.features.revert,
      blockers,
    },
    ...(revertPreview ? { revertPreview } : {}),
  };
}

export function viewList(changesets: Changeset[]): ChangesetSummary[] {
  return [...changesets]
    .sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0))
    .map(summarize);
}
