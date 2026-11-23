# Redline · API Specification

**File:** `api-spec.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sat 21 Nov 2026 · **For:** a coding agent (and Rk)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** Redline has five callers and one outbound dependency. The panel and the settings page call **22 resolvers** (sections 3 to 7). The Rovo agent and outside MCP clients call **5 tools** (section 8). Two triggers feed the safety net (section 10). Everything Redline asks of Jira is in section 9. Sections 11 and 12 fix idempotency, concurrency and versioning. Names, codes and record shapes are frozen in `data-model.md`; this file adds the request and response shapes and the rules each handler follows.

---

## 1. Conventions

| Topic | Rule |
|---|---|
| Transport, UI | The browser calls `invoke(name, payload)` from `@forge/bridge`. One `Resolver` registers all 22 names (`src/resolvers/index.ts`); the panel and the settings page call the same function. Keep payloads to ids, tokens and short strings (the `invoke` size limit is not documented ⚠ V7) |
| Transport, agents | Rovo and MCP call the five action handlers as `(payload, context)` (`src/rovo/tools.ts`) [S] |
| Identity | `context.accountId` is the caller [S]. No payload field names a user, and nothing an LLM extracted is used for authorization |
| Authorization | Every handler first proves access with a Jira call made as the caller (`architecture.md`, section 9). A hidden issue and a missing issue give the same answer, `ISSUE_NOT_FOUND` |
| Validation | One `zod` schema per resolver and per tool, in the same file as the handler, `.strict()`. An unknown key means a stale browser tab: the panel shows "Reload the page" |
| Result | A resolver returns `ApiResult<T>`. A tool returns `{ ok: true, ...fields }` or `{ ok: false, error }` |
| JSON | camelCase; ids are strings; times are ISO 8601 UTC with milliseconds; optional fields are omitted, not `null`, unless typed `\| null` |
| Paging | `limit` (1 to 50, default 20) and `cursor` (an opaque offset). Lists are newest first |
| Logging | One line per call: `{op, issue, cs, code, ms}`. Never content, names or rationale |
| Unexpected exceptions | There is no 21st error code, on purpose: a bug must be loud. The `guard` wrapper logs the operation name, then throws a generic `Error`. `invoke` rejects, and the panel's `api.ts` turns the rejection into the "something went wrong" banner (`ux-flows.md`, section 11). Tool handlers let it propagate |

---

## 2. Envelope, errors and types

### 2.1 Envelope and error details

`ApiResult<T>` and `ApiError` are in `data-model.md`, section 2.3. The 20 codes and what each tells the caller are in `data-model.md`, section 1.3. The panel looks up its message by `code` in `strings.ts`; an agent reads `error.hint`. `message` is English for logs.

`details` per code (all keys optional; the engine's shapes are in `adf-engine.md`, section 13):

| Code | `details` |
|---|---|
| `ANCHOR_NOT_FOUND`, `ANCHOR_AMBIGUOUS`, `SPANS_INLINE_NODE`, `UNSUPPORTED_MARKDOWN`, `BLOCK_CHANGED`, `INVALID_INPUT`, `STALE_VIEW` | as in `adf-engine.md`, section 13 |
| `CONFLICT` | `{ ops: { index, reason, detail }[] }`. For a revert each entry also has `key`, the resolution key (`description:{patchIndex}`, `summary`, `priority`) |
| `FIELD_TOO_LARGE` | `{ field, bytes, max }` |
| `NOT_PROPOSED` | `{ status }` |
| `PERMISSION_DENIED` | `{ needs: 'edit' \| 'project-admin' \| 'proposer' \| 'create' }` |
| `REQUEST_ID_REUSED` | `{ changesetId }` |
| `JIRA_WRITE_FAILED` | `{ status, messages: string[] }` (Jira's `errorMessages` and `errors` values; never a stack) |
| `RATE_LIMITED` | `{ retryAfterSec, reason: 'lock' \| 'in-flight' \| 'jira' \| 'cap' }` |
| `INTERLEAVED`, `ALREADY_APPLIED`, `SELF_MERGE_BLOCKED`, `ISSUE_NOT_FOUND`, `UNSUPPORTED_FIELD`, `PRESERVE_VIOLATION` | none |

### 2.2 Request and response types of the resolvers

```ts
// core/api.ts (continued): request and response types of the 22 resolvers. The panel imports them as types only.
export interface Page { limit?: number; cursor?: string }      // limit 1..50 (default 20). cursor is opaque: an offset into the sorted list
export interface Paged<T> { items: T[]; nextCursor?: string }
export interface Features {                                     // core/features.ts. Full and Lite differ only here
  safetyNet: boolean; partialMerge: boolean; autoMerge: boolean; reviewQueue: boolean;
  versionsUi: boolean; settingsPage: boolean; exportPurge: boolean;
}
export interface SettingsView {
  reviewMode: 'review_all' | 'auto_merge_low'; allowSelfMerge: boolean; safetyNetEnabled: boolean;
  damageRemovedPct: number; retentionDays: number;
}

