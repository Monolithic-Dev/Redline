# Redline · Data Model and the Frozen Contract

**File:** `data-model.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sat 21 Nov 2026 · **For:** a coding agent (and Rk)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** This is the authority on names. Section 1 lists every frozen name (statuses, ops, error codes, tools, resolvers, limits). Section 2 has the TypeScript types. Section 3 is the storage layout with real example records. Section 4 is the state machine. Sections 5–7 cover ids, derived fields, lifecycle and export. If another file disagrees with this one, this one wins and the other file has a bug.

---

## 1. The frozen contract

**Fields:** `description`, `summary`, `labels`, `priority`. **Vias:** `panel`, `rovo`, `mcp`, `safety-net`. **Risk tiers:** `low`, `medium`, `high`. **Computed flags (never stored):** `stale`, `conflict`. **Stored flag:** `interleaved`.

### 1.1 Statuses

| Status | Meaning | Moves on when |
|---|---|---|
| `proposed` | Saved for review with its base tokens. **Nothing has been written to Jira.** | A person merges or rejects it; its proposer withdraws it; a newer proposal from the same agent and person covers the same targets |
| `merged` | Applied to Jira as the reviewing person, read back and verified. May be partial (`merge.partial`) | A person reverts it |
| `rejected` | A reviewer declined it, with a comment the agent can read | Final. The agent may propose again |
| `withdrawn` | Its proposer cancelled it | Final |
| `superseded` | A newer proposal (same agent, same person, same targets) replaced it | Final |
| `reverted` | A person undid a merged change | Final |
| `failed` | A merge write was refused after validation (permission, Jira error) | Retry the merge, or reject or withdraw |

Valid transitions are in section 4.

### 1.2 Ops

| Op | Fields | Parameters | Rules |
|---|---|---|---|
| `replace_text` | `description`, `summary` | `find`, `replace`, optional `blockRef` (description only) | `find` must match exactly once, inside one text block (paragraph, heading, code block, list item or table cell). A match that touches an inline node fails with `SPANS_INLINE_NODE` |
| `insert_block_after` | `description` | `markdown` and one of `afterText`, `afterBlockRef`, `position` (`start` or `end`) | Markdown subset converted to ADF by Redline's own converter and inserted at top level after the block that contains the anchor |
| `delete_block` | `description` | one of `blockText`, `blockRef` | Deletes the whole top-level block. Always high risk |
| `set` | `summary`, `priority` | `value` | Replaces the value. Priority is given by name |
| `add` | `labels` | `value` (one label, no spaces) | Adds the label if absent. Order is irrelevant |
| `remove` | `labels` | `value` (one label) | Removes the label if present |

### 1.3 Error codes

| Code | When | Retry? | What the agent or panel is told |
|---|---|---|---|
| ANCHOR_NOT_FOUND | `find`, `afterText` or `blockText` matches nothing in the current field | No | Call `read_issue_for_edit` again and copy the text exactly. `details.nearest` lists the three closest lines |
| ANCHOR_AMBIGUOUS | The anchor text matches more than once | No | Lengthen the text until it is unique, or pass `blockRef`. `details.matches` lists each match with its `blockRef` |
| SPANS_INLINE_NODE | A match crosses or covers a mention, smart link, status, date, emoji, line break or inline media | No | Edit around it, or use `insert_block_after` plus `delete_block` |
| UNSUPPORTED_MARKDOWN | The Markdown uses a construct outside the supported subset (tables, images, HTML, footnotes, unsafe link protocols, nesting deeper than 5) | No | `details.construct` names it. Use headings, paragraphs, bullet or numbered lists, quotes, code, bold, italic, code spans or http(s)/mailto links |
| UNSUPPORTED_FIELD | The field is not one of `description`, `summary`, `labels`, `priority`, or the op is not valid for that field | No | See the ops table: `description` takes text and block ops, `summary` takes `set` or `replace_text`, `priority` takes `set`, `labels` take `add` or `remove` |
| FIELD_TOO_LARGE | A field, or the changeset record, exceeds 200,000 bytes serialized | No | Split the change into smaller proposals. Very large descriptions are not supported in v1 |
| BLOCK_CHANGED | `blockRef` no longer matches the block at that index | No | The issue changed since the agent read it. Re-read and propose again |
| STALE_VIEW | The tokens the reviewer saw differ from the current content or the computed result | Yes | Panel: reload the diff, then merge again. Nothing was written |
| CONFLICT | At least one op cannot be applied to the current content and `partial` is false | No | `details.ops` lists the conflicting ops with theirs-against-proposed. Merge the non-conflicting ops (`partial: true`) or ask the agent to propose again |
| PRESERVE_VIOLATION | Invariant guard: the result would change a block no op targeted, or lose content the changeset did not declare | No | Should never happen. Nothing was written. It is logged as an error and counts as a bug |
| NOT_PROPOSED | The changeset is not in a state that allows this action (for example merging a `merged` one) | No | `details.status` has the current status |
| PERMISSION_DENIED | The user lacks Edit permission on the issue, or project admin for settings | No | Ask a user with permission. Redline never escalates |
| ISSUE_NOT_FOUND | The issue does not exist or is not visible to this user (same answer for both) | No | Check the key. Redline does not reveal whether a hidden issue exists |
| REQUEST_ID_REUSED | The same `requestId` arrived with a different payload | No | Use a new `requestId` for a different request, or resend the identical payload to get the stored result |
| INVALID_INPUT | The input failed schema validation or a size limit | No | `details.issues` lists each problem with its path |
| JIRA_WRITE_FAILED | Jira refused the write after validation (400, 403, 404, 409 or 5xx) | Sometimes | `details.status` and `details.messages` carry Jira's answer. 5xx may be retried. 400 often means the field is not on the edit screen |
| INTERLEAVED | The issue changed between Redline's read and its pre-write check. Nothing was written | Yes | Retry. The panel reloads the diff first |
| ALREADY_APPLIED | Every op is already present in the current content | No | Nothing to write. Reject or withdraw the proposal |
| SELF_MERGE_BLOCKED | Project policy forbids merging your own proposal | No | Ask another reviewer, or an admin can allow self-merge in settings |
| RATE_LIMITED | A write lock or an identical in-flight request is held, Jira returned 429, or an issue cap was reached | Yes | `details.retryAfterSec` says when to retry. Caps: 25 open proposals and 100 changesets per issue |

### 1.4 Risk

| Tier | Triggers (reason codes) | Policy |
|---|---|---|
| **High** | `LOST_MEDIA`, `LOST_MENTIONS`, `LOST_LINKS`, `LOST_TABLES` or `LOST_UNKNOWN` (that category has fewer nodes after than before); `REMOVED_30PCT` (at least 30% of the field's text removed); `DELETE_BLOCK` (any `delete_block`) | Never auto-merged |
| **Medium** | `SUMMARY_CHANGED`; `MANY_BLOCKS` (3 or more top-level blocks replaced, inserted or deleted); `INSERTED_BLOCK` (any inserted block); `REMOVED_10PCT` (at least 10% of the text removed) | Needs a person |
| **Low** | Everything else: labels, priority, a typo or a sentence inside at most two blocks | May auto-merge when the project allows it |

Reason codes: `LOST_MEDIA`, `LOST_MENTIONS`, `LOST_LINKS`, `LOST_TABLES`, `LOST_UNKNOWN`, `REMOVED_30PCT`, `DELETE_BLOCK`, `SUMMARY_CHANGED`, `MANY_BLOCKS`, `INSERTED_BLOCK`, `REMOVED_10PCT`.

### 1.5 Tools (shared by the Rovo agent and the MCP module)

| Tool (action key = action name = MCP tool name) | Verb | Purpose | Inputs |
|---|---|---|---|
| `read_issue_for_edit` | `GET` | Returns the four editable fields. The description comes as numbered blocks with a `ref`, plain-text `lines` and a token, so an agent can anchor on real text. Reads only what the calling user can see | `issueKey` |
| `propose_changes` | `CREATE` | Saves a changeset for review. **Never writes to Jira.** Returns the changeset id, status, risk tier and a one-line summary | `issueKey`, `rationale`, `changesJson`, optional `agent`, `requestId`, `baseTokensJson` |
| `get_changeset` | `GET` | Returns status, the reviewer's comment, and any stale or conflict reason, so an agent can revise after a rejection | `changesetId` |
| `list_changesets` | `GET` | Lists the changesets of an issue, newest first | `issueKey`, optional `status`, `limit` |
| `withdraw_changeset` | `UPDATE` | Cancels a proposal the calling user made | `changesetId` |

### 1.6 Resolvers (22)

| Resolver | Purpose | Needs | Main errors |
|---|---|---|---|
| `getHomeState` | Home page: projects the user can create issues in, open proposals they can see, onboarding state | Browse | `INVALID_INPUT` |
| `getIssueState` | Everything the panel needs on load: issue, protection state, recent changesets, open damage flag, settings, permissions | Browse | `ISSUE_NOT_FOUND` |
| `listChangesets` | Paged history of an issue's changesets, newest first, optional status filter | Browse | `ISSUE_NOT_FOUND` |
| `getChangeset` | One changeset plus its live view: tokens, flags, op states, diff, preserve report, risk, available actions | Browse | `ISSUE_NOT_FOUND`, `INVALID_INPUT` |
| `proposeFromPanel` | Create a proposal from the panel (used by the sample flow; a free-form form is a stretch) | Edit | `INVALID_INPUT`, `ANCHOR_NOT_FOUND`, `ANCHOR_AMBIGUOUS`, `SPANS_INLINE_NODE`, `UNSUPPORTED_MARKDOWN`, `FIELD_TOO_LARGE` |
| `mergeChangeset` | Merge as the current user, with the tokens the reviewer saw; optional partial merge | Edit | `STALE_VIEW`, `CONFLICT`, `INTERLEAVED`, `JIRA_WRITE_FAILED`, `SELF_MERGE_BLOCKED`, `NOT_PROPOSED`, `ALREADY_APPLIED`, `RATE_LIMITED` |
| `rejectChangeset` | Reject with a required comment | Edit | `NOT_PROPOSED`, `INVALID_INPUT` |
| `withdrawChangeset` | The proposer cancels their own proposal | Proposer | `NOT_PROPOSED`, `PERMISSION_DENIED` |
| `revertChangeset` | Undo a merged change, with the tokens the reviewer saw and a resolution per conflicting block | Edit | `STALE_VIEW`, `CONFLICT`, `INTERLEAVED`, `JIRA_WRITE_FAILED`, `NOT_PROPOSED`, `RATE_LIMITED` |
| `createSample` | Create a sample issue and proposal, or run a sample scenario (`basic`, `rebase`, `conflict`) on an issue | Create issues / Edit | `INVALID_INPUT`, `PERMISSION_DENIED`, `JIRA_WRITE_FAILED` |
| `protectIssue` | Start watching an issue: store a baseline version | Edit | `ISSUE_NOT_FOUND`, `FIELD_TOO_LARGE` |
| `unprotectIssue` | Stop watching an issue; keeps history until retention | Edit | `ISSUE_NOT_FOUND` |
| `listVersions` | The version chain of a protected issue, newest first | Browse | `ISSUE_NOT_FOUND` |
| `getVersionDiff` | Diff between two versions, or a version and the current content | Browse | `ISSUE_NOT_FOUND`, `INVALID_INPUT` |
| `restoreVersion` | Restore the fields of a version as the current user; recorded as a revertible changeset | Edit | `STALE_VIEW`, `INTERLEAVED`, `JIRA_WRITE_FAILED`, `RATE_LIMITED`, `INVALID_INPUT` |
| `dismissDamage` | Dismiss the open damage flag | Edit | `ISSUE_NOT_FOUND` |
| `getSettings` | Read a project's settings (defaults if none saved) | Browse | `INVALID_INPUT` |
| `saveSettings` | Save a project's settings | Project admin | `PERMISSION_DENIED`, `INVALID_INPUT` |
| `exportHistory` | Export a project's changesets and versions as JSON (size-capped) | Project admin | `PERMISSION_DENIED`, `FIELD_TOO_LARGE` |
| `purgeData` | Delete a project's Redline data (`expired` or `all`), with a typed confirmation | Project admin | `PERMISSION_DENIED`, `INVALID_INPUT` |
| `scanNow` | Re-read one protected issue, or run a project scan or backfill page | Edit / Project admin | `PERMISSION_DENIED`, `ISSUE_NOT_FOUND`, `RATE_LIMITED` |
| `getDiagnostics` | App version, contract version, counters, last event and scan times, self-checks | Project admin | `PERMISSION_DENIED` |

### 1.7 Limits and constants

| Constant | Value | Meaning |
|---|---|---|
| `MAX_OPS` | 50 | Ops per changeset |
| `MAX_FIND_CHARS` | 2,000 | Length of `find`, `afterText` or `blockText` |
| `MAX_REPLACE_CHARS` | 20,000 | Length of `replace` |
| `MAX_MARKDOWN_CHARS` | 20,000 | Length of `markdown` |
| `MAX_RATIONALE_CHARS` | 500 | Length of `rationale` |
| `MAX_COMMENT_CHARS` | 500 | Length of a reject comment |
| `MAX_AGENT_NAME_CHARS` | 60 | Length of the self-declared `agent` label |
| `MAX_REQUEST_ID_CHARS` | 80 | Length of `requestId` (pattern `^[A-Za-z0-9._:-]{1,80}$`) |
| `MAX_CHANGES_JSON_BYTES` | 100,000 | Size of `changesJson` |
| `FIELD_MAX_BYTES` | 200,000 | A field's serialized size; also the cap on a changeset record |
| `MAX_OPEN_PER_ISSUE` | 25 | Open (`proposed`) changesets per issue |
| `MAX_CHANGESETS_PER_ISSUE` | 100 | Changesets kept per issue before `RATE_LIMITED` |
| `MAX_VERSIONS_PER_ISSUE` | 100 | Versions kept per protected issue; recording one more deletes the oldest |
| `READ_TEXT_BUDGET_CHARS` | 40,000 | Text returned by `read_issue_for_edit` before `truncated: true` |
| `SCAN_BATCH` | 40 | Issues processed per scan run |
| `BACKFILL_CAP` | 200 | Issues snapshotted per project by a backfill |
| `LOCK_TTL_SECONDS` | 90 | Per-issue write lock |
| `RECONCILE_AFTER_SECONDS` | 120 | Age after which a pending `lastwrite` is reconciled |
| `RETENTION_DAYS_DEFAULT` | 90 | Default retention for changesets, versions and snapshots |
| `HIGH_REMOVED_PCT` | 30 | Share of text removed that makes a change high risk |
| `MEDIUM_REMOVED_PCT` | 10 | Share of text removed that makes a change medium risk |
| `MEDIUM_BLOCKS_TOUCHED` | 3 | Top-level blocks touched that make a change medium risk |
| `DAMAGE_REMOVED_PCT_DEFAULT` | 30 | Default safety-net threshold for removed text (per project setting `damageRemovedPct`) |
| `KVS_PAGE` | 20 | Keys per KVS query page (the docs disagree on the maximum, so stay at 20) |

Platform limits these respect [S]: KVS value 240 KiB, key 500 characters, object depth 31, 4,000 reads and writes per minute per installation in 10 KB units, transactions of at most 25 operations and 4 MB.

---

## 2. TypeScript types

These are the exact types for `src/core/types.ts` and `src/core/api.ts`. Copy them; do not reinvent field names.

### 2.1 Engine types

```ts
// core/adf/types.ts and core/types.ts  (pure TypeScript, no Forge imports)
export type FieldName = 'description' | 'summary' | 'labels' | 'priority';
export type RiskTier = 'low' | 'medium' | 'high';
export type RiskReasonCode =
  | 'LOST_MEDIA' | 'LOST_MENTIONS' | 'LOST_LINKS' | 'LOST_TABLES' | 'LOST_UNKNOWN' | 'REMOVED_30PCT' | 'DELETE_BLOCK'
  | 'SUMMARY_CHANGED' | 'MANY_BLOCKS' | 'INSERTED_BLOCK' | 'REMOVED_10PCT';

