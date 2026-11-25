import {
  HIGH_REMOVED_PCT,
  MEDIUM_BLOCKS_TOUCHED,
  MEDIUM_REMOVED_PCT,
} from '../limits.js';
import type { Change, PreserveReport, RiskReasonCode, RiskTier } from '../types.js';

export interface RiskInput {
  preserve: PreserveReport;
  ops: Change[];
  blocksTouched: number; // changed + inserted + deleted top-level blocks
  insertedBlocks: number;
  summaryChanged: boolean;
}

export function assessRisk(input: RiskInput): { tier: RiskTier; reasons: RiskReasonCode[] } {
  const reasons: RiskReasonCode[] = [];

  // 1. High Risk Triggers
  if (input.preserve.lost.media && input.preserve.lost.media > 0) {
    reasons.push('LOST_MEDIA');
  }
  if (input.preserve.lost.mentions && input.preserve.lost.mentions > 0) {
    reasons.push('LOST_MENTIONS');
  }
  if (input.preserve.lost.links && input.preserve.lost.links > 0) {
    reasons.push('LOST_LINKS');
  }
  if (input.preserve.lost.tables && input.preserve.lost.tables > 0) {
    reasons.push('LOST_TABLES');
  }
  if (input.preserve.lost.unknown && input.preserve.lost.unknown > 0) {
    reasons.push('LOST_UNKNOWN');
  }
  if (input.preserve.removedPct >= HIGH_REMOVED_PCT) {
    reasons.push('REMOVED_30PCT');
  }

  const hasDeleteBlock = input.ops.some((op) => op.field === 'description' && op.op === 'delete_block');
  if (hasDeleteBlock) {
    reasons.push('DELETE_BLOCK');
  }

  if (reasons.length > 0) {
    return {
      tier: 'high',
      reasons,
    };
  }

  // 2. Medium Risk Triggers
  if (input.summaryChanged) {
    reasons.push('SUMMARY_CHANGED');
  }
  if (input.blocksTouched >= MEDIUM_BLOCKS_TOUCHED) {
    reasons.push('MANY_BLOCKS');
  }
  if (input.insertedBlocks > 0) {
    reasons.push('INSERTED_BLOCK');
  }
  if (input.preserve.removedPct >= MEDIUM_REMOVED_PCT) {
    reasons.push('REMOVED_10PCT');
  }

  if (reasons.length > 0) {
    return {
      tier: 'medium',
      reasons,
    };
  }

  // 3. Low Risk
  return {
    tier: 'low',
    reasons: [],
  };
}
