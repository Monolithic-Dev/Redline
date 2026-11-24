/**
 * Redline Engine & Persistence Types
 * Pure TypeScript (no Forge imports, no clock, no math randomness)
 * Frozen by docs/data-model.md sections 1 and 2
 */

export type FieldName = 'description' | 'summary' | 'labels' | 'priority';
export type RiskTier = 'low' | 'medium' | 'high';
export type RiskReasonCode =
  | 'LOST_MEDIA'
  | 'LOST_MENTIONS'
  | 'LOST_LINKS'
  | 'LOST_TABLES'
  | 'LOST_UNKNOWN'
  | 'REMOVED_30PCT'
  | 'DELETE_BLOCK'
  | 'SUMMARY_CHANGED'
  | 'MANY_BLOCKS'
  | 'INSERTED_BLOCK'
  | 'REMOVED_10PCT';

export interface AdfMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface AdfNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
  marks?: AdfMark[];
  text?: string;
}

export interface AdfDoc {
  type: 'doc';
  version: 1;
  content: AdfNode[];
}

/** The only shapes an agent or the panel may send. No op accepts a whole document. */
export type Change =
  | { field: 'description'; op: 'replace_text'; find: string; replace: string; blockRef?: string }
  | {
      field: 'description';
      op: 'insert_block_after';
      markdown: string;
      afterText?: string;
      afterBlockRef?: string;
      position?: 'start' | 'end';
    }
  | { field: 'description'; op: 'delete_block'; blockText?: string; blockRef?: string }
  | { field: 'summary'; op: 'set'; value: string }
  | { field: 'summary'; op: 'replace_text'; find: string; replace: string }
  | { field: 'priority'; op: 'set'; value: string }
  | { field: 'labels'; op: 'add' | 'remove'; value: string };

/** The four fields Redline reads and writes. */
export interface FieldSet {
  description: AdfDoc;
  summary: string;
  labels: string[];
  priority: string | null;
}

export type Tokens = Partial<Record<FieldName, string>>;

export interface Counts {
  media: number;
  mentions: number;
  links: number;
  tables: number;
  unknown: number;
  statuses: number;
  dates: number;
  emojis: number;
}

export interface PreserveReport {
  before: Counts;
  after: Counts;
  lost: Partial<Counts>;
  removedPct: number;
  attachments?: number;
}

export interface Segment {
  t: 'eq' | 'del' | 'ins';
  s: string;
}

export interface DiffLine {
  op: 'eq' | 'del' | 'ins' | 'mod';
  before?: string;
  after?: string;
  segments?: Segment[];
  note?: string;
}

export type DiffBlock =
  | { kind: 'unchanged'; count: number; preview?: string }
  | { kind: 'changed' | 'inserted' | 'deleted'; blockType: string; blockRef?: string; lines: DiffLine[] };

export interface FieldDiff {
  field: FieldName;
  blocks?: DiffBlock[];
  before?: string;
  after?: string;
  segments?: Segment[];
  added?: string[];
  removed?: string[];
}

export interface BlockPatch {
  kind: 'replace' | 'insert' | 'delete';
  index: number;
  beforeFp?: string;
  afterFp?: string;
  beforeJson?: string;
  afterJson?: string;
  prevFp: string | null;
  nextFp: string | null;
}

export interface Patches {
  description?: BlockPatch[];
  summary?: { before: string; after: string };
  labels?: { added: string[]; removed: string[] };
  priority?: { before: string | null; after: string | null };
}

export interface OpState {
  index: number;
  state: 'ready' | 'already-applied' | 'conflict';
  reason?: string;
  detail?: string;
}

export type ChangesetStatus =
  | 'proposed'
  | 'merged'
  | 'rejected'
  | 'withdrawn'
  | 'superseded'
  | 'reverted'
  | 'failed';

export type Via = 'panel' | 'rovo' | 'mcp' | 'safety-net';

export type ErrorCode =
  | 'ANCHOR_NOT_FOUND'
  | 'ANCHOR_AMBIGUOUS'
  | 'SPANS_INLINE_NODE'
  | 'UNSUPPORTED_MARKDOWN'
  | 'UNSUPPORTED_FIELD'
  | 'FIELD_TOO_LARGE'
  | 'BLOCK_CHANGED'
  | 'STALE_VIEW'
  | 'CONFLICT'
  | 'PRESERVE_VIOLATION'
  | 'NOT_PROPOSED'
  | 'PERMISSION_DENIED'
  | 'ISSUE_NOT_FOUND'
  | 'REQUEST_ID_REUSED'
  | 'INVALID_INPUT'
  | 'JIRA_WRITE_FAILED'
  | 'INTERLEAVED'
  | 'ALREADY_APPLIED'
  | 'SELF_MERGE_BLOCKED'
  | 'RATE_LIMITED';