export interface AdfMark { type: string; attrs?: Record<string, unknown> }
export interface AdfNode {
  type: string; attrs?: Record<string, unknown>; content?: AdfNode[]; marks?: AdfMark[]; text?: string;
}
export interface AdfDoc { type: 'doc'; version: 1; content: AdfNode[] }

/** The only shapes an agent or the panel may send. No op accepts a whole document. */
export type Change =
  | { field: 'description'; op: 'replace_text'; find: string; replace: string; blockRef?: string }
  | { field: 'description'; op: 'insert_block_after'; markdown: string;
      afterText?: string; afterBlockRef?: string; position?: 'start' | 'end' }
  | { field: 'description'; op: 'delete_block'; blockText?: string; blockRef?: string }
  | { field: 'summary'; op: 'set'; value: string }
  | { field: 'summary'; op: 'replace_text'; find: string; replace: string }
  | { field: 'priority'; op: 'set'; value: string }
  | { field: 'labels'; op: 'add' | 'remove'; value: string };

/** The four fields Redline reads and writes. */
export interface FieldSet {
  description: AdfDoc;            // null in Jira is treated as an empty doc
  summary: string;
  labels: string[];               // sorted, unique
  priority: string | null;        // priority name
}
export type Tokens = Partial<Record<FieldName, string>>;   // sha256hex(canonicalJson(...)).slice(0, 32)

