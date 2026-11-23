# Redline · Architecture

**File:** `architecture.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sat 21 Nov 2026 · **For:** a coding agent (and Rk)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** Section 1 gives the rules every file in the codebase obeys. Sections 2–4 are the map: the system, the platform facts it rests on, the components. Sections 5–8 are the contracts: ports, dependency rules, the key sequences and the write protocol. Sections 9–13 cover identity, budgets, errors, flags and the decision log.

---

## 1. Principles

1. **One core, many front doors.** All logic lives in `src/core/`, pure TypeScript with no Forge imports, no `fetch`, no `Date.now()`, no `Math.random()`. The panel, the resolvers, the Rovo actions, the MCP tools and the triggers are thin adapters. The sample button and a real agent run exactly the same code, which answers the "single hardcoded demo path" penalty in the judging criteria [S].
2. **Ports and adapters.** The core talks to the world through `JiraPort`, `Store`, `Clock`, `IdGen` and `Logger` (section 5). Tests and the benchmark use `MemoryStore` and `FakeJira`; Forge uses `ForgeKvsStore` and `ForgeJira`.
3. **Write protocol, not hope.** Jira has no compare-and-swap [S]. Every write follows the eight-step protocol in section 8: lock, read, verify tokens, write-ahead intent, pre-write check, write, read back, finalize.
4. **Preserve what you do not understand.** Unknown ADF nodes, marks and attributes pass through. Blocks no op targets stay byte-identical (canonically).
5. **Store ADF as JSON strings.** KVS limits object depth to 31 levels [S]; ADF nests deeper. Every ADF value inside a KVS record is a JSON string (`valueJson`, `beforeJson`, `afterJson`), never a nested object.
6. **No LLM, no egress.** Nothing in v1 calls an outside host. The manifest declares no egress.
7. **The agent surface cannot merge.** There is no merge tool. Merging is a resolver reachable only from the panel.
8. **Fail safe, then explain.** Errors carry a code, a message, a hint a model can act on, and `retryable`.

---

## 2. System context

```
 Outside agents (MCP clients)      Rovo chat (Redline Assistant)           People in a browser
          |                                   |                                    |
   rovo:mcp  (5 tools)               rovo:agent (same 5 actions)       jira:issuePanel · jira:globalPage
          |                                   |                        jira:projectSettingsPage (Custom UI)
          +------------------+----------------+                                   |
                             |  action handlers                       resolvers (@forge/resolver)
                             v                                                    v
              +-----------------------------------------------------------------------------+
              |                         Redline core  (src/core, pure TypeScript)           |
              |  service : propose · view · merge · reject · withdraw · revert · restore    |
              |  adf     : blocks · plain · resolve · apply · markdown · diff · preserve    |
              |  safety  : versions · damage · scan                                          |
              +----------------------+-------------------------------+----------------------+
                                     | JiraPort                      | Store
                                     v                               v
                        ForgeJira  (@forge/api)           ForgeKvsStore  (@forge/kvs)
                        asUser: merge, revert, restore    cs · q · snap · ver · vlast · prot
                        asApp : safety-net reads          cfg · req · metrics · lastwrite · dmg · lock

   Triggers:  avi:jira:updated:issue  and  hourly scheduled trigger   ->   safety (asApp reads only)