// ---- home and issue (Browse)
export interface GetHomeStateReq { projectKey?: string }
export interface HomeState {
  user: { accountId: string; displayName?: string };
  features: Features;
  projects: { key: string; name: string }[];                    // projects where the user can create issues, at most 50
  projectKey: string | null;                                    // the project the two lists below belong to
  open: ChangesetSummary[];                                     // proposed or failed, visible to the user, newest first, at most 25
  sampleIssues: { key: string; summary: string }[];             // label redline-sample, newest first, at most 5
  app: { version: string; contract: string };
}
export interface GetIssueStateReq { issueKey: string }
export interface IssueState {
  issue: { id: string; key: string; projectKey: string; summary: string };
  me: { accountId: string };
  features: Features;
  permissions: { canEdit: boolean; isProjectAdmin: boolean };
  settings: SettingsView;
  protection: { protected: boolean; since?: string; lastVersionAt?: string; lastScanAt?: string | null };
  open: ChangesetSummary[];                                     // proposed or failed, newest first, at most 25
  recent: ChangesetSummary[];                                   // every other status, newest first, at most 10
  damage: DamageFlag | null;                                    // the open (not dismissed) flag
  currentTokens: Tokens;                                        // all four fields
}
export interface ListChangesetsReq extends Page { issueKey: string; status?: ChangesetStatus }
export type ListChangesetsRes = Paged<ChangesetSummary>;

// ---- changesets
export interface GetChangesetReq { changesetId: string }
export type ChangesetPublic = Omit<Changeset, 'ops' | 'baseTokens' | 'inputHash' | 'requestId' | 'merge'> & {
  merge?: Omit<NonNullable<Changeset['merge']>, 'patches'>;
  opLabels: string[];                                           // one short sentence per op (at most 120 characters)
};
export interface GetChangesetRes { changeset: ChangesetPublic; view: ChangesetView }

export interface ProposeFromPanelReq { issueKey: string; rationale: string; changes: Change[]; requestId?: string }
export type ProposeFromPanelRes = ProposeResult;

export interface MergeReq {
  changesetId: string;
  expectedCurrentTokens: Tokens;                                // view.currentTokens, as the reviewer saw it
  expectedResultTokens: Tokens;                                 // view.resultTokens, as the reviewer saw it
  partial?: boolean;                                            // default false. true merges only the ops in state 'ready'
}
export interface MergeRes {
  changeset: ChangesetSummary; mergedFields: FieldName[]; partial: boolean;
  skipped: { index: number; reason: ErrorCode }[]; verification: Verification;
}
export interface RejectReq { changesetId: string; comment: string }        // comment: 1..500 characters
export interface WithdrawReq { changesetId: string }
export interface StatusRes { changeset: ChangesetSummary }                 // reject and withdraw
export interface RevertReq {
  changesetId: string;
  expectedCurrentTokens: Tokens;
  expectedResultTokens: Tokens;                                 // view.revertPreview.resultTokens
  resolutions?: Record<string, 'keep-current' | 'force-revert'>;  // keys: 'description:{patchIndex}', 'summary', 'priority'
}
export interface RevertRes {
  changeset: ChangesetSummary; revertedFields: FieldName[]; partial: boolean; skipped: number[]; verification: Verification;
}

// ---- sample
export type CreateSampleReq =
  | { projectKey: string }                                                    // create the sample issue and its basic proposal
  | { issueKey: string; scenario: 'basic' | 'rebase' | 'conflict' };         // only on an issue labelled redline-sample
export interface CreateSampleRes { issueKey: string; changesetId?: string; note: string }

// ---- safety net
export interface ProtectReq { issueKey: string }
export interface ProtectRes { protected: boolean; versionId?: string }       // protectIssue and unprotectIssue
export interface ListVersionsReq extends Page { issueKey: string }
export interface VersionSummary {
  versionId: string; at: string; actor: Actor | null; source: VersionRecord['source']; changedFields: FieldName[];
  changesetId?: string; damage?: VersionRecord['damage']; isCurrent: boolean; restorable: boolean;
}
export type ListVersionsRes = Paged<VersionSummary>;
export interface GetVersionDiffReq { issueKey: string; versionId: string; against?: 'previous' | 'current' }   // default 'previous'
export interface GetVersionDiffRes {
  diff: FieldDiff[];                                            // 'previous': what this version changed. 'current': what a restore would change
  preserve: PreserveReport; currentTokens: Tokens; restorable: boolean;
}
export interface RestoreReq { issueKey: string; versionId: string; expectedCurrentTokens: Tokens; fields?: FieldName[] }  // fields default: every field that differs
export interface RestoreRes { changeset: ChangesetSummary; restoredFields: FieldName[]; verification: Verification }
export interface DismissDamageReq { issueKey: string }
export interface DismissDamageRes { dismissed: boolean }

