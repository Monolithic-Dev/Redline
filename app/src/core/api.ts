/**
 * Redline API Shapes
 * Wire types for panel resolvers and tools
 * Frozen by docs/data-model.md section 2.3
 */

import type {
  ChangesetStatus,
  ErrorCode,
  FieldDiff,
  FieldName,
  OpState,
  PreserveReport,
  RiskReasonCode,
  RiskTier,
  Tokens,
  Via,
  Actor,
} from './types';

export interface ApiError {
  code: ErrorCode;
  message: string;
  hint?: string;
  retryable: boolean | 'sometimes';
  details?: Record<string, unknown>;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export interface ChangesetSummary {
  id: string;
  issueKey: string;
  status: ChangesetStatus;
  via: Via;
  agentName: string | null;
  proposedBy: Actor;
  riskTier: RiskTier;
  rationale: string;
  opCount: number;
  summaryLine: string;
  createdAt: string;
  updatedAt: string;
  partial?: boolean;
  interleaved?: boolean;
}

export interface ChangesetView {
  issue: { id: string; key: string; summary: string };
  currentTokens: Tokens;
  resultTokens: Tokens;
  flags: { stale: boolean; conflict: boolean; interleaved: boolean };
  opStates: OpState[];
  diff: FieldDiff[];
  preserve: PreserveReport;
  risk: { tier: RiskTier; reasons: RiskReasonCode[] };
  actions: {
    canMerge: boolean;
    canPartialMerge: boolean;
    canReject: boolean;
    canWithdraw: boolean;
    canRevert: boolean;
    blockers: string[];
  };
  revertPreview?: {
    diff: FieldDiff[];
    patchStates: { index: number; state: 'clean' | 'approximate' | 'already-reverted' | 'conflict' }[];
    resultTokens: Tokens;
  };
}

export interface ProposeToolInput {
  issueKey: string;
  rationale: string;
  changesJson: string;
  agent?: string;
  requestId?: string;
  baseTokensJson?: string;
}

export interface ProposeResult {
  changesetId: string;
  status: ChangesetStatus;
  riskTier: RiskTier;
  riskReasons: RiskReasonCode[];
  summary: string;
  idempotent: boolean;
  autoMerged: boolean;
  nextStep: string;
}

export interface ReadBlock {
  ref: string;
  type: string;
  level?: number;
  lines: string[];
  rows?: string[][];
}

export interface ReadIssueOutput {
  issueKey: string;
  issueId: string;
  fields: {
    summary: { value: string; token: string };
    labels: { value: string[]; token: string };
    priority: { value: string | null; token: string };
    description: {
      token: string;
      truncated: boolean;
      blocks: ReadBlock[];
    };
  };
  openChangesets: {
    id: string;
    status: ChangesetStatus;
    agentName: string | null;
    summaryLine: string;
  }[];
  guidance: string;
}
