import { applyResolved } from '../adf/apply.js';
import { blocksOf } from '../adf/blocks.js';
import { markdownToAdf } from '../adf/markdown.js';
import { leavesOf, plainOf } from '../adf/plain.js';
import { resolveOp } from '../adf/resolve.js';
import { RedlineError } from '../errors.js';
import type { Change, ErrorCode, FieldName, FieldSet, OpState, Tokens } from '../types.js';
import { tokensForFieldSet } from './lock.js';

export interface PlanMergeResult {
  result: FieldSet;
  opStates: OpState[];
  applied: number[];
  skipped: { index: number; reason: ErrorCode; detail?: string }[];
  touchedFields: FieldName[];
  currentTokens: Tokens;
  resultTokens: Tokens;
  stale: boolean;
  conflict: boolean;
  allApplied: boolean;
  allConflict: boolean;
}

function isSimpleOpAlreadyApplied(state: FieldSet, op: Change): boolean {
  if (op.field === 'summary' && op.op === 'set') {
    return state.summary === op.value;
  }
  if (op.field === 'priority' && op.op === 'set') {
    return state.priority === op.value;
  }
  if (op.field === 'labels' && op.op === 'add') {
    return state.labels.includes(op.value);
  }
  if (op.field === 'labels' && op.op === 'remove') {
    return !state.labels.includes(op.value);
  }
  return false;
}

function looksApplied(state: FieldSet, op: Change): boolean {
  if (op.op === 'replace_text') {
    const normFind = op.find.replace(/\u00a0/g, ' ');
    const normRepl = op.replace.replace(/\u00a0/g, ' ');
    if (op.field === 'summary') {
      return !state.summary.includes(normFind) && state.summary.includes(normRepl);
    }
    const leaves = leavesOf(state.description);
    const hasFind = leaves.some((l) => plainOf(l.leaf).includes(normFind));
    const hasRepl = leaves.some((l) => plainOf(l.leaf).includes(normRepl));
    return !hasFind && hasRepl;
  }

  if (op.op === 'insert_block_after') {
    const insertedNodes = markdownToAdf(op.markdown);
    if (insertedNodes.length === 0) return false;
    const tempFs: FieldSet = { ...state };
    try {
      const resolved = resolveOp(tempFs, op, 0);
      if (resolved.kind !== 'insert') return false;
      const insertedBlocks = blocksOf({ type: 'doc', version: 1, content: insertedNodes });
      const curBlocks = blocksOf(state.description);
      if (resolved.at + insertedBlocks.length > curBlocks.length) return false;
      return insertedBlocks.every(
        (b, idx) => curBlocks[resolved.at + idx]?.fp === b.fp
      );
    } catch {
      return false;
    }
  }

  return isSimpleOpAlreadyApplied(state, op);
}

export function planMerge(
  cur: FieldSet,
  ops: Change[],
  baseTokens?: Tokens
): PlanMergeResult {
  let state = cur;
  const opStates: OpState[] = [];
  const applied: number[] = [];
  const skipped: { index: number; reason: ErrorCode; detail?: string }[] = [];
  const touchedSet = new Set<FieldName>();

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (!op) continue;
    touchedSet.add(op.field);

    if (isSimpleOpAlreadyApplied(state, op)) {
      opStates.push({
        index: i,
        state: 'already-applied',
        reason: 'ALREADY_APPLIED',
        detail: 'Target value is already present',
      });
      skipped.push({ index: i, reason: 'ALREADY_APPLIED', detail: 'Target value is already present' });
      continue;
    }

    if (op.op === 'insert_block_after' && looksApplied(state, op)) {
      opStates.push({
        index: i,
        state: 'already-applied',
        reason: 'ALREADY_APPLIED',
        detail: 'Inserted block is already present at anchor',
      });
      skipped.push({ index: i, reason: 'ALREADY_APPLIED', detail: 'Inserted block is already present' });
      continue;
    }

    try {
      const resolved = resolveOp(state, op, i);
      state = applyResolved(state, resolved);
      opStates.push({ index: i, state: 'ready' });
      applied.push(i);
    } catch (err) {
      if (err instanceof RedlineError) {
        if (err.code === 'ANCHOR_NOT_FOUND' && looksApplied(state, op)) {
          opStates.push({
            index: i,
            state: 'already-applied',
            reason: 'ALREADY_APPLIED',
            detail: 'found the new text, not the old',
          });
          skipped.push({ index: i, reason: 'ALREADY_APPLIED', detail: 'found the new text, not the old' });
        } else if (
          err.code === 'ANCHOR_NOT_FOUND' ||
          err.code === 'ANCHOR_AMBIGUOUS' ||
          err.code === 'SPANS_INLINE_NODE' ||
          err.code === 'BLOCK_CHANGED'
        ) {
          opStates.push({
            index: i,
            state: 'conflict',
            reason: err.code,
            detail: err.message,
          });
          skipped.push({ index: i, reason: err.code, detail: err.message });
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }
  }

  const touchedFields = Array.from(touchedSet);
  const currentTokens = tokensForFieldSet(cur, touchedFields);
  const resultTokens = tokensForFieldSet(state, touchedFields);
  const stale = baseTokens
    ? touchedFields.some((f) => baseTokens[f] !== undefined && baseTokens[f] !== currentTokens[f])
    : false;
  const conflict = opStates.some((s) => s.state === 'conflict');
  const allApplied = opStates.length > 0 && opStates.every((s) => s.state === 'already-applied');
  const allConflict = opStates.length > 0 && opStates.every((s) => s.state === 'conflict');

  return {
    result: state,
    opStates,
    applied,
    skipped,
    touchedFields,
    currentTokens,
    resultTokens,
    stale,
    conflict,
    allApplied,
    allConflict,
  };
}