// ---- settings and admin (project)
export interface GetSettingsReq { projectKey: string }
export interface GetSettingsRes { settings: SettingsView; isAdmin: boolean; scan: ProjectConfig['scan']; protectedCount: number }
export interface SaveSettingsReq { projectKey: string; settings: SettingsView }
export interface SaveSettingsRes { settings: SettingsView }
export interface ExportHistoryReq { projectKey: string }
export interface ExportHistoryRes { json: string; bytes: number; changesets: number; versions: number }
export interface PurgeDataReq { projectKey: string; scope: 'expired' | 'all'; confirm?: string }   // confirm must be 'DELETE' when scope is 'all'
export interface PurgeDataRes { deleted: { changesets: number; versions: number; snapshots: number; other: number }; done: boolean }
export type ScanNowReq = { issueKey: string } | { projectKey: string; mode: 'scan' | 'backfill' };
export interface ScanNowRes { scanned: number; versionsRecorded: number; damageFlagged: number; more: boolean; at: string }
export interface GetDiagnosticsReq { projectKey: string }
export interface DiagnosticsRes {
  app: { version: string; contract: string; schema: number }; features: Features;
  checks: { name: 'kvs' | 'jira-read' | 'permissions'; ok: boolean; ms: number; detail?: string }[];
  counters: Record<string, number>; lastEventAt?: string; lastScanAt?: string; protectedCount: number; openChangesets: number;
}
```

These types complete `src/core/api.ts`. Every resolver below takes the `...Req` of its name and returns `ApiResult<...Res>`. Where a request or response type is shared (`StatusRes`, `ProtectRes`), the sections say which resolvers use it.

---

## 3. Home and issue resolvers (Browse)

**`getHomeState(GetHomeStateReq) → HomeState`**

1. `projects` = `listCreatableProjects()` as the user (at most 50).
2. No `projectKey`: return `projectKey: null`, empty lists. With one: if the user cannot browse it, return the same empty lists (a project's existence is not revealed).
3. `open` = the keys under `q:{projectKey}:proposed:` and `q:{projectKey}:failed:`, newest first, at most 25. Keep only issues the user can see: one `searchIssues('issuekey in (…)')` as the user, then drop the rest. Read the 25 changeset records in parallel chunks of 10 and build `ChangesetSummary` rows. Skipped when `features.reviewQueue` is off.
4. `sampleIssues` = `searchIssues('project = KEY AND labels = redline-sample ORDER BY created DESC', { limit: 5 })` as the user.
5. Budget: three Jira calls, at most 27 KVS reads.

**`getIssueState(GetIssueStateReq) → IssueState`**

1. `getIssue(issueKey)` as the user (`ISSUE_NOT_FOUND`), then `getPermissions(key)` and `getProjectPermissions(projectKey)`.
2. Read `cfg:{projectKey}` (defaults when absent), `prot:{issueId}`, `vlast:{issueId}`, `dmg:{issueId}` (return it only if `dismissedAt` is absent) and every changeset of the issue (`list('cs:{issueId}:')`, at most 100). Sort by `createdAt`, split into `open` (`proposed`, `failed`; at most 25) and `recent` (the rest; at most 10).
3. If `lastwrite:{issueId}` is `pending`, older than `RECONCILE_AFTER_SECONDS` and `lock:{issueId}` is gone, run `reconcile` first (`architecture.md`, section 8).
4. `currentTokens` covers all four fields of the issue as just read.

**`listChangesets(ListChangesetsReq) → ListChangesetsRes`**: the same read as above, filtered by `status`, paged by offset.

---

## 4. Changeset resolvers

All take a `changesetId` (`cs_{issueId}_{ulid}`). The resolver parses the issue id out of it (`data-model.md`, section 5), proves access with `getIssue(issueId)` as the user (`ISSUE_NOT_FOUND`), then reads `cs:{issueId}:{id}`. A malformed id, or a well-formed id with no record, is `INVALID_INPUT` with `details.issues = [{ path: 'changesetId', message }]`.

**`getChangeset(GetChangesetReq) → GetChangesetRes`**. Browse. Runs `reconcile` when a write is pending. Builds `view` live for `proposed` and `failed` (`planMerge` against the current content, flags, op states, diff, preserve report, risk, actions) and from stored patches for `merged` and `reverted`; for `merged` it also builds `revertPreview` with `planRevert`. `view.actions.blockers` holds plain reasons a button is disabled (for example "You proposed this and self-merge is off"). `opLabels` come from `summary.ts`. Returns `ChangesetPublic`, which never contains ADF patches, tokens used for hashing, or the idempotency fields.

**`proposeFromPanel(ProposeFromPanelReq) → ProposeResult`**. Edit. `via: 'panel'`, `agentName: null`. Same code path as `propose_changes` (`architecture.md`, section 7.1) with `changes` already parsed. A free-form compose form is a stretch goal; the sample flow does not use this resolver.

**`mergeChangeset(MergeReq) → MergeRes`**. Edit.

| Step | Check | Error |
|---|---|---|
| 1 | `getPermissions(issueId).edit` | `PERMISSION_DENIED { needs: 'edit' }` |
| 2 | status is `proposed` or `failed` | `NOT_PROPOSED { status }` |
| 3 | proposer is the caller and `cfg.allowSelfMerge` is false | `SELF_MERGE_BLOCKED` |
| 4 | `partial: true` while `features.partialMerge` is off | `INVALID_INPUT` |
| 5 to 13 | the write protocol of `architecture.md`, section 8, with `kind: 'merge'` | `RATE_LIMITED`, `STALE_VIEW`, `CONFLICT`, `ALREADY_APPLIED`, `INTERLEAVED`, `JIRA_WRITE_FAILED`, `PRESERVE_VIOLATION` |

`partial: false` with any op in state `conflict` is `CONFLICT`; with `partial: true` only ops in state `ready` are applied and the others are returned in `skipped`. A `failed` changeset can be merged again. On success the status is `merged`, `merge.verification` is set, and `MergeRes.changeset` is the new summary.

**`rejectChangeset(RejectReq) → StatusRes`**. Edit. `comment` is required (1 to `MAX_COMMENT_CHARS`, trimmed). Status must be `proposed` or `failed`. Takes the issue lock for the read-check-write (section 11). The comment is what an agent reads through `get_changeset`.

**`withdrawChangeset(WithdrawReq) → StatusRes`**. Only `proposedBy.accountId` equals the caller (`PERMISSION_DENIED { needs: 'proposer' }`). Status must be `proposed` or `failed`. Needs Browse only: a user who can suggest but not edit may withdraw.

**`revertChangeset(RevertReq) → RevertRes`**. Edit. Status must be `merged` (`NOT_PROPOSED`). Write protocol with `kind: 'revert'` and the plan from `planRevert(cur, merge.patches, resolutions)`. A patch in state `conflict` without a resolution gives `CONFLICT`; `keep-current` skips it (`partial: true`, listed in `skipped`); `force-revert` applies it. Result status `reverted`; a new version is recorded on protected issues (`source: 'redline-revert'`). A failed revert leaves the status `merged` (`data-model.md`, section 4).

---

## 5. Sample resolver (judge path)

**`createSample(CreateSampleReq) → CreateSampleRes`**

| Request | Needs | What happens |
|---|---|---|
| `{ projectKey }` | create permission in the project (`PERMISSION_DENIED { needs: 'create' }`) | Creates the sample issue (content in `ux-flows.md`, section 9; label `redline-sample`; summary "Checkout fails on Safari (Redline sample)") with `createIssue` as the user. Then proposes the basic changeset (`agentName: 'Sample agent'`, `via: 'panel'`, proposer is the caller). Returns `{ issueKey, changesetId, note }` |
| `{ issueKey, scenario: 'basic' }` | Edit, and the issue carries the label `redline-sample` | Proposes the basic changeset again (useful after a revert). `ANCHOR_NOT_FOUND` if the text is no longer there |
| `{ issueKey, scenario: 'rebase' }` | same | A simulated colleague edits the "Notes" paragraph that the basic proposal does not touch. The proposal becomes stale but not conflicting |
| `{ issueKey, scenario: 'conflict' }` | same | The simulated colleague rewrites the sentence the proposal's first op replaces. That op becomes `conflict`; the other two stay `ready` (partial merge demo) |

An issue without the label `redline-sample` gets `INVALID_INPUT` (`details.issues = [{ path: 'issueKey', message: 'Not a Redline sample issue' }]`): the scenario buttons can never edit a real issue. A scenario edit is recorded as a changeset (`agentName: 'Simulated colleague'`, `via: 'panel'`), proposed and merged in one step through the same engine, **written to Jira as the caller**; the panel says so ("Simulated: written as you"). Budget: three to five Jira calls.

---

## 6. Safety-net resolvers

Available when `features.safetyNet` is on and the project has `safetyNetEnabled`; otherwise they return `INVALID_INPUT` (`message`: "The safety net is off for this project").

**`protectIssue(ProtectReq) → ProtectRes`**. Edit. Reads the issue; each field over `FIELD_MAX_BYTES` gives `FIELD_TOO_LARGE`. In one `transact`: `prot:{issueId}` (`source: 'button'`), a baseline `ver:` record (`source: 'baseline'`), `vlast:`, and a `snap:` per field value not stored yet. Already protected returns `{ protected: true, versionId }` of `vlast` without writing.

**`unprotectIssue(ProtectReq) → ProtectRes`**. Edit. Deletes `prot:{issueId}` and `dmg:{issueId}`. Versions and snapshots stay until retention. Returns `{ protected: false }`.

**`listVersions(ListVersionsReq) → ListVersionsRes`**. Browse. Lists `ver:{issueId}:` (at most `MAX_VERSIONS_PER_ISSUE`), newest first. `isCurrent` is true for the version whose tokens equal the issue's current tokens. `restorable` is false when a snapshot the version needs was purged.

**`getVersionDiff(GetVersionDiffReq) → GetVersionDiffRes`**. Browse. `against: 'previous'` (default) diffs the version against its predecessor (the baseline has no predecessor: empty diff). `against: 'current'` diffs the **current** content (before) against the version (after), which is exactly what a restore would change; the panel shows it as the restore preview.

**`restoreVersion(RestoreReq) → RestoreRes`**. Edit. Write protocol with `kind: 'restore'`; the result fields are the version's snapshots for `fields` (default: every field that differs). `STALE_VIEW` if `expectedCurrentTokens` no longer match. Recorded as a changeset with `via: 'safety-net'`, `restore`, empty `ops`, status `merged`, and risk computed from what the restore would lose; it can be reverted like any merge. If a needed snapshot is gone: `INVALID_INPUT` (`message`: "That version can no longer be restored").

**`dismissDamage(DismissDamageReq) → DismissDamageRes`**. Edit. Sets `dismissedAt` and `dismissedBy` on `dmg:{issueId}`. A newer damaging edit replaces the record with a fresh flag.

---

## 7. Settings and admin resolvers (project)

| Resolver | Needs | Behaviour |
|---|---|---|
| `getSettings` | project Browse (else the same empty answer as the home page: `INVALID_INPUT`) | `cfg:{projectKey}` or the defaults (`review_all`, `allowSelfMerge: true`, `safetyNetEnabled: false`, `damageRemovedPct: 30`, `retentionDays: 90`). `protectedCount` counts `prot:` records of the project, up to 500 |
| `saveSettings` | project admin | Validates: `damageRemovedPct` an integer 5 to 100, `retentionDays` an integer 7 to 365. Keeps `scan`. Sets `updatedAt` and `updatedBy`. Turning the safety net off does not delete data |
| `exportHistory` | project admin | Walks `cs:` (all pages, filtering by `projectKey`) and `ver:` (filtering by the project key prefix of `issueKey`), at most 2 MB of JSON (`FIELD_TOO_LARGE`, with a message to export again after a purge). Snapshots are not exported. Format in `data-model.md`, section 7 |
| `purgeData` | project admin | `scope: 'expired'` removes changesets, versions and snapshots older than `retentionDays`. `scope: 'all'` requires `confirm: 'DELETE'` (`INVALID_INPUT` otherwise) and removes the project's `cs`, `q`, `ver`, `vlast`, `prot`, `dmg`, `cfg` and the snapshots its versions reference. At most 100 keys per call; `done: false` means call again. A snapshot shared with another project's identical content is deleted too; that version then shows as not restorable |
| `scanNow` | `{ issueKey }`: Edit and the issue is protected. `{ projectKey, mode }`: project admin | `{ issueKey }` re-reads the issue **as the user** and runs the same function as the update handler (`source: 'scan'`). `mode: 'scan'` processes one batch of at most `SCAN_BATCH` protected issues of the project, oldest `lastScanAt` first. `mode: 'backfill'` protects the next at most `SCAN_BATCH` unprotected issues from `project = KEY ORDER BY updated DESC`, up to `BACKFILL_CAP` in total, and sets `scan.backfilled` and `scan.backfillDone`. `more: true` means call again. `RATE_LIMITED` when another scan or backfill of the project ran in the last 10 seconds |
| `getDiagnostics` | project admin | `checks`: a KVS write, read and delete of a probe key; a Jira `getIssue` as the user on the newest open or sample issue (skipped with `ok: true, detail: 'no issue'` if none); a permissions probe. `counters` sums today's and yesterday's `metrics:` records. `lastEventAt` and `lastScanAt` come from `cfg.scan` and a `metrics` counter |

---

## 8. Tools (Rovo agent and MCP)

### 8.1 The five tools

| Tool (action key = action name = MCP tool name) | Verb | Purpose | Inputs |
|---|---|---|---|
| `read_issue_for_edit` | `GET` | Returns the four editable fields. The description comes as numbered blocks with a `ref`, plain-text `lines` and a token, so an agent can anchor on real text. Reads only what the calling user can see | `issueKey` |
| `propose_changes` | `CREATE` | Saves a changeset for review. **Never writes to Jira.** Returns the changeset id, status, risk tier and a one-line summary | `issueKey`, `rationale`, `changesJson`, optional `agent`, `requestId`, `baseTokensJson` |
| `get_changeset` | `GET` | Returns status, the reviewer's comment, and any stale or conflict reason, so an agent can revise after a rejection | `changesetId` |
| `list_changesets` | `GET` | Lists the changesets of an issue, newest first | `issueKey`, optional `status`, `limit` |
| `withdraw_changeset` | `UPDATE` | Cancels a proposal the calling user made | `changesetId` |

The five `action` modules in the manifest back **both** the Rovo agent and `rovo:mcp` (`architecture.md`, decision D3). Input descriptions, the exact manifest text and the agent prompt are in `agent-surface.md`.

**Shared handler.** Every tool handler follows the same steps (`src/rovo/tools.ts`):

```ts
async function handle(tool, payload, context) {
  const actor = { accountId: context.accountId };                    // [S]
  const input = parseLeniently(tool, payload);                       // zod. JSON-string inputs may arrive as arrays or objects: accept them
  const key = platformIssueKey(context) ?? input.issueKey;           // the platform value wins if present ⚠ V5
  const via = detectVia(context);                                    // 'mcp' if context shows it, else 'rovo' ⚠ V3
  try { return { ok: true, ...(await service[tool](deps, actor, via, { ...input, issueKey: key })) }; }
  catch (e) { if (e instanceof RedlineError) return { ok: false, error: toApiError(e) }; throw e; }
}
```

`agent` becomes `agentName`: control characters removed, trimmed, at most `MAX_AGENT_NAME_CHARS`. Without `requestId`, the adapter derives one (`data-model.md`, section 5) so that a retried call does not create a duplicate. Outputs stay under 100 KB (the platform allows 5 MB [S]; models read less).

### 8.2 `read_issue_for_edit`

Request `{ "issueKey": "SW-12" }`. Response `{ ok: true } & ReadIssueOutput`:

```json
{
  "ok": true, "issueKey": "SW-12", "issueId": "10012",
  "fields": {
    "summary": { "value": "Checkout fails on Safari (Redline sample)", "token": "e1b0c44298fc1c149afbf4c8996fb924" },
    "labels": { "value": ["redline-sample"], "token": "a41d0c77e29b5f3680d1c4b7e92a5f08" },
    "priority": { "value": "Medium", "token": "9d2f7a61c0b84e35a7f1d6c2e8b40a93" },
    "description": {
      "token": "3f6c1a0e9b7d4c2a8e5f10b3d7a96c24", "truncated": false,
      "blocks": [
        { "ref": "b0-9d41c7a2", "type": "paragraph", "lines": ["Customers on Safari cannot complete checkout."] },
        { "ref": "b1-52e0b8f1", "type": "panel", "lines": ["Reported by @Rk. Also seen on iOS."] },
        { "ref": "b2-c3a7014e", "type": "table", "lines": ["Browser", "Result", "Safari 17", "Hangs after 5 s", "Chrome 120", "Works"],
          "rows": [["Browser", "Result"], ["Safari 17", "Hangs after 5 s"], ["Chrome 120", "Works"]] },
        { "ref": "b3-7be9d210", "type": "heading", "level": 2, "lines": ["Steps to reproduce"] },
        { "ref": "b4-1a2b3c4d", "type": "orderedList", "lines": ["Open the store in Safari 17", "Add any item to the cart", "Click on the clck button, checkout hangs"] },
        { "ref": "b5-0f9e8d7c", "type": "codeBlock", "lines": ["TypeError: undefined is not an object (evaluating 'payment.token')"] },
        { "ref": "b6-44c1a9b0", "type": "heading", "level": 3, "lines": ["Notes"] },
        { "ref": "b7-8e2d5f31", "type": "paragraph", "lines": ["Workaround: use Chrome until this is fixed."] }
      ]
    }
  },
  "openChangesets": [],
  "guidance": "Copy text exactly from lines. Use a block's ref as blockRef when text is ambiguous. Then call propose_changes with a rationale and changesJson. Nothing changes in Jira until a person merges the proposal in the Redline panel."
}
```

Refs and tokens in these examples are illustrative; real ones are hashes of the content (`adf-engine.md`, section 3). The block layout is the sample issue of `ux-flows.md`, section 9.

Rules: reads as the caller; `ISSUE_NOT_FOUND` if not visible. `lines` are plain texts (no Markdown prefixes) so they can be pasted into `find`. Total characters over `READ_TEXT_BUDGET_CHARS` set `truncated: true` and the remaining blocks are omitted; the agent should then work only on the blocks it saw. `openChangesets` lists up to 5 proposals in state `proposed` or `failed`.

### 8.3 `propose_changes`

Request (the three changes are the sample's basic proposal):

```json
{
  "issueKey": "SW-12",
  "rationale": "Fix the typo in step 3 and add acceptance criteria",
  "changesJson": "[{\"field\":\"description\",\"op\":\"replace_text\",\"find\":\"Click on the clck button, checkout hangs\",\"replace\":\"Click the Pay button. Checkout hangs after 5 s\"},{\"field\":\"description\",\"op\":\"insert_block_after\",\"position\":\"end\",\"markdown\":\"## Acceptance criteria\\n- Pay completes in under 5 s\\n- No console errors on Safari 17\\n- Works on Chrome 120\"},{\"field\":\"labels\",\"op\":\"add\",\"value\":\"needs-qa\"}]",
  "agent": "Planner",
  "requestId": "plan-0001"
}
```

Response `{ ok: true } & ProposeResult`:

```json
{ "ok": true, "changesetId": "cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD", "status": "proposed", "riskTier": "medium",
  "riskReasons": ["MANY_BLOCKS", "INSERTED_BLOCK"], "summary": "edit text; insert 2 blocks; add label needs-qa",
  "idempotent": false, "autoMerged": false,
  "nextStep": "Nothing has changed in Jira. A person must open SW-12 and merge this in the Redline panel. Use get_changeset to check the status." }