export interface Actor {
  accountId: string;
  displayName?: string;
  kind?: 'person' | 'app' | 'unknown';
}

export interface Verification {
  ok: boolean;
  normalizedByJira: boolean;
  interleaved: boolean;
  checkedAt: string;
}

export interface ChangesetEvent {
  at: string;
  by?: Actor;
  note?: string;
  type:
    | 'proposed'
    | 'rebased'
    | 'merged'
    | 'rejected'
    | 'withdrawn'
    | 'superseded'
    | 'reverted'
    | 'failed'
    | 'flagged'
    | 'recovered';
}

export interface Changeset {
  schema: 1;
  id: string;
  issueId: string;
  issueKey: string;
  projectKey: string;
  status: ChangesetStatus;
  via: Via;
  agentName: string | null;
  proposedBy: Actor;
  rationale: string;
  requestId: string | null;
  inputHash: string;
  createdAt: string;
  updatedAt: string;
  ops: Change[];
  baseTokens: Tokens;
  risk: { tier: RiskTier; reasons: RiskReasonCode[] };
  preserve: PreserveReport;
  restore?: { versionId: string; fields: FieldName[] };
  review?: { by: Actor; at: string; comment: string };
  merge?: {
    by: Actor;
    at: string;
    auto: boolean;
    partial: boolean;
    appliedOps: number[];
    skippedOps: { index: number; reason: ErrorCode }[];
    resultTokens: Tokens;
    risk: { tier: RiskTier; reasons: RiskReasonCode[] };
    preserve: PreserveReport;
    verification: Verification;
    patches: Patches;
    recovered?: boolean;
  };
  revert?: {
    by: Actor;
    at: string;
    partial: boolean;
    skipped: number[];
    resultTokens: Tokens;
    verification: Verification;
  };
  supersededBy?: string;
  failure?: { at: string; code: ErrorCode; message: string };
  flags: { interleaved?: boolean };
  events: ChangesetEvent[];
}

export interface VersionRecord {
  schema: 1;
  versionId: string;
  issueId: string;
  issueKey: string;
  at: string;
  jiraUpdated: string;
  tokens: Tokens;
  actor: Actor | null;
  source: 'baseline' | 'event' | 'scan' | 'redline-merge' | 'redline-revert' | 'restore';
  changedFields: FieldName[];
  changesetId?: string;
  damage?: { fields: FieldName[]; lost: Partial<Counts>; removedPct: number };
}

export interface SnapshotRecord {
  token: string;
  field: FieldName;
  valueJson: string;
  bytes: number;
  createdAt: string;
  lastRefAt: string;
}

export interface DamageFlag {
  issueId: string;
  issueKey: string;
  versionId: string;
  previousVersionId: string;
  fields: FieldName[];
  lost: Partial<Counts>;
  removedPct: number;
  actor: Actor | null;
  createdAt: string;
  dismissedAt?: string;
  dismissedBy?: Actor;
}

export interface ProtRecord {
  issueId: string;
  issueKey: string;
  projectKey: string;
  source: 'button' | 'backfill';
  by: Actor | null;
  protectedAt: string;
  lastScanAt: string | null;
}

export interface ProjectConfig {
  schema: 1;
  projectKey: string;
  reviewMode: 'review_all' | 'auto_merge_low';
  allowSelfMerge: boolean;
  safetyNetEnabled: boolean;
  damageRemovedPct: number;
  retentionDays: number;
  updatedAt: string;
  updatedBy?: Actor;
  scan: { lastScanAt?: string; backfilled?: number; backfillDone?: boolean };
}

export interface ReqRecord {
  state: 'claimed' | 'done';
  changesetId?: string;
  inputHash: string;
  result?: unknown;
  at: string;
}

export interface LastWrite {
  kind: 'merge' | 'revert' | 'restore';
  changesetId: string;
  expectedTokens: Tokens;
  status: 'pending' | 'done';
  startedAt: string;
  finishedAt?: string;
}

export interface LockRecord {
  holder: string;
  at: string;
}

export interface MetricsRecord {
  day: string;
  counters: Record<string, number>;
}