export interface Counts { media: number; mentions: number; links: number; tables: number; unknown: number;
                          statuses: number; dates: number; emojis: number }
export interface PreserveReport {
  before: Counts; after: Counts;
  lost: Partial<Counts>;          // only categories where after < before, as positive numbers
  removedPct: number;             // 0..100, one decimal
  attachments?: number;           // informational: attachments on the issue (Redline never touches them)
}

export interface Segment { t: 'eq' | 'del' | 'ins'; s: string }
export interface DiffLine { op: 'eq' | 'del' | 'ins' | 'mod'; before?: string; after?: string;
                            segments?: Segment[]; note?: string }
export type DiffBlock =
  | { kind: 'unchanged'; count: number; preview?: string }
  | { kind: 'changed' | 'inserted' | 'deleted'; blockType: string; blockRef?: string; lines: DiffLine[] };
export interface FieldDiff {
  field: FieldName;
  blocks?: DiffBlock[];                         // description
  before?: string; after?: string; segments?: Segment[];   // summary, priority
  added?: string[]; removed?: string[];         // labels
}

/** Block patches drive both the diff and the revert. ADF is stored as JSON strings (see data-model.md). */
export interface BlockPatch {
  kind: 'replace' | 'insert' | 'delete';
  index: number;                                // index in the BEFORE document (insert: where it went in AFTER)
  beforeFp?: string; afterFp?: string;          // 8-hex fingerprints
  beforeJson?: string; afterJson?: string;      // the block nodes, JSON-serialized
  prevFp: string | null; nextFp: string | null; // fingerprints of the neighbours in the AFTER document
}
export interface Patches {
  description?: BlockPatch[];
  summary?: { before: string; after: string };
  labels?: { added: string[]; removed: string[] };
  priority?: { before: string | null; after: string | null };
}

