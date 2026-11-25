import { RedlineError } from '../errors.js';
import type { Change, FieldName, FieldSet, OpState } from '../types.js';
import { applyResolved } from './apply.js';
import { tokenOf } from './canonical.js';
import { countNodes } from './preserve.js';
import { displayLines } from './plain.js';
import { resolveOp } from './resolve.js';

export interface MergePlan {
  result: FieldSet;
  opStates: OpState[];
  applied: number[];
  skippedOps: number[];
  touchedFields: FieldName[];
}

export function planMerge(cur: FieldSet, ops: Change[]): MergePlan {
  let state = cur;
  const opStates: OpState[] = [];
  const applied: number[] = [];
  const skippedOps: number[] = [];
  const touchedFields = new Set<FieldName>();

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (!op) continue;
    touchedFields.add(op.field);

    try {
      const r = resolveOp(state, op, i);
      state = applyResolved(state, r);
      opStates.push({ index: i, state: 'ready' });
      applied.push(i);
    } catch (err) {
      if (err instanceof RedlineError) {
        if (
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
          skippedOps.push(i);
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }
  }

  return {
    result: state,
    opStates,
    applied,
    skippedOps,
    touchedFields: Array.from(touchedFields),
  };
}

export interface VerificationResult {
  ok: boolean;
  normalizedByJira?: boolean;
  mismatchedFields?: FieldName[];
}

export function verifyWrite(
  expected: FieldSet,
  back: FieldSet,
  fields?: FieldName[]
): VerificationResult {
  const checkFields: FieldName[] = fields ?? ['description', 'summary', 'labels', 'priority'];
  const mismatched: FieldName[] = [];
  let normalizedByJira = false;

  for (const f of checkFields) {
    const expToken = tokenOf(f, expected[f]);
    const backToken = tokenOf(f, back[f]);

    if (expToken !== backToken) {
      if (f === 'description') {
        // Structural comparison fallback
        const expLines = (expected.description?.content ?? []).flatMap(displayLines).join('\n');
        const backLines = (back.description?.content ?? []).flatMap(displayLines).join('\n');
        const expCounts = JSON.stringify(countNodes(expected.description));
        const backCounts = JSON.stringify(countNodes(back.description));

        if (expLines === backLines && expCounts === backCounts) {
          normalizedByJira = true;
          continue;
        }
      }
      mismatched.push(f);
    }
  }

  return {
    ok: mismatched.length === 0,
    ...(normalizedByJira ? { normalizedByJira: true } : {}),
    ...(mismatched.length > 0 ? { mismatchedFields: mismatched } : {}),
  };
}