```

Rules: `changesJson` is parsed, then validated op by op (`adf-engine.md`, section 5); the first failing op returns its code with `details.opIndex`. `baseTokensJson` (the tokens from `read_issue_for_edit`) is optional: if it differs from the current tokens the response still succeeds and `nextStep` begins "The issue changed since you read it." When the project policy is `auto_merge_low`, the tier is low, the caller may edit and `allowSelfMerge` is on, the changeset is merged as the caller: `status: 'merged'`, `autoMerged: true`, `nextStep` says so. A replay (same `requestId`, same payload) returns the stored result with `idempotent: true` and the live `status`.

### 8.4 `get_changeset`

Request `{ "changesetId": "cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD" }`. Response, rejected with a comment:

```json
{ "ok": true, "changesetId": "cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD", "issueKey": "SW-12", "status": "rejected", "riskTier": "medium",
  "rationale": "Fix the typo in step 3 and add acceptance criteria", "reviewComment": "Keep the criteria but drop the label.",
  "stale": false, "conflict": false,
  "nextStep": "A reviewer rejected this. Read reviewComment, revise, and call propose_changes again with a new requestId." }
```

Response, proposed but stale and conflicting:

```json
{ "ok": true, "changesetId": "cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD", "issueKey": "SW-12", "status": "proposed", "riskTier": "medium",
  "rationale": "…", "stale": true, "conflict": true, "conflictingOps": [{ "index": 0, "reason": "ANCHOR_NOT_FOUND" }],
  "diffText": "description, block 4 (orderedList)\n- 3. Click on the clck button, checkout hangs\n+ 3. Click the Pay button. Checkout hangs after 5 s",
  "nextStep": "The issue changed after you proposed. Operation 0 no longer applies. Read the issue again and propose a revised change." }
