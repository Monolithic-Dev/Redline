/**
 * Redline API Shapes
 * Wire types for panel resolvers and tools
 * Frozen by docs/data-model.md section 2.3 and docs/api-spec.md section 2.2
 */

import type { Features } from './features';
import type {
  Actor,
  Change,
  Changeset,
  ChangesetStatus,
  Counts,
  DamageFlag,
  ErrorCode,
  FieldDiff,
  FieldName,
  OpState,
  PreserveReport,
  ProjectConfig,
  RiskReasonCode,
  RiskTier,
  Tokens,
  Verification,
  VersionRecord,
  Via,
} from './types';

export interface Page {
  limit?: number;
  cursor?: string;
}

export interface Paged<T> {
  items: T[];
  nextCursor?: string;
}

export interface SettingsView {
  reviewMode: 'review_all' | 'auto_merge_low';
  allowSelfMerge: boolean;
  safetyNetEnabled: boolean;
  damageRemovedPct: number;
  retentionDays: number;
}

export interface ApiError {
  code: ErrorCode;
  message: string;
  hint?: string;
  retryable: boolean | 'sometimes';
  details?: Record<string, unknown>;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export interface NaiveLossReport {
  media: number;
  mentions: number;
  links: number;
  tables: number;
  panels: number;
  codeBlocks: number;
  statuses: number;
  dates: number;
  emojis: number;
  unknown: number;
  totalLost: number;
}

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
  rejectComment?: string;
}

export interface PeerOverlapSummary {
  id: string;
  agentName: string | null;
  via: Via;
  rationale: string;
  fields: FieldName[];
  riskTier: RiskTier;
  thisFirstOk?: boolean;
  peerFirstOk?: boolean;
  recommendedOrder?: 'either' | 'this-first' | 'peer-first' | 'manual';
}