```

**Which code runs where.** The Custom UI runs in an iframe in the browser and holds no credentials; it talks only to resolvers through `@forge/bridge` (`invoke`). Resolvers, action handlers and triggers run as Forge functions. Only functions call Jira and storage.

---

## 3. Platform facts this design rests on

All **[S]** rows were read on developer.atlassian.com on Sat 21 Nov 2026. Rows marked ⚠ stay open in the V-list (`spikes.md`).

| Fact | Source |
|---|---|
| `rovo:mcp`: at most one module per app; `key`, `name` (30 characters at most) and `tools`, a list of **action keys**; at most 50 actions; external exposure is off by default and a site or org admin turns it on per installation under Atlassian Administration → Apps → Sites → *site* → Connected apps; clients connect at `https://mcp.atlassian.com/forge/<appId>` (the UUID part of `app.id`) over OAuth 2.1; tools run subject to the user's own permissions. Preview [S] | [rovo mcp module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/) |
| The hello-world MCP tutorial: runtime `nodejs24.x`, `memoryMB: 256`, `architecture: arm64`; Rovo must be active on the site; the client lists the action's **name**; `claude mcp add --transport http <name> https://mcp.atlassian.com/forge/<appId>` connects Claude Code [S] ⚠ V2, V3 | [hello world Rovo MCP](https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/) |
| `action` module is declared under `modules.action`: `key`, `name`, `function`, `actionVerb` (`GET`, `CREATE`, `UPDATE`, `DELETE`, `TRIGGER`), `description`, `inputs`. Input types are `string`, `integer`, `number`, `boolean` only. The handler is `(payload, context)`; `context.accountId` is the invoking user; inputs are extracted by an LLM and must never be used for authorization; 5 MB data limit [S]. Agents triggered by automation rules do not invoke `CREATE`, `UPDATE`, `DELETE` or `TRIGGER` actions [S] | [action module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/) |
| `rovo:agent`: `name` at most 30 characters; `prompt` may be `resource:<resource-key>;<relative path>` (needs Forge CLI 10.6.0 or later); `conversationStarters`, `actions`, `skills`, `followUpPrompt` [S] | [rovo agent module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/) |
| KVS: key at most 500 characters, pattern letters, digits, `:` `.` `_` `-` `#` and spaces; value at most 240 KiB raw; object depth at most 31; quotas of 4,000 reads and 4,000 writes per minute per installation, counted in 10 KB units; 1,000 requests per second [S] | [KVS limits](https://developer.atlassian.com/platform/forge/limits-kvs-ce/) |
| KVS API: `import { kvs } from '@forge/kvs'`; `kvs.set(key, value, { ttl, keyPolicy: 'OVERRIDE' \| 'FAIL_IF_EXISTS' })`; `kvs.get`, `kvs.delete`; `kvs.query().where('key', WhereConditions.beginsWith(p)).limit(n).cursor(c).getMany()` returns `{ results: [{ key, value }], nextCursor? }`; only one `where`, only on `key`, only `beginsWith`; do not persist cursors [S] ⚠ V4 | [KVS API](https://developer.atlassian.com/platform/forge/storage-reference/kvs-api/), [query](https://developer.atlassian.com/platform/forge/storage-reference/kvs-api-query/) |
| KVS transactions: `kvs.transact().set(k, v, { ttl }).delete(k).execute()`; at most 25 operations and 4 MB; each key once; commit or roll back together [S] | [transactions](https://developer.atlassian.com/platform/forge/storage-reference/kvs-transactions/) |
| `avi:jira:updated:issue` payload has `eventType`, `selfGenerated`, `jiraEventTypeName`, `issue`, `atlassianId` (who caused it), `changelog` (items have `from`, `to`, and `fromString`/`toString` for `description` and `priority`), `associatedUsers`, `timestamp`. The inner names of `issue` and `changelog.items[]` are not documented there [S] ⚠ V9. Scope `read:jira-work` | [Jira events](https://developer.atlassian.com/platform/forge/events-reference/jira/) |
| Install link: deploy to production, Developer Console → Distribution → Edit → **Sharing** → copy the link. **Installing users must be admins of the site.** Apps with a license in the manifest, or submitted to Marketplace, cannot be shared by link. Permission changes need admin approval [S] | [distribute your apps](https://developer.atlassian.com/platform/forge/distribute-your-apps/) |
| Scheduled trigger: `scheduledTrigger` with `interval: hour`; the handler gets a request and a context with no user; respond `statusCode: 204` for success [S]. Other intervals were not on the page ⚠ | [scheduled trigger](https://developer.atlassian.com/platform/forge/function-reference/scheduled-trigger/) |
| `@forge/bridge`: `view.getContext()` returns `accountId`, `cloudId`, `extension`, `moduleKey`, `siteUrl`, `timezone`, `theme`, `locale`; `view.theme.enable()` applies Atlassian design tokens; `view.refresh()` works for the issue panel; `view.close()` closes a modal [S] ⚠ V7 | [view](https://developer.atlassian.com/platform/forge/custom-ui-bridge/view/) |
| `jira:issuePanel` with Custom UI: `resource`, `resolver.function`, `title`, `icon`; omit `viewportSize` for automatic resizing; `render: native` is UI Kit only. The panel is shown above the Activity panel; **only users with permission to edit the issue see the configured button**; new issue view only [S] | [issue panel](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/) |
| Limits: 25 s default function timeout, 55 s for actions, 900 s async; 5 MB payload; 100 egress requests and 100 log lines per runtime-minute; manifest at most 200 KB. Jira REST has no conditional update (JRACLOUD-26005). Codegeist rules and criteria [S] | `codegeist-final-answer.md` (rules and platform facts) |

---

## 4. Components

| Component | Forge module (manifest key) | Code | Responsibility |
|---|---|---|---|
| Issue panel | `jira:issuePanel` (`redline-issue-panel`) | `static/panel` | The review UI: proposal cards, diff, merge, reject, revert, History tab |
| Home page | `jira:globalPage` (`redline-home`) | `static/panel` (same bundle, route by `moduleKey`) | Onboarding, project picker, sample flow, open proposals |
| Project settings | `jira:projectSettingsPage` (`redline-project-settings`) | `static/settings` | Policy, safety net, backfill, export, purge, diagnostics |
| Resolver | `function` `resolver` | `src/resolvers` | One entry point for all UI calls. Validates input with zod, authorizes, calls the core, returns `ApiResult` |
| Rovo agent | `rovo:agent` `redline-assistant` | `agent/prompts/redline-agent.txt` | Conversation front door. Uses the five actions |
| Rovo actions | `action` x5 | `src/rovo/tools.ts` | The five tools. The same functions back the agent and the MCP module |
| MCP module | `rovo:mcp` `redline-mcp` | manifest only | Exposes the five actions to outside clients |
| Update trigger | `trigger` `redline-issue-updated` | `src/triggers/on-issue-updated.ts` | Safety net: record a version, flag damage |
| Scan | `scheduledTrigger` `redline-hourly-scan` | `src/triggers/scheduled-scan.ts` | Safety net: reconcile, scan protected issues, purge expired data |
| Core service | n/a | `src/core/service` | propose, view, merge, reject, withdraw, revert, restore, sample |
| Core ADF | n/a | `src/core/adf` | blocks, plain text, resolve, apply, Markdown, diff, preserve, risk, patches |
| Core safety | n/a | `src/core/safety` | versions, damage rules, scan, reconcile |
| Adapters | n/a | `src/adapters` | `ForgeJira`, `ForgeKvsStore`, `SystemClock`, `UlidIdGen` |
| Test support | n/a | `test/support` | `MemoryStore`, `FakeJira`, fixtures loader |
| Benchmark | n/a | `bench/` | Seed, control run, Redline run, results |

---

## 5. Ports (the contract between core and the world)

```ts
// src/core/ports.ts
import type { AdfDoc, FieldName } from './types';

export interface IssueSnapshot {
  id: string; key: string; projectKey: string;
  updated: string;                     // Jira fields.updated, read time (T0)
  summary: string; description: AdfDoc | null; labels: string[]; priority: string | null;
  attachmentCount: number;
}
export type FieldWrite = {
  description?: AdfDoc | null; summary?: string; priority?: string;
  labelsAdd?: string[]; labelsRemove?: string[];
};
export interface ChangelogEntry { id: string; created: string; authorAccountId: string | null; fields: string[]; toStrings?: Record<string, string> }

export interface JiraClient {
  getIssue(key: string, fields?: FieldName[]): Promise<IssueSnapshot>;   // ISSUE_NOT_FOUND on 404 or 403
  getUpdated(key: string): Promise<string>;                              // fields=updated only
  putFields(key: string, w: FieldWrite): Promise<void>;                  // JIRA_WRITE_FAILED
  getChangelogSince(key: string, sinceIso: string): Promise<ChangelogEntry[]>;
  getPermissions(key: string): Promise<{ browse: boolean; edit: boolean }>;
  getProjectPermissions(projectKey: string): Promise<{ browse: boolean; admin: boolean; create: boolean }>;
  searchIssues(jql: string, o: { limit: number; pageToken?: string }): Promise<{ issues: IssueSnapshot[]; nextPageToken?: string }>;
  createIssue(projectKey: string, i: { summary: string; description: AdfDoc; labels?: string[] }): Promise<{ id: string; key: string }>;
  listCreatableProjects(): Promise<{ key: string; name: string }[]>;
  getUser(accountId: string): Promise<{ accountId: string; displayName: string; kind: 'person' | 'app' | 'unknown' }>;
}
export interface JiraPort { asUser(): JiraClient; asApp(): JiraClient }

export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown, o?: { ttlSeconds?: number }): Promise<void>;
  putIfAbsent(key: string, value: unknown, o?: { ttlSeconds?: number }): Promise<boolean>;   // FAIL_IF_EXISTS
  delete(key: string): Promise<void>;
  list<T>(prefix: string, o?: { limit?: number; cursor?: string }): Promise<{ items: { key: string; value: T }[]; nextCursor?: string }>;
  transact(ops: Array<{ op: 'set'; key: string; value: unknown; ttlSeconds?: number } | { op: 'delete'; key: string }>): Promise<void>; // 25 ops, 4 MB
}
export interface Clock { now(): Date }
export interface IdGen { ulid(): string }               // 26 Crockford base32 characters, time-sortable
export interface Logger { info(o: Record<string, unknown>): void; error(o: Record<string, unknown>): void }
export interface Deps { jira: JiraPort; store: Store; clock: Clock; ids: IdGen; log: Logger; features: Features }
```

`ForgeJira.asUser()` wraps `api.asUser().requestJira(route\`...\`)`; `asApp()` wraps `api.asApp().requestJira(...)`. The core never sees `@forge/api`. `ForgeKvsStore.putIfAbsent` wraps `kvs.set(..., { keyPolicy: 'FAIL_IF_EXISTS' })` and turns the "already exists" error into `false` ⚠ V4. `MemoryStore` honours TTLs with the injected `Clock`.

---

## 6. Dependency rules (enforced by ESLint `no-restricted-imports`)

| Layer | May import | Must not import |
|---|---|---|
| `src/core/**` | other `src/core/**`, `zod`, `diff`, `node-diff3`, `markdown-it`, `node:crypto` | `@forge/*`, `src/adapters`, `src/resolvers`, `src/rovo`, `src/triggers`, `static/**`, `test/**` |
| `src/adapters/**` | `src/core/**`, `@forge/api`, `@forge/kvs`, `ulid` | resolvers, rovo, triggers |
| `src/resolvers/**`, `src/rovo/**`, `src/triggers/**` | `src/core/**`, `src/adapters/**`, `@forge/resolver` | `static/**` |
| `static/**` | `@forge/bridge`, React, Atlaskit, type-only imports from `src/core/api.ts` and `src/core/types.ts` | any runtime import from `src/core/**` (no hashing, diffing or Jira logic in the browser) |
| `test/**`, `bench/**` | everything under `src/core/**` and `src/adapters/**`; `bench/` may import `test/support` | `@forge/*` (use the memory adapters) |

`node:crypto` is allowed in core because hashing is deterministic. `Date.now()`, `new Date()` without an argument, `Math.random()` and `crypto.randomUUID()` are banned in core by an ESLint rule; time and ids come from `Clock` and `IdGen`.

---

## 7. Key sequences

### 7.1 Propose (agent, Rovo or panel sample)

```
caller ──► action handler (context.accountId = invoking user)
   zod-validate input → ProposeInput; via = 'rovo' | 'mcp' | 'panel'   (set by the adapter)
   service.propose(deps, actor, via, input):
      1. if requestId: store.putIfAbsent(req:{requestId}, {state:'claimed', inputHash}, ttl 24 h)
            exists + done + same inputHash  → return stored result (idempotent: true)
            exists + done + other inputHash → REQUEST_ID_REUSED
            exists + claimed                → RATE_LIMITED (same request in flight)
      2. issue = jira.asUser().getIssue(key)        → ISSUE_NOT_FOUND
      3. caps: open proposals on the issue ≤ 25, changesets ≤ 100                → RATE_LIMITED
      4. fields = FieldSet from issue; baseTokens = tokens of the touched fields
         if input.baseTokens differs → note "issue changed since you read it" in the response
      5. resolve + apply every op, in order, in memory      → ANCHOR_*, SPANS_*, UNSUPPORTED_*, BLOCK_CHANGED
      6. preserve-check, risk tier, summary line; serialized size ≤ 200,000 bytes   → FIELD_TOO_LARGE
      7. supersede older open proposals of the same agent + person whose targets are covered
      8. store.transact([set cs:{issueId}:{id}, set q:{projectKey}:proposed:{id}, ...superseded updates])
      9. req ← {state:'done', result}; metrics
     10. if policy auto_merge_low and tier low and allowSelfMerge and user can edit → merge(actor, auto: true)
   ◄── {changesetId, status, riskTier, riskReasons, summary, idempotent, autoMerged, nextStep}
   Nothing was written to Jira (unless step 10).
```

### 7.2 Review and merge (panel)

```
panel ──invoke('getChangeset')──► resolver: authorize (asUser getIssue) → service.view()
   view(): cur = getIssue; plan = planMerge(cur.fields, cs.ops)    // re-resolve every op on CURRENT content
           returns tokens, flags {stale, conflict, interleaved}, opStates, diff, preserve, risk, actions
panel renders the diff. Reviewer clicks Merge:
panel ──invoke('mergeChangeset', {changesetId, expectedCurrentTokens, expectedResultTokens, partial})──►
   service.merge()  → the eight-step write protocol (section 8)
◄── {changeset, mergedFields, partial, skipped, verification}      or an ApiError (STALE_VIEW → panel reloads the diff)
```

### 7.3 Revert

```
panel ──getChangeset (status merged)──► view.revertPreview = planRevert(cur, cs.merge.patches)
reviewer confirms ──revertChangeset {changesetId, expectedCurrentTokens, expectedResultTokens, resolutions?}──►
   same write protocol, with the revert plan as the "result"; status → reverted; ver record source 'redline-revert'
```

### 7.4 Safety net: event to damage flag

```
Jira ──avi:jira:updated:issue──► on-issue-updated(event)
   id = event.issue.id;  if !store.get(prot:{id}) → return          // only protected issues
   if event.selfGenerated, or lock:{id} exists, or lastwrite:{id}.status == 'pending' → return
   cur = jira.asApp().getIssue(key)  → tokens
   if lastwrite:{id}.expectedTokens equals tokens → return          // our own finished write
   last = store.get(vlast:{id});  if tokens equal last.tokens → return
   store snap:{token} for each changed field; write ver:{id}:{ulid} (source 'event', actor from event.atlassianId)
   damage = preserve-check(prev description → cur description); if damage → set dmg:{id}, version.damage
   metrics; log one line
```

### 7.5 Restore

```
History tab ──restoreVersion {issueKey, versionId, expectedCurrentTokens}──► same write protocol
   result = the field values of that version (snapshots); recorded as a changeset via 'safety-net', status merged
   so a restore can itself be reverted
```

### 7.6 Sample flow (judge path)

```
home page ──getHomeState──► project list (creatable) + open proposals
click "Create sample issue and proposal" ──createSample {projectKey}──►
   jira.asUser().createIssue(sample ADF description with heading, ordered list, table, panel, code block, mention of the user)
   then service.propose(...) with the three sample ops (see ux-flows.md, section 9)
click "Simulate colleague edit" ──createSample {issueKey, scenario:'rebase'|'conflict'}──►
   applies one anchored edit through the same engine, recorded as a changeset (agentName 'Simulated colleague', merged in one step)
```

---

## 8. The write protocol (merge, revert, restore)

Jira cannot do compare-and-swap [S], so Redline narrows the race to roughly one round trip and detects what slips through.

```
write(kind, changesetId, actor, expected):
  1. authorize: asUser getPermissions(key).edit, else PERMISSION_DENIED; policy checks (SELF_MERGE_BLOCKED)
  2. lock: store.putIfAbsent(lock:{issueId}, {holder, at}, ttl 90 s)     → RATE_LIMITED if held
     (try/finally: always release by delete)
  3. read: cur = asUser getIssue(key); T0 = cur.updated; tokens(cur)
     if tokens differ from expectedCurrentTokens                          → STALE_VIEW
  4. plan: merge → planMerge(cur, ops); revert → planRevert(cur, patches); restore → snapshot fields
     conflicts and not partial                                            → CONFLICT
     result tokens differ from expectedResultTokens                       → STALE_VIEW
     assert untouched-block invariant                                     → PRESERVE_VIOLATION (bug)
     nothing to change                                                    → ALREADY_APPLIED
  5. intent: store.set(lastwrite:{issueId}, {kind, changesetId, expectedTokens, status:'pending', startedAt}, ttl 1 h)
  6. pre-write check: asUser getUpdated(key) must equal T0               → else delete lastwrite, INTERLEAVED
  7. write: asUser putFields(key, onlyTheTouchedFields)                    → 4xx: status failed, delete lastwrite, JIRA_WRITE_FAILED
  8. verify: back = asUser getIssue(key); compare tokens(back) to expected result tokens
        equal → exact. Description differs only by Jira normalization (same block text, same counts) → normalizedByJira
        otherwise → verification.ok = false (warn, offer revert)
     changelog window: entries since T0 touching the written fields; more than one → flags.interleaved = true
  9. finalize: store.transact([set cs, delete q, set ver (protected issues), set vlast, set snap...]) ;
     store.set(lastwrite, {status:'done', finishedAt}, ttl 1 h); metrics; release lock
```

**Failure table.**

| Where it fails | What is left behind | Recovery |
|---|---|---|
| Before step 2 | Nothing | Caller retries |
| Lock held (step 2) | Nothing | `RATE_LIMITED` with `retryAfterSec` |
| `STALE_VIEW`, `CONFLICT`, `ALREADY_APPLIED`, `INTERLEAVED` (steps 3–6) | Nothing written. Lock released. `lastwrite` deleted | Panel reloads the diff; user decides again |
| Jira refuses the write (step 7, 4xx) | Nothing written | Status `failed` with `failure` set; merge can be retried |
| Network error or timeout on the write (step 7) | Unknown | Read back: if tokens equal the expected result, continue as success; otherwise `failed` |
| Function dies after the write, before finalize | Jira written; changeset still `proposed`; `lastwrite.pending` | Reconcile (below) |
| Another edit landed inside the window (step 8) | Jira written | `flags.interleaved = true`; the panel says so and offers Revert; the competing edit's text is shown from the changelog when available (plain text, no formatting) ⚠ V6 |
| Jira stored something different from what was sent (step 8) | Jira written | `verification.ok = false`; warning; Revert offered |
| KVS write fails at finalize | Jira written | Reconcile |

**Reconcile.** `getChangeset`, `getIssueState` and the hourly scan call `reconcile(issueId)` when `lastwrite.status == 'pending'`, older than 120 seconds and the lock is gone. It reads the issue: if the tokens equal `lastwrite.expectedTokens`, it finalizes the changeset as `merged` with `merge.recovered: true`; otherwise it deletes the intent and leaves the changeset `proposed`.

**Self-write detection.** The update handler skips an event when `selfGenerated` is true, when `lock:{issueId}` exists, when `lastwrite.status` is `pending`, or when `lastwrite.expectedTokens` equals the current tokens. Redline's own approved changes (for example a high-risk `delete_block`) are therefore never flagged as damage.

---

## 9. Identity and authorization

| Operation | Jira identity | Check | Who can call |
|---|---|---|---|
| `propose_changes`, `read_issue_for_edit`, `get_changeset`, `list_changesets` | `asUser` | `getIssue` succeeds (Browse). `404` and `403` both return `ISSUE_NOT_FOUND` | Any user the platform authenticates. A user who can only browse may *suggest*; a user who can edit reviews |
| `withdraw_changeset`, `withdrawChangeset` | `asUser` | The caller is `proposedBy.accountId` | The proposer |
| `getChangeset`, `listChangesets`, `getIssueState`, `listVersions`, `getVersionDiff` | `asUser` | `getIssue` succeeds. Redline never returns a KVS record without this check, because KVS is app-wide and not per-issue | Panel users |
| `mergeChangeset`, `revertChangeset`, `restoreVersion`, `rejectChangeset`, `protectIssue`, `unprotectIssue`, `dismissDamage`, `proposeFromPanel` | `asUser` | `getPermissions(key).edit`; Jira enforces it again on the write | Editors |
| `createSample` | `asUser` | project create permission, or edit for scenarios | Editors |
| `getSettings` | `asUser` | project browse | Panel users |
| `saveSettings`, `exportHistory`, `purgeData`, `getDiagnostics`, `scanNow` (project) | `asUser` | `getProjectPermissions(projectKey).admin` | Project admins |
| Update handler, hourly scan | `asApp` (reads only) | none (no user) | The platform |

**Rules.** Redline never writes with `asApp`. Inputs extracted by an LLM (`issueKey`, `changesetId` in a Rovo call) are never trusted for authorization: identity is `context.accountId`, and authorization is the Jira call made as that user [S]. When both a platform-supplied `context.issueKey` and the `issueKey` input exist, the platform value wins. `via` is derived from which adapter ran; `agentName` is self-declared text and is only displayed.

---

## 10. Budgets per operation

| Operation | Jira REST calls | KVS operations | Notes |
|---|---|---|---|
| `propose_changes` | 1 (`getIssue`) | about 8 to 12 | Plus the merge cost if auto-merged |
| `getChangeset` (open) | 1 | 1 to 2 | Diff computed live |
| `mergeChangeset` | 6 to 7 (permissions, read, `updated`, write, read back, changelog) | about 10 to 14 | Well under the 25 s timeout |
| `revertChangeset`, `restoreVersion` | 6 to 7 | about 10 to 14 | |
| Update event | 1 (`getIssue`, `asApp`) | 3 to 6 | Skipped for unprotected issues after one `get` |
| Hourly scan | 1 search page per 40 issues | about 6 per changed issue | Bounded by `SCAN_BATCH` |
| `createSample` | 3 to 5 | about 10 | |

Quotas to remember [S]: 4,000 KVS reads and 4,000 writes per minute per installation in 10 KB units. A 100 KB snapshot write counts as 10 units, so the scan must stay bounded.

---

## 11. Errors and observability

- Every core function throws `RedlineError(code, message, { hint, retryable, details })` (class in `src/core/errors.ts`). Adapters convert it to `ApiResult`. Unknown exceptions become a generic internal error with no content, and are logged with the operation name.
- The code table is in `data-model.md`. The same codes are used by the panel, the tools and the logs.
- **Logging.** At most one line per request: `{op, issue, cs, code, ms}`. No issue content, no names, no rationale. Stay under 100 lines per runtime-minute [S].
- **Metrics.** `metrics:{yyyymmdd}` counters are best effort (read, add, write). They feed `getDiagnostics`.
- **Diagnostics.** `getDiagnostics` runs three self-checks: a KVS write/read/delete, a Jira `getIssue` as the user, and a permissions probe. It also shows the time of the last update event and the last scan, which is how spike W3 and the clean-site rehearsal are verified.

---

## 12. Feature flags and Lite

`src/core/features.ts` exports a constant object. The resolver returns it in `getIssueState` so the UI hides what is off.

| Flag | Full | Lite |
|---|---|---|
| `safetyNet` (events, scan, History tab, restore) | on | off |
| `partialMerge` | on | off |
| `autoMerge` | on | off |
| `reviewQueue` (home page open-proposals list) | on | off |
| `versionsUi` | on | off |
| `settingsPage` | on | off (defaults apply) |
| `exportPurge` | on | off |
| `sample`, `homePage`, Rovo agent, MCP, panel review, revert | on | on |

Lite is selected on Sat 5 Dec if the checkpoint fails, or from day one if capacity is under about 26 hours a week (`roadmap.md`, section 3).

---

## 13. Decision log

| # | Decision | Why | Cost, and when to revisit |
|---|---|---|---|
| D1 | **Custom UI**, not UI Kit, for the panel | The redline diff is the hero of the video; UI Kit may not render strikethrough and underline well. W6 can still change this | Atlaskit and Vite build setup (V11). Fallback: in-house components |
| D2 | One npm package, one core | Solo build; tests run with plain Node | None |
| D3 | The five `action` modules back both the Rovo agent and `rovo:mcp` | The MCP module's `tools` are action keys [S] | Inputs are primitives only, so `changes` travels as the string `changesJson` |
| D4 | Action key = action name = MCP tool name, snake_case | The client shows the action's name [S]; snake_case is valid for both | V3 confirms in W2 |
| D5 | Revert uses **block patches**, not inverse ops | Independent of op type; the same patches draw the diff | Word-level 3-way fallback is limited to text-only blocks |
| D6 | **Per-field tokens** and WYSIWYG merge | A global `updated` timestamp changes on any edit and causes false conflicts | Four hashes per read |
| D7 | Merges, reverts and restores run `asUser`; safety-net reads run `asApp` | Jira's history shows the real reviewer; no privilege escalation | First-use consent flow (V5) |
| D8 | KVS, not Forge SQL | Simple key access, no schema migrations, `ttl` and `FAIL_IF_EXISTS` give locks and idempotency | List-by-issue reads all changesets of an issue (at most 100). Add an index if that grows |
| D9 | ADF as JSON strings inside KVS records | Object depth limit of 31 [S] | Parse on read |
| D10 | No LLM, no egress | Deterministic tests, "runs on Atlassian" posture | Nothing smart about what to propose; that is the agent's job |
| D11 | Safety net detects and restores; it does not prevent | Forge cannot intercept native or Atlassian-MCP edits [S] | Say so everywhere |
| D12 | Ops apply sequentially | What a person expects from an ordered list | A later `find` must exist after the earlier ops |
| D13 | `via` is set by the adapter; `agentName` is self-declared | An outside client can claim any name | UI labels them differently |
| D14 | Proposing needs Browse only; reviewing needs Edit | "Suggesting mode": commenters may suggest, editors decide | The panel is only visible to editors [S], so suggesters see results in Rovo or via `get_changeset` |
| D15 | Locks use `putIfAbsent` with a 90 s TTL, not transactions | `FAIL_IF_EXISTS` plus `ttl` is documented [S] | Confirm expiry behaviour (V4) |

---

## 14. Not built, on purpose

- A merge tool for agents. A policy engine, kill switch or per-tool allow list (neighbours do approvals; Redline does diff, merge and undo).
- Real-time collaboration, cursors or comments on a diff.
- Cross-project analytics.
- Any model call.
- Pagination beyond what the demo needs: history lists read at most 100 changesets per issue.