export interface OpState { index: number; state: 'ready' | 'already-applied' | 'conflict';
                           reason?: string; detail?: string }   // reason is an ErrorCode
```

### 2.2 Persistence types

```ts
// core/types.ts (persistence types). ADF is always stored as a JSON string, never as a nested object.
export type ChangesetStatus = 'proposed' | 'merged' | 'rejected' | 'withdrawn' | 'superseded' | 'reverted' | 'failed';
export type Via = 'panel' | 'rovo' | 'mcp' | 'safety-net';
export type ErrorCode =
  | 'ANCHOR_NOT_FOUND' | 'ANCHOR_AMBIGUOUS' | 'SPANS_INLINE_NODE' | 'UNSUPPORTED_MARKDOWN' | 'UNSUPPORTED_FIELD'
  | 'FIELD_TOO_LARGE' | 'BLOCK_CHANGED' | 'STALE_VIEW' | 'CONFLICT' | 'PRESERVE_VIOLATION' | 'NOT_PROPOSED'
  | 'PERMISSION_DENIED' | 'ISSUE_NOT_FOUND' | 'REQUEST_ID_REUSED' | 'INVALID_INPUT' | 'JIRA_WRITE_FAILED'
  | 'INTERLEAVED' | 'ALREADY_APPLIED' | 'SELF_MERGE_BLOCKED' | 'RATE_LIMITED';

export interface Actor { accountId: string; displayName?: string; kind?: 'person' | 'app' | 'unknown' }
export interface Verification { ok: boolean; normalizedByJira: boolean; interleaved: boolean; checkedAt: string }
export interface ChangesetEvent {
  at: string; by?: Actor; note?: string;
  type: 'proposed' | 'rebased' | 'merged' | 'rejected' | 'withdrawn' | 'superseded' | 'reverted' | 'failed' | 'flagged' | 'recovered';
}

export interface Changeset {
  schema: 1;
  id: string;                              // 'cs_{issueId}_{26-char ULID}': self-locating, so a tool needs only the id
  issueId: string; issueKey: string; projectKey: string;
  status: ChangesetStatus;
  via: Via;                                // which front door created it. Set by the adapter, never self-declared
  agentName: string | null;                // self-declared label, display only
  proposedBy: Actor;                       // the authenticated invoking user
  rationale: string;
  requestId: string | null;
  inputHash: string;                       // sha256 of the canonical input, for REQUEST_ID_REUSED
  createdAt: string; updatedAt: string;    // ISO 8601
  ops: Change[];                           // as validated. Empty for restore records
  baseTokens: Tokens;                      // tokens of the touched fields when the proposal was made
  risk: { tier: RiskTier; reasons: RiskReasonCode[] };       // at proposal time
  preserve: PreserveReport;                                  // at proposal time
  restore?: { versionId: string; fields: FieldName[] };      // via 'safety-net' only
  review?: { by: Actor; at: string; comment: string };       // rejected
  merge?: {
    by: Actor; at: string; auto: boolean; partial: boolean;
    appliedOps: number[]; skippedOps: { index: number; reason: ErrorCode }[];
    resultTokens: Tokens; risk: { tier: RiskTier; reasons: RiskReasonCode[] }; preserve: PreserveReport;
    verification: Verification; patches: Patches; recovered?: boolean;
  };
  revert?: {
    by: Actor; at: string; partial: boolean; skipped: number[];
    resultTokens: Tokens; verification: Verification;
  };
  supersededBy?: string;
  failure?: { at: string; code: ErrorCode; message: string };
  flags: { interleaved?: boolean };        // stale and conflict are computed in the view, never stored
  events: ChangesetEvent[];                // append-only timeline
}