```

`diffText` is the current plan rendered as plain text: a line per changed block (`description, block 4 (orderedList)`) followed by `- ` and `+ ` lines from the diff's `before` and `after`, at most 4,000 characters, ending with `… (truncated)`. `mergedBy` (a display name or "a colleague") appears when `status` is `merged`. `nextStep` is chosen from the status: proposed (waiting), merged, rejected (revise), withdrawn, superseded (see the newer one), reverted, failed (a person can retry the merge).

### 8.5 `list_changesets` and `withdraw_changeset`

`list_changesets` request `{ "issueKey": "SW-12", "status": "proposed", "limit": 5 }` returns

```json
{ "ok": true, "issueKey": "SW-12", "count": 1,
  "items": [ { "changesetId": "cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD", "status": "proposed", "riskTier": "medium", "agentName": "Planner",
               "summaryLine": "edit text; insert 2 blocks; add label needs-qa", "createdAt": "2026-12-03T09:14:22.114Z" } ] }
```

`withdraw_changeset` request `{ "changesetId": "…" }` returns `{ "ok": true, "changesetId": "…", "status": "withdrawn" }`. Only the proposer may withdraw (`PERMISSION_DENIED { needs: 'proposer' }`); the status must be `proposed` or `failed` (`NOT_PROPOSED`). It never changes Jira.

### 8.6 An error as an agent sees it

```json
{ "ok": false, "error": { "code": "ANCHOR_NOT_FOUND", "message": "The text to replace was not found in the description.",
  "hint": "Call read_issue_for_edit again and copy the text exactly. details.nearest lists the three closest lines.", "retryable": false,
  "details": { "opIndex": 0, "anchor": "Click on the clck buton", "nearest": [{ "ref": "b4-1a2b3c4d", "line": "Click on the clck button, checkout hangs" }] } } }
