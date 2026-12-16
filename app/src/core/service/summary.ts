import { markdownToAdf } from '../adf/markdown.js';
import type { ChangesetPublic, ChangesetSummary } from '../api.js';
import type { Change, Changeset } from '../types.js';
import { stripControlChars } from './authorize.js';

function cut120(s: string): string {
  return s.length > 120 ? `${s.slice(0, 117)}...` : s;
}

export function summaryLine(ops: Change[], restoreTime?: string): string {
  if (restoreTime !== undefined) {
    return cut120(`restore version from ${stripControlChars(restoreTime)}`);
  }

  let replaceCount = 0;
  let insertCount = 0;
  let deleteCount = 0;
  let summaryChanged = false;
  let priorityTo: string | undefined;
  const labelsAdded: string[] = [];
  const labelsRemoved: string[] = [];

  for (const op of ops) {
    switch (op.op) {
      case 'replace_text':
        if (op.field === 'summary') {
          summaryChanged = true;
        } else {
          replaceCount++;
        }
        break;
      case 'insert_block_after': {
        try {
          insertCount += Math.max(1, markdownToAdf(op.markdown).length);
        } catch {
          insertCount++;
        }
        break;
      }
      case 'delete_block':
        deleteCount++;
        break;
      case 'set':
        if (op.field === 'summary') {
          summaryChanged = true;
        } else if (op.field === 'priority') {
          priorityTo = stripControlChars(op.value);
        }
        break;
      case 'add':
        labelsAdded.push(stripControlChars(op.value));
        break;
      case 'remove':
        labelsRemoved.push(stripControlChars(op.value));
        break;
    }
  }

  const parts: string[] = [];
  if (replaceCount === 1) parts.push('edit text');
  else if (replaceCount > 1) parts.push(`edit text (×${replaceCount})`);

  if (insertCount === 1) parts.push('insert 1 block');
  else if (insertCount > 1) parts.push(`insert ${insertCount} blocks`);

  if (deleteCount === 1) parts.push('delete 1 block');
  else if (deleteCount > 1) parts.push(`delete ${deleteCount} blocks`);

  if (summaryChanged) parts.push('change summary');
  if (priorityTo !== undefined) parts.push(`set priority to ${priorityTo}`);
  for (const l of labelsAdded) parts.push(`add label ${l}`);
  for (const l of labelsRemoved) parts.push(`remove label ${l}`);

  if (parts.length === 0) return 'no changes';
  return cut120(parts.join('; '));
}

export function opLabels(ops: Change[]): string[] {
  return ops.map((op) => {
    switch (op.op) {
      case 'replace_text':
        return op.field === 'summary'
          ? 'Edit text in summary'
          : cut120(op.blockRef ? `Edit text in block ${stripControlChars(op.blockRef)}` : 'Edit text in description');
      case 'insert_block_after':
        return cut120(
          op.position
            ? `Insert block at ${op.position} of description`
            : 'Insert block in description'
        );
      case 'delete_block':
        return cut120(
          op.blockRef
            ? `Delete block ${stripControlChars(op.blockRef)} from description`
            : 'Delete block from description'
        );
      case 'set':
        return op.field === 'priority'
          ? cut120(`Set priority to ${stripControlChars(op.value)}`)
          : 'Change summary';
      case 'add':
        return cut120(`Add label ${stripControlChars(op.value)}`);
      case 'remove':
        return cut120(`Remove label ${stripControlChars(op.value)}`);
    }
  });
}

export function summarize(cs: Changeset): ChangesetSummary {
  const restoreTime = cs.restore ? cs.createdAt : undefined;
  return {
    id: cs.id,
    issueKey: cs.issueKey,
    status: cs.status,
    via: cs.via,
    agentName: cs.agentName,
    proposedBy: cs.proposedBy,
    riskTier: cs.risk.tier,
    rationale: cs.rationale,
    opCount: cs.ops.length,
    summaryLine: summaryLine(cs.ops, restoreTime),
    createdAt: cs.createdAt,
    updatedAt: cs.updatedAt,
    ...(cs.merge?.partial ? { partial: true } : {}),
    ...(cs.flags.interleaved ? { interleaved: true } : {}),
    ...(cs.status === 'rejected' && cs.review?.comment ? { rejectComment: cs.review.comment } : {}),
  };
}

export function toPublicChangeset(cs: Changeset): ChangesetPublic {
  const { ops, baseTokens: _bt, inputHash: _ih, requestId: _ri, merge, ...rest } = cs;
  let publicMerge: ChangesetPublic['merge'];
  if (merge) {
    const { patches: _p, ...mergeRest } = merge;
    publicMerge = mergeRest;
  }
  return {
    ...rest,
    ...(publicMerge ? { merge: publicMerge } : {}),
    opLabels: opLabels(ops),
  };
}