export interface VersionRecord {
  schema: 1;
  versionId: string;                       // ULID, so keys sort by time
  issueId: string; issueKey: string;
  at: string;                              // when Redline recorded it
  jiraUpdated: string;                     // Jira's fields.updated at read time
  tokens: Tokens;                          // all four fields
  actor: Actor | null;                     // from the event's atlassianId; null for scans and baselines
  source: 'baseline' | 'event' | 'scan' | 'redline-merge' | 'redline-revert' | 'restore';
  changedFields: FieldName[];
  changesetId?: string;
  damage?: { fields: FieldName[]; lost: Partial<Counts>; removedPct: number };
}
export interface SnapshotRecord {
  token: string; field: FieldName; valueJson: string; bytes: number; createdAt: string; lastRefAt: string;
}
export interface DamageFlag {
  issueId: string; issueKey: string; versionId: string; previousVersionId: string;
  fields: FieldName[]; lost: Partial<Counts>; removedPct: number; actor: Actor | null;
  createdAt: string; dismissedAt?: string; dismissedBy?: Actor;
}
export interface ProtRecord {
  issueId: string; issueKey: string; projectKey: string; source: 'button' | 'backfill';
  by: Actor | null; protectedAt: string; lastScanAt: string | null;
}
export interface ProjectConfig {
  schema: 1; projectKey: string;
  reviewMode: 'review_all' | 'auto_merge_low';
  allowSelfMerge: boolean;                 // default true, so a solo judge can merge
  safetyNetEnabled: boolean;               // default false
  damageRemovedPct: number;                // default 30
  retentionDays: number;                   // default 90
  updatedAt: string; updatedBy?: Actor;
  scan: { lastScanAt?: string; backfilled?: number; backfillDone?: boolean };
}
export interface ReqRecord {
  state: 'claimed' | 'done'; changesetId?: string; inputHash: string; result?: ProposeResult; at: string;
}
export interface LastWrite {
  kind: 'merge' | 'revert' | 'restore'; changesetId: string; expectedTokens: Tokens;
  status: 'pending' | 'done'; startedAt: string; finishedAt?: string;
}
export interface LockRecord { holder: string; at: string }
export interface MetricsRecord { day: string; counters: Record<string, number> }
```

### 2.3 API types

```ts
// core/api.ts (shapes returned to the panel and the tools)
export interface ApiError {
  code: ErrorCode; message: string; hint?: string; retryable: boolean | 'sometimes'; details?: Record<string, unknown>;
}
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export interface NaiveLossReport {
  media: number; mentions: number; links: number; tables: number; panels: number;
  codeBlocks: number; statuses: number; dates: number; emojis: number; unknown: number;
  totalLost: number;
}

export interface ChangesetSummary {
  id: string; issueKey: string; status: ChangesetStatus; via: Via; agentName: string | null;
  proposedBy: Actor; riskTier: RiskTier; rationale: string; opCount: number; summaryLine: string;
  createdAt: string; updatedAt: string; partial?: boolean; interleaved?: boolean;
  rejectComment?: string;
}

export interface ChangesetView {
  issue: { id: string; key: string; summary: string };
  currentTokens: Tokens;                   // tokens of the touched fields right now
  resultTokens: Tokens;                    // tokens the fields would have after merging all ready ops
  flags: { stale: boolean; conflict: boolean; interleaved: boolean };
  opStates: OpState[];
  diff: FieldDiff[];                       // live for proposed/failed; from stored patches for merged/reverted
  preserve: PreserveReport;                // current -> result
  naiveLoss?: NaiveLossReport;             // non-target nodes our own naive text round-trip would drop
  risk: { tier: RiskTier; reasons: RiskReasonCode[] };
  actions: { canMerge: boolean; canPartialMerge: boolean; canReject: boolean; canWithdraw: boolean;
             canRevert: boolean; blockers: string[] };
  revertPreview?: { diff: FieldDiff[]; patchStates: { index: number; state: 'clean' | 'approximate' | 'already-reverted' | 'conflict' }[];
                    resultTokens: Tokens };   // merged changesets only
}

// Note: HomeState may also carry optional `recent?: ChangesetSummary[]` (last <=100 visible project proposals) and `protectedCount?: number` for scorecard and guided tour UI views.
// Note: IssueState may also carry optional `blocks?: ReadViewBlock[]` and `docCounts?: Counts` (additive AST context from readViewOf / countNodes for the live block inspector and context-aware proposal composer).
// Note: ChangesetView may also carry optional `peerOverlaps?: PeerOverlapSummary[]` listing other open proposals on the same issue that modify overlapping fields (`id`, `agentName`, `via`, `rationale`, `fields`, `riskTier`, optional `thisFirstOk`, `peerFirstOk`, `recommendedOrder`).