```

---

## 9. Jira REST usage

**Status of this section.** The shapes below are the best known ones ⚠ V6. Spike W3 and W4 run each call once against your site and record the real response in `spikes/results.md`; fix this section and `ForgeJira` together if a shape differs. Everything is a call from `requestJira` (`api.asUser()` or `api.asApp()`); Redline has no other egress.

### 9.1 Calls

| Port method | Request | As | Used by |
|---|---|---|---|
| `getIssue(key, fields?)` | `GET /rest/api/3/issue/{key}?fields=summary,description,labels,priority,project,updated,attachment`. `key` may be the numeric id | user, or app in the update handler | everything |
| `getUpdated(key)` | `GET /rest/api/3/issue/{key}?fields=updated` | user | pre-write check |
| `putFields(key, w)` | `PUT /rest/api/3/issue/{key}`, body below, answer `204` | **user only** | merge, revert, restore |
| `getChangelogSince(key, sinceIso)` | `GET /rest/api/3/issue/{key}/changelog?startAt=&maxResults=` (see 9.2) | user | interleaving check |
| `getPermissions(key)` | `GET /rest/api/3/mypermissions?issueKey={key}&permissions=BROWSE_PROJECTS,EDIT_ISSUES` | user | authorization |
| `getProjectPermissions(pk)` | `GET /rest/api/3/mypermissions?projectKey={pk}&permissions=BROWSE_PROJECTS,ADMINISTER_PROJECTS,CREATE_ISSUES` | user | settings, home, sample |
| `searchIssues(jql, o)` | `POST /rest/api/3/search/jql`, body `{ jql, fields, maxResults, nextPageToken? }`; answer `{ issues, nextPageToken? }` | user (home, backfill) or app (scan) | home, scan, backfill |
| `createIssue(pk, i)` | `POST /rest/api/3/issue`, body `{ fields: { project: { key }, issuetype: { id }, summary, description, labels } }`; answer `201 { id, key }`. The issue type is the first non-subtask type of `GET /rest/api/3/project/{pk}`, preferring `Task`, then `Bug`, then `Story` | user | sample |
| `listCreatableProjects()` | `GET /rest/api/3/project/search?action=create&maxResults=50&orderBy=name`; answer `{ values: [{ key, name }] }` | user | home |
| `getUser(accountId)` | `GET /rest/api/3/user?accountId={id}`; `accountType` `atlassian` or `customer` gives `person`, `app` gives `app` | user | names in the timeline |

The new `search/jql` endpoint rejects unbounded queries, so every JQL Redline sends is bounded by a `project =` or `issuekey in (…)` clause.

### 9.2 Details that matter

- **`getIssue` mapping.** `fields.description` may be `null` (empty). `fields.labels` is a string array. `fields.priority` is `{ name }` or absent. `attachmentCount` is the length of `fields.attachment`.
- **`putFields` body.** Send only the fields the write touches:

```json
{ "fields": { "description": { "type": "doc", "version": 1, "content": [] }, "summary": "New summary", "priority": { "name": "High" } },
  "update": { "labels": [ { "add": "needs-qa" }, { "remove": "wip" } ] } }