export interface ChangesetView {
  issue: { id: string; key: string; summary: string };
  currentTokens: Tokens;
  resultTokens: Tokens;
  flags: { stale: boolean; conflict: boolean; interleaved: boolean };
  opStates: OpState[];
  diff: FieldDiff[];
  preserve: PreserveReport;
  naiveLoss?: NaiveLossReport;
  peerOverlaps?: PeerOverlapSummary[];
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

export interface GetHomeStateReq {
  projectKey?: string;
}

export interface HomeState {
  user: { accountId: string; displayName?: string };
  features: Features;
  projects: { key: string; name: string }[];
  projectKey: string | null;
  open: ChangesetSummary[];
  recent?: ChangesetSummary[];
  protectedCount?: number;
  sampleIssues: { key: string; summary: string }[];
  app: { version: string; contract: string };
}

export interface GetIssueStateReq {
  issueKey: string;
}

export interface IssueState {
  issue: { id: string; key: string; projectKey: string; summary: string };
  me: { accountId: string };
  features: Features;
  permissions: { canEdit: boolean; isProjectAdmin: boolean };
  settings: SettingsView;
  protection: { protected: boolean; since?: string; lastVersionAt?: string; lastScanAt?: string | null };
  open: ChangesetSummary[];
  recent: ChangesetSummary[];
  damage: DamageFlag | null;
  currentTokens: Tokens;
  blocks?: ReadBlock[];
  docCounts?: Counts;
}

export interface ListChangesetsReq extends Page {
  issueKey: string;
  status?: ChangesetStatus;
}

export type ListChangesetsRes = Paged<ChangesetSummary>;

export interface GetChangesetReq {
  changesetId: string;
}

export type ChangesetPublic = Omit<Changeset, 'ops' | 'baseTokens' | 'inputHash' | 'requestId' | 'merge'> & {
  merge?: Omit<NonNullable<Changeset['merge']>, 'patches'>;
  opLabels: string[];
};

export interface GetChangesetRes {
  changeset: ChangesetPublic;
  view: ChangesetView;
}

export interface ProposeFromPanelReq {
  issueKey: string;
  rationale: string;
  changes: Change[];
  requestId?: string;
}

export type ProposeFromPanelRes = ProposeResult;

export interface MergeReq {
  changesetId: string;
  expectedCurrentTokens: Tokens;
  expectedResultTokens: Tokens;
  partial?: boolean;
}

export interface MergeRes {
  changeset: ChangesetSummary;
  mergedFields: FieldName[];
  partial: boolean;
  skipped: { index: number; reason: ErrorCode }[];
  verification: Verification;
}

export interface RejectReq {
  changesetId: string;
  comment: string;
}

export interface WithdrawReq {
  changesetId: string;
}

export interface StatusRes {
  changeset: ChangesetSummary;
}

export interface RevertReq {
  changesetId: string;
  expectedCurrentTokens: Tokens;
  expectedResultTokens: Tokens;
  resolutions?: Record<string, 'keep-current' | 'force-revert'>;
}

export interface RevertRes {
  changeset: ChangesetSummary;
  revertedFields: FieldName[];
  partial: boolean;
  skipped: number[];
  verification: Verification;
}

export type CreateSampleReq =
  | { projectKey: string }
  | { issueKey: string; scenario: 'basic' | 'rebase' | 'conflict' };

export interface CreateSampleRes {
  issueKey: string;
  changesetId?: string;
  note: string;
}

export interface ProtectReq {
  issueKey: string;
}

export interface ProtectRes {
  protected: boolean;
  versionId?: string;
}

export interface ListVersionsReq extends Page {
  issueKey: string;
}

export interface VersionSummary {
  versionId: string;
  at: string;
  actor: Actor | null;
  source: VersionRecord['source'];
  changedFields: FieldName[];
  changesetId?: string;
  damage?: VersionRecord['damage'];
  isCurrent: boolean;
  restorable: boolean;
}

export type ListVersionsRes = Paged<VersionSummary>;

export interface GetVersionDiffReq {
  issueKey: string;
  versionId: string;
  against?: 'previous' | 'current';
}

export interface GetVersionDiffRes {
  diff: FieldDiff[];
  preserve: PreserveReport;
  currentTokens: Tokens;
  restorable: boolean;
}

export interface RestoreReq {
  issueKey: string;
  versionId: string;
  expectedCurrentTokens: Tokens;
  fields?: FieldName[];
}

export interface RestoreRes {
  changeset: ChangesetSummary;
  restoredFields: FieldName[];
  verification: Verification;
}

export interface DismissDamageReq {
  issueKey: string;
}

export interface DismissDamageRes {
  dismissed: boolean;
}

export interface GetSettingsReq {
  projectKey: string;
}

export interface GetSettingsRes {
  settings: SettingsView;
  isAdmin: boolean;
  scan: ProjectConfig['scan'];
  protectedCount: number;
}

export interface SaveSettingsReq {
  projectKey: string;
  settings: SettingsView;
}

export interface SaveSettingsRes {
  settings: SettingsView;
}

export interface ExportHistoryReq {
  projectKey: string;
}

export interface ExportHistoryRes {
  json: string;
  bytes: number;
  changesets: number;
  versions: number;
}

export interface PurgeDataReq {
  projectKey: string;
  scope: 'expired' | 'all';
  confirm?: string;
}

export interface PurgeDataRes {
  deleted: { changesets: number; versions: number; snapshots: number; other: number };
  done: boolean;
}

export type ScanNowReq = { issueKey: string } | { projectKey: string; mode: 'scan' | 'backfill' };

export interface ScanNowRes {
  scanned: number;
  versionsRecorded: number;
  damageFlagged: number;
  more: boolean;
  at: string;
}

export interface GetDiagnosticsReq {
  projectKey: string;
}

export interface DiagnosticsRes {
  app: { version: string; contract: string; schema: number };
  features: Features;
  checks: { name: 'kvs' | 'jira-read' | 'permissions'; ok: boolean; ms: number; detail?: string }[];
  counters: Record<string, number>;
  lastEventAt?: string;
  lastScanAt?: string;
  protectedCount: number;
  openChangesets: number;
}