export interface ProposeToolInput {        // flat on the wire: the platform allows string, integer, number, boolean only
  issueKey: string; rationale: string; changesJson: string;   // changesJson = JSON array of Change
  agent?: string; requestId?: string; baseTokensJson?: string;
}
export interface ProposeResult {
  changesetId: string; status: ChangesetStatus; riskTier: RiskTier; riskReasons: RiskReasonCode[];
  summary: string; idempotent: boolean; autoMerged: boolean; nextStep: string;
}
export interface ReadIssueOutput {
  issueKey: string; issueId: string;
  fields: {
    summary: { value: string; token: string };
    labels: { value: string[]; token: string };
    priority: { value: string | null; token: string };
    description: { token: string; truncated: boolean;
      blocks: { ref: string; type: string; level?: number; lines: string[]; rows?: string[][] }[] };
  };
  openChangesets: { id: string; status: ChangesetStatus; agentName: string | null; summaryLine: string }[];
  guidance: string;
}
```

The request and response types of the 22 resolvers (`GetChangesetRes`, `MergeReq`, and so on) continue this file (`src/core/api.ts`). They are printed in `api-spec.md`, section 2.2, next to the behaviour they describe.

**Conventions.**
- Times are ISO 8601 strings in UTC with milliseconds (`2026-12-03T09:14:22.114Z`), produced from the injected `Clock`.
- Tokens are 32 lowercase hex characters. Fingerprints are 8.
- Optional fields are omitted, not `null`, unless the type says `| null`.
- `schema: 1` is on every stored record. If a shape changes after release, bump `schema`, keep a reader for the old one, and never rewrite records in bulk.
- **ADF never appears as a nested object inside a KVS value.** It is a JSON string (`valueJson`, `beforeJson`, `afterJson`), which also keeps the 31-level object depth limit out of the picture [S].

---

## 3. Storage layout

All state lives in Forge KVS (`@forge/kvs`) behind the `Store` port.

| Key | Value | TTL | Purpose |
|---|---|---|---|
| `cs:{issueId}:{changesetId}` | The changeset record (`Changeset`) | none | The single entity: preview, proposal, merge and revert are one record |
| `q:{projectKey}:{status}:{changesetId}` | `{changesetId, issueId, issueKey, createdAt}` | none | Queue index. Exists only while status is `proposed` or `failed` |
| `snap:{token}` | `{token, field, valueJson, bytes, createdAt, lastRefAt}` | none (purged after retention) | Content-addressed snapshot of one field value, stored once. Safety net only |
| `ver:{issueId}:{versionId}` | `VersionRecord` | none (purged after retention) | The version chain of a protected issue |
| `vlast:{issueId}` | `{versionId, tokens, at}` | none | Pointer to the latest version |
| `prot:{issueId}` | `{issueId, issueKey, projectKey, source, by, protectedAt, lastScanAt}` | none | Marks an issue as protected by the safety net |
| `cfg:{projectKey}` | `ProjectConfig` | none | Policy, safety-net switch, thresholds, scan state |
| `req:{requestId}` | `{state, changesetId?, inputHash, result?, at}` | 24 hours | Idempotency claim, written with `FAIL_IF_EXISTS` |
| `metrics:{yyyymmdd}` | `{day, counters}` | 35 days | Best-effort daily counters for diagnostics |
| `lastwrite:{issueId}` | `{kind, changesetId, expectedTokens, status, startedAt, finishedAt?}` | 1 hour | Write-ahead intent and self-write marker |
| `dmg:{issueId}` | `DamageFlag` | none | The open damage flag of a protected issue |
| `lock:{issueId}` | `{holder, at}` | 90 seconds | Per-issue write mutex, acquired with `FAIL_IF_EXISTS` |

**Key rules.** Keys are built only by `src/core/keys.ts`. Allowed characters are letters, digits, `:` `.` `_` `-` `#` [S]. `requestId` must match `^[A-Za-z0-9._:-]{1,80}$` so it is a valid key part. A key is at most 500 characters.

**Access patterns.**

| Need | How |
|---|---|
| One changeset from its id | The id carries the issue id (`cs_{issueId}_{ulid}`): `get(cs:{issueId}:{id})` |
| All changesets of an issue, newest first | `list('cs:{issueId}:')`, up to `MAX_CHANGESETS_PER_ISSUE` keys in pages of `KVS_PAGE` (20), then sort by `createdAt` descending and slice. Do not persist KVS cursors; the API's `cursor` is an offset into the sorted list |
| Open proposals of a project | `list('q:{projectKey}:proposed:')` |
| Is this issue protected? | `get(prot:{issueId})` |
| Latest version of an issue | `get(vlast:{issueId})`; older ones `list('ver:{issueId}:')` (ULIDs sort by time) |
| Is a write in progress? | `get(lock:{issueId})` and `get(lastwrite:{issueId})` |

**Sizes.** A serialized field is at most `FIELD_MAX_BYTES` (200,000). A changeset record is also kept under 200,000 bytes; if a proposal's patches would exceed it, propose fails with `FIELD_TOO_LARGE` and says to split the change. Typical changesets are a few KB.

**Writes that must be atomic** use `store.transact` (at most 25 operations, 4 MB, each key once) [S]: changeset plus queue entry on propose, merge, reject, withdraw, supersede; version plus `vlast` plus snapshots on the safety-net path. If `transact` is unavailable at runtime, write the changeset first and the queue entry second; the queue is derived data and `getDiagnostics` offers a reindex.

### 3.1 Example records

A `proposed` changeset (key `cs:10012:cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD`):

```json
{
  "schema": 1,
  "id": "cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD",
  "issueId": "10012", "issueKey": "SW-12", "projectKey": "SW",
  "status": "proposed", "via": "rovo", "agentName": "Redline Assistant",
  "proposedBy": { "accountId": "5b10a2844c20165700ede21g", "displayName": "Rk", "kind": "person" },
  "rationale": "Tighten repro steps; add acceptance criteria",
  "requestId": "rovo:6f1c2a9e", "inputHash": "c9a1e03b5d7f48126a0be4d93c5f7721",
  "createdAt": "2026-12-03T09:14:22.114Z", "updatedAt": "2026-12-03T09:14:22.114Z",
  "ops": [
    { "field": "description", "op": "replace_text", "find": "Click on the clck button, checkout hangs",
      "replace": "Click the Pay button. Checkout hangs after 5 s" },
    { "field": "description", "op": "insert_block_after", "position": "end",
      "markdown": "## Acceptance criteria\n- Pay completes in under 5 s\n- No console errors on Safari 17\n- Works on Chrome 120" },
    { "field": "labels", "op": "add", "value": "needs-qa" }
  ],
  "baseTokens": { "description": "3f6c1a0e9b7d4c2a8e5f10b3d7a96c24", "labels": "a41d0c77e29b5f3680d1c4b7e92a5f08" },
  "risk": { "tier": "medium", "reasons": ["MANY_BLOCKS", "INSERTED_BLOCK"] },
  "preserve": {
    "before": { "media": 0, "mentions": 1, "links": 0, "tables": 1, "unknown": 0, "statuses": 0, "dates": 0, "emojis": 0 },
    "after":  { "media": 0, "mentions": 1, "links": 0, "tables": 1, "unknown": 0, "statuses": 0, "dates": 0, "emojis": 0 },
    "lost": {}, "removedPct": 4.5
  },
  "flags": {},
  "events": [ { "at": "2026-12-03T09:14:22.114Z", "type": "proposed",
                "by": { "accountId": "5b10a2844c20165700ede21g", "kind": "person" } } ]
}
```