```

  Never send `fields.labels` together with `update.labels`. An empty result description is `null`. A `400` that mentions a field "not on the screen" means the field is not on the project's edit screen: report `JIRA_WRITE_FAILED` with Jira's message.
- **Changelog window.** First call with `maxResults=1` to read `total`; then read the last page (`startAt = max(0, total - 100)`, `maxResults=100`) and keep entries with `created` after `T0` whose `items[].field` is one of the written fields. Entries by another author inside the window set `flags.interleaved`. Ordering (oldest first) and paging are assumed ⚠ V6. `items[].toString` for `description` is Jira's plain-text rendering; use it only to show the competing edit.
- **`mypermissions`.** The answer is `{ permissions: { KEY: { havePermission: boolean, … } } }`; read `havePermission`.
- **Search fields.** `fields` is an array of the same names as `getIssue`; the answer's `issues[]` have the same `fields` shape.
- **Reading as the app.** The update handler and the scan read with `asApp`. Whether the app user can read the test project is checked in W3 ⚠ V6. If not, the update handler and the hourly scan cannot read issues, the safety net works only through the Scan now button (which reads as the user), and `submission.md` says so. That alone is a reason to consider Lite.

### 9.3 HTTP status to error

| Where | Status | Error |
|---|---|---|
| Issue read | `404`, `403` | `ISSUE_NOT_FOUND` |
| Issue read | `401` | consent not granted yet ⚠ V5: show the "approve access" banner |
| Any call | `429` | `RATE_LIMITED { retryAfterSec: Retry-After header or 5, reason: 'jira' }` |
| Write | `403` | `PERMISSION_DENIED { needs: 'edit' }` |
| Write | `400`, `404`, `409`, `5xx` | `JIRA_WRITE_FAILED { status, messages }` |
| Search, user, project reads | `404`, `403` | an empty result or `unknown`, never an error to the user |
| Network failure | n/a | GET: retried; PUT: not retried (see 9.4) |

### 9.4 Retries

GETs are retried twice with backoff (200 ms, then 600 ms) on `429`, `5xx` and network errors, honouring `Retry-After`. A **PUT is never retried automatically**: after a timeout the write protocol reads the issue back and decides (`architecture.md`, section 8). A `429` on a PUT means the write was not processed, so it is safe to report `RATE_LIMITED` and let the caller retry.

### 9.5 Scopes

| Scope | Used for | Note |
|---|---|---|
| `read:jira-work` | Read issues, changelog, search, permissions | Required for everything |
| `write:jira-work` | Write fields on merge, revert and restore; create the sample issue | Required |
| `read:jira-user` | Display names and account type for reviewers and actors | Required. If W5 shows it is a consent problem, drop it and render names as "a colleague" (`accountId` only) |
| `storage:app` | Forge key-value storage | Required |

Declare exactly these four in `permissions.scopes` and no `external` section.

---

## 10. Events and triggers

Both handlers never throw. They log one line and return.

**`onIssueUpdated(event, context)`** (`avi:jira:updated:issue`). A tolerant parser (`parseUpdatedEvent`, unit-tested with three payload variants) reads:

```json
{ "eventType": "avi:jira:updated:issue", "selfGenerated": false,
  "issue": { "id": "10012", "key": "SW-12" },
  "atlassianId": "5b10a2844c20165700ede21g",
  "changelog": { "items": [ { "field": "description", "fromString": "…", "toString": "…" } ] },
  "timestamp": 1764751343000 }