The same changeset after a merge adds `merge` and changes `status` (patches abbreviated; `beforeJson` and `afterJson` are JSON strings):

```json
{
  "status": "merged", "updatedAt": "2026-12-03T09:20:05.871Z",
  "merge": {
    "by": { "accountId": "5b10a2844c20165700ede21g", "displayName": "Rk", "kind": "person" },
    "at": "2026-12-03T09:20:05.871Z", "auto": false, "partial": false,
    "appliedOps": [0, 1, 2], "skippedOps": [],
    "resultTokens": { "description": "b07e5c4d12a98f3e6d0a1b5c7e49f283", "labels": "5e2f9a1c7b0d4e68a3c1f5d9b7e20a46" },
    "risk": { "tier": "medium", "reasons": ["MANY_BLOCKS", "INSERTED_BLOCK"] },
    "preserve": { "before": { "media": 0, "mentions": 1, "links": 0, "tables": 1, "unknown": 0, "statuses": 0, "dates": 0, "emojis": 0 },
                  "after":  { "media": 0, "mentions": 1, "links": 0, "tables": 1, "unknown": 0, "statuses": 0, "dates": 0, "emojis": 0 },
                  "lost": {}, "removedPct": 4.5 },
    "verification": { "ok": true, "normalizedByJira": false, "interleaved": false, "checkedAt": "2026-12-03T09:20:07.002Z" },
    "patches": {
      "description": [
        { "kind": "replace", "index": 4, "beforeFp": "1a2b3c4d", "afterFp": "9e8d7c6b",
          "beforeJson": "{\"type\":\"orderedList\",…}", "afterJson": "{\"type\":\"orderedList\",…}",
          "prevFp": "55aa66bb", "nextFp": "0f1e2d3c" },
        { "kind": "insert", "index": 8, "afterFp": "c0ffee11", "afterJson": "{\"type\":\"heading\",…}",
          "prevFp": "deadbeef", "nextFp": "5a5a5a5a" },
        { "kind": "insert", "index": 9, "afterFp": "5a5a5a5a", "afterJson": "{\"type\":\"bulletList\",…}",
          "prevFp": "c0ffee11", "nextFp": null }
      ],
      "labels": { "added": ["needs-qa"], "removed": [] }
    }
  },
  "flags": {},
  "events": [ "… proposed …", { "at": "2026-12-03T09:20:05.871Z", "type": "merged",
              "by": { "accountId": "5b10a2844c20165700ede21g", "kind": "person" } } ]
}
```

A version record (`ver:10012:01JHXN…`) and its pointer:

```json
{ "schema": 1, "versionId": "01JHXNQ2V7M4T9K3S8D5F0B6RA", "issueId": "10012", "issueKey": "SW-12",
  "at": "2026-12-03T10:02:44.310Z", "jiraUpdated": "2026-12-03T10:02:43.000+0000",
  "tokens": { "description": "77c3e1a09d5b4f28b6a0c8e2d4f19a35", "summary": "…", "labels": "…", "priority": "…" },
  "actor": { "accountId": "5b10a2844c20165700ede21g", "kind": "person" },
  "source": "event", "changedFields": ["description"],
  "damage": { "fields": ["description"], "lost": { "media": 1, "tables": 1 }, "removedPct": 41.5 } }
// vlast:10012 -> { "versionId": "01JHXNQ2V7M4T9K3S8D5F0B6RA", "tokens": { … }, "at": "2026-12-03T10:02:44.310Z" }
```

A damage flag (from a different, real-world issue whose description had an image and a table), a project config, an idempotency claim, an intent and a lock:

```json
// dmg:10012
{ "issueId": "10012", "issueKey": "SW-12", "versionId": "01JHXNQ2V7M4T9K3S8D5F0B6RA", "previousVersionId": "01JHXK9…",
  "fields": ["description"], "lost": { "media": 1, "tables": 1 }, "removedPct": 41.5,
  "actor": { "accountId": "5b10a2844c20165700ede21g", "kind": "person" }, "createdAt": "2026-12-03T10:02:44.310Z" }

// cfg:SW
{ "schema": 1, "projectKey": "SW", "reviewMode": "review_all", "allowSelfMerge": true, "safetyNetEnabled": true,
  "damageRemovedPct": 30, "retentionDays": 90, "updatedAt": "2026-12-02T08:00:00.000Z",
  "scan": { "lastScanAt": "2026-12-03T10:00:03.000Z", "backfilled": 37, "backfillDone": true } }

// req:rovo:6f1c2a9e   (ttl 24 h)
{ "state": "done", "changesetId": "cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD", "inputHash": "c9a1e03b5d7f48126a0be4d93c5f7721",
  "result": { "changesetId": "cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD", "status": "proposed", "riskTier": "medium", "…": "…" },
  "at": "2026-12-03T09:14:22.300Z" }

// lastwrite:10012   (ttl 1 h)
{ "kind": "merge", "changesetId": "cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD",
  "expectedTokens": { "description": "b07e5c4d12a98f3e6d0a1b5c7e49f283", "labels": "5e2f9a1c7b0d4e68a3c1f5d9b7e20a46" },
  "status": "pending", "startedAt": "2026-12-03T09:20:04.900Z" }

// lock:10012   (ttl 90 s)
{ "holder": "cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD", "at": "2026-12-03T09:20:04.850Z" }
```

---

## 4. State machine

| From | To | Trigger | Who | Records written |
|---|---|---|---|---|
| none | `proposed` | `propose_changes`, `proposeFromPanel`, `createSample` | proposer | `cs`, `q`, `req` (if `requestId`) |
| `proposed` | `merged` | `mergeChangeset`, or auto-merge when policy allows | reviewer with Edit | `cs` (adds `merge`), delete `q`, `ver` and `vlast` on protected issues, `lastwrite` |
| `proposed` | `rejected` | `rejectChangeset` (comment required) | reviewer with Edit | `cs` (adds `review`), delete `q` |
| `proposed` | `withdrawn` | `withdraw_changeset`, `withdrawChangeset` | the proposer | `cs`, delete `q` |
| `proposed` | `superseded` | a newer proposal from the same agent label and person covers the same targets | system | `cs` (adds `supersededBy`), delete `q` |
| `proposed` | `failed` | the merge write was refused after validation | system | `cs` (adds `failure`), `q` moves to `q:{projectKey}:failed:{id}` |
| `failed` | `merged` | merge retried and succeeded | reviewer | as for merge |
| `failed` | `rejected`, `withdrawn` | as above | | as above |
| `merged` | `reverted` | `revertChangeset` | reviewer with Edit | `cs` (adds `revert`), `ver` |
| `merged` | `merged` | the interleaving check flags it | system | `cs.flags.interleaved = true`, an event `flagged` |

Rules: `rejected`, `withdrawn`, `superseded`, `reverted` are final. A failed **revert** leaves the status `merged` and adds an event; only merge failures produce `failed`. A restore from the safety net is stored as a changeset with `via: 'safety-net'`, empty `ops`, a `restore` object, and it enters the machine directly at `merged`; it can be reverted like any other. Two changesets are **targets-covered** (for `superseded`) when the new one has, for every op of the old one, an op with the same *target key*: `description:replace_text:{sha8(find)}`, `description:insert_block_after:{sha8(anchor)}`, `description:delete_block:{sha8(anchor)}`, `summary:set`, `priority:set`, `labels:add:{value}`, `labels:remove:{value}`.

---

## 5. Identifiers

| Id | Format | Notes |
|---|---|---|
| Changeset | `cs_{issueId}_{ULID}` | `issueId` is Jira's numeric issue id; ULID is 26 Crockford base32 characters from `IdGen`. The id locates its own record, so tools need only the id. Parse with `^cs_(\d{1,12})_([0-9A-HJKMNP-TV-Z]{26})$` |
| Version | 26-character ULID | Sorts by time |
| Token | 32 lowercase hex | `sha256hex(canonicalJson(x)).slice(0, 32)` |
| Fingerprint | 8 lowercase hex | Same hash, first 8 characters |
| `blockRef` | `b{index}-{fp8}` | `^b(\d+)-([0-9a-f]{8})$` |
| `requestId` | `^[A-Za-z0-9._:-]{1,80}$` | Chosen by the caller. The Rovo adapter derives one (`rovo:` plus 16 hex of `sha256(accountId + issueKey + canonical(changes) + 5-minute bucket)`) when the model sends none |
| `inputHash` | 32 hex | `sha256hex(canonicalJson({ issueKey, rationale, changes, agent }))` |

---

## 6. Derived fields

**`summaryLine(ops)`** (`service/summary.ts`), deterministic, at most 120 characters, parts joined by `; `: `edit text` (×n for several `replace_text`), `insert n block(s)`, `delete n block(s)`, `change summary`, `set priority to X`, `add label X`, `remove label X`. For a restore: `restore version from {time}`.

**`ChangesetSummary`** is built from a `Changeset` and never contains ADF.

**Actor `kind`.** `atlassian` and `customer` account types map to `person`, `app` maps to `app`, anything unresolved is `unknown`. A merge is attributed to the person who clicked. **Redline never labels an actor "Rovo"**: edits made by an agent on a person's behalf appear in Jira as that person.

---

## 7. Lifecycle, retention and export

- **Retention.** `cfg.retentionDays` (default 90). The hourly scan deletes changesets (and their `q` entries), versions and snapshots older than that, a bounded batch per run. `req` (24 h), `lastwrite` (1 h), `lock` (90 s) and `metrics` (35 days) expire by TTL.
- **Versions per issue** are capped at `MAX_VERSIONS_PER_ISSUE`: recording one more deletes the oldest version (and releases its snapshot references).
- **Snapshots** (`snap:{token}`) are content-addressed and shared; `lastRefAt` is refreshed (at most once a day) whenever a version references one, and a snapshot is purged when `lastRefAt` is older than retention.
- **Export** (`exportHistory`) returns `{ exportVersion: 1, exportedAt, projectKey, config, changesets: Changeset[], versions: VersionRecord[] }` as a JSON string, capped at 2 MB (`FIELD_TOO_LARGE` beyond; export a narrower window). Snapshots are not exported; they contain issue content.
- **Purge** (`purgeData`) with `scope: 'expired' | 'all'` and `confirm: 'DELETE'`. `all` removes every `cs`, `q`, `ver`, `vlast`, `snap` (for that project's issues), `prot`, `dmg` and `cfg` of the project.
- **Uninstall.** Forge removes the app's storage according to its own policy; document it in the README ⚠ confirm in `deployment.md`.
- **Privacy.** Records hold issue text (inside patches and snapshots). They are only reachable through resolvers that first prove the caller can browse the issue. No record is ever sent outside Forge.