```

The inner names of `issue` and `changelog.items[]` are not documented on the page I opened ⚠ V9, so every key is optional. If `issue.id` is missing but `issue.key` is present, one `asApp` read supplies the id. Then the procedure of `architecture.md`, section 7.4 runs. It needs `selfGenerated`, `lock:`, `lastwrite:` and the token comparison to avoid flagging Redline's own writes. Per call: one KVS `get` for unprotected issues; for protected ones one Jira read and 3 to 6 KVS operations.

**`scheduledScan(request, context)`** (hourly). In order, each step bounded so the run stays well under the 25 s limit [S]:

1. **Reconcile.** `list('lastwrite:')`; for each `pending` entry older than `RECONCILE_AFTER_SECONDS` with no lock, run `reconcile`.
2. **Scan.** For each project whose `cfg` has `safetyNetEnabled`: list its `prot:` records, sort by `lastScanAt` (never scanned first), take `SCAN_BATCH`, read them with one `searchIssues('issuekey in (…)')` as the app, and run the same `scanIssue` as the update handler (`source: 'scan'`). Update `prot.lastScanAt` and `cfg.scan.lastScanAt`.
3. **Purge.** `purgeExpired` with a budget of 100 key deletions.

It returns `{ statusCode: 204 }` [S]. If the platform stops delivering events or runs [C], the scan and the "Scan now" button are the fallback, which is why both exist.

---

## 11. Idempotency and concurrency

| Topic | Rule |
|---|---|
| `requestId` claim | `store.putIfAbsent('req:{id}', { state: 'claimed', inputHash, at })` with a 24 h TTL. A `claimed` record older than `LOCK_TTL_SECONDS` is abandoned (the caller died) and may be taken over with `set` |
| Replay | Same id and same `inputHash`, state `done`: return the stored result with `idempotent: true` and `status` refreshed from the changeset record. Same id and a different hash: `REQUEST_ID_REUSED`. State `claimed` and fresh: `RATE_LIMITED { reason: 'in-flight', retryAfterSec: 2 }` |
| Issue lock | `lock:{issueId}` (`putIfAbsent`, 90 s TTL) is held by every operation that **changes the status of an existing changeset or writes to Jira**: merge, revert, restore, reject, withdraw, and a propose that supersedes older ones. Each re-reads the changeset inside the lock and re-checks its status. Creating a new changeset without superseding takes no lock. Release by `delete` in a `finally`, only if `holder` is still this call |
| Lock held | `RATE_LIMITED { reason: 'lock', retryAfterSec: 2 }` |
| Caps | 25 open and 100 total changesets per issue: `RATE_LIMITED { reason: 'cap' }` with the cap in `message` |
| Panel retries | `STALE_VIEW`: reload the view and let the user decide again; never auto-retry a merge. `INTERLEAVED` and `RATE_LIMITED`: the panel offers one retry after `retryAfterSec` (nothing was written) |
| Ordering | Operations on one issue are serialized by the lock; different issues run in parallel |
| Atomicity | A merge writes Jira first and KVS second (Jira cannot be rolled back). Everything the KVS finalize writes goes in one `transact`. A crash between the two is repaired by `reconcile` |

---

## 12. Versioning and change control

- `CONTRACT_VERSION` is `1.0.0` (`src/core/version.ts`) and is returned by `getHomeState` (`app.contract`) and `getDiagnostics`. Records carry `schema: 1`.
- After the first public install, resolver names, tool names (they are shown to users and clients), error codes and key families never change. Additions are optional fields only. A breaking change would need a new major version, new tool names and a reader for old records.
- Panel and resolvers ship in one deploy. The only skew is a browser tab opened before a deploy; strict schemas turn that into "Reload the page".
- Before changing any name in this file, change `data-model.md` first, then every file that quotes it. A name that differs between two files is a bug in the one that is not `data-model.md`.
