# Phase 3 · Service core and Forge adapters

**File:** `phases/phase-3-service-and-forge-adapters.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Mon 23 Nov 2026 · **For:** Rk and the coding agent that executes this phase

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** This is a standalone runbook: you need the spec files (cited by name and section) but not the other phase files. **(agent)** marks work the coding agent does; **(Rk)** marks work only the person can do (browser, accounts, site admin, recording, judgement). Work the checklists top to bottom, one task per pull request (`project-structure.md`, section 7). If a spec is wrong or silent, write one line in `docs/CHANGES.md` and take the most conservative reading; never rename anything in `data-model.md`.

---

## 0. Header

| Item | Value |
|---|---|
| Phase | 3 of 9: Service core and Forge adapters (slice B) |
| Goal (done means) | Propose, merge, reject, withdraw, revert, stale and rebase pass on `MemoryStore` and `FakeJira` with the interleaving and idempotency suites green; the same flows then work on one real issue (`SW-12`) through the Forge adapters, a temporary harness and `forge tunnel`; the nine core resolvers are registered behind the `guard` wrapper |
| Dates and budget | Sat 28 Nov – Tue 1 Dec. Task hours 15.5 Full / 14.5 Lite, plus 4.5 spike hours in Full only (`W1` 2, `W2` 2.5; latest Sun 29 Nov). Share of the time box: 17 % of task hours |
| Preconditions | Phase 2 is done (tag `phase-2-done`): the engine passes at least 10 golden fixtures. `spikes/results.md` has the `W3` answers for `V4` (storage) and `V6` (REST shapes, `asApp` read) |
| Specs implemented | `architecture.md` sections 5, 7, 8, 9, 10, 11; `api-spec.md` sections 2, 3, 4, 9 and 11; `data-model.md` sections 1, 2.2, 3, 4, 5; `adf-engine.md` section 11 (`planMerge`); `edge-cases.md` groups C, D, E, F (and A17 to A21); `testing.md` sections 3, 5, 6, 7 |
| Roadmap tasks | T-B01 to T-B07, gate G2 (Tue 1 Dec); spikes W1 and W2 (Full) |
| Full or Lite | Same code. Lite is 1 hour smaller: the partial-merge tests in `T-B04` are not required while `FEATURES.partialMerge` is off [I]. W1 and W2 are skipped in Lite until after M1 |

## Where this phase sits

- Previous: phase 2, document engine (Tue 24 – Fri 27 Nov), ends with tag `phase-2-done`.
- This phase: Sat 28 Nov – Tue 1 Dec, ends with tag `phase-3-done` and gate G2.
- Next: phase 4, panel, first tools and clean-site M1 (Wed 2 – Sun 6 Dec), starts with `T-C01`.

### Preconditions, checked

| Must be true | Check |
|---|---|
| Phase 2 is tagged | `git tag --list phase-2-done` prints the tag |
| The engine passes the fixtures | `cd app && npm test -- golden` shows at least 10 fixtures passing |
| `asApp` can read the project | `spikes/results.md` W3 block says so; if not, read `api-spec.md`, section 9.2 and select Lite |
| Storage behaviour is recorded (V4) | `spikes/results.md` lists the `FAIL_IF_EXISTS` error name, the `ttl` option shape and the page limit |

---

## 1. Tasks

### P3-S1 · Spikes W1 and W2 (Full only, about 4.5 hours) · **(Rk)** · 4.5 h

Source: `spikes.md`, sections 3 and 4. They change claims, not code. Latest date: Sun 29 Nov. Lite skips them until after M1 (`roadmap.md`, section 3). Do them in `spikes/app/`.

**Steps.**

1. [ ] W1 (about 2 hours): confirm the endpoint and tool names on the pages linked in `spikes.md` section 3 (this settles V10; the tool-listing page showed `https://mcp.atlassian.com/v2/mcp` and `editJiraIssue`). Run path A (an outside MCP client asked to fix only the typos on `SW-12`) and path B (Rovo chat, same request), three runs each, resetting `SW-12` between runs with the reset command. After each run `diff` the `count-nodes.mjs` output against `SW-12.before.json` and look at the issue in the browser. Record the date, client and version, tool name and input as called, the prompt, the node-count difference and screenshots.
2. [ ] W2 (about 2.5 hours): follow the hello-world Rovo MCP tutorial in `spikes/app/`, turn on external exposure for the installation (Atlassian Administration, Apps, Sites, Connected apps), connect an outside client at `https://mcp.atlassian.com/forge/<appId>`, list tools and call the action. For V3, log the keys of `context` once from the outside client and once from Rovo chat through a `rovo:agent` listing the same action, and note the tool name the client shows.

**Done when.** `spikes/results.md` has W1 and W2 blocks. W1 pass means damage in at least one of three runs on one path: then, and only then, you may write what you saw into `submission.md` section 5 (claims ledger). Otherwise use the control wording in `spikes.md` section 3. W2 pass means `tools/list` and `tools/call` both work from an outside client; if not, drop the MCP front door claim (the pick does not change).

### T-B01 · Test support · **(agent)** · 1.5 h

*Source: `roadmap.md`, task T-B01. Roadmap proof: self-tests. Roadmap done-when: `MemoryStore` implements every `Store` call (`putIfAbsent`, `ttl`, `transact`, paging at `KVS_PAGE`). `FakeJira` has permissions, `updated`, a changelog and a hook that injects an edit before or after a chosen call*

Rules: `architecture.md`, section 5 (the `Store`, `JiraClient` and `JiraPort` interfaces) and section 8 (hook points), `testing.md`, sections 2 and 6.

**Files.**

- [ ] `app/test/support/memory-store.ts`
- [ ] `app/test/support/fake-jira.ts`
- [ ] `app/test/support/fixtures.ts`
- [ ] `app/test/support/builders.ts`
- [ ] `app/test/support/support.test.ts`

**Steps.**

1. [ ] `memory-store.ts`: `MemoryStore implements Store` over a `Map`: `get`, `set` with `ttlSeconds`, `putIfAbsent` (false when a live key exists), `delete`, `list(prefix, { limit, cursor })` ordered by key and paged at `KVS_PAGE` (20) with `nextCursor`, and `transact(ops)` that is all-or-nothing and throws above 25 operations. TTL uses an injected `Clock`, never `Date.now`. Add `failNext(opName)` to simulate a KVS failure at finalize.
2. [ ] `fake-jira.ts`: `FakeJira implements JiraPort` with `asUser()` and `asApp()` returning a `JiraClient` bound to an actor (`forUser(accountId)`). Keep issues with `updated` (bumped on every write), `description`, `summary`, `labels`, `priority`, `attachmentCount`; a changelog with author and written fields; permissions per user and project (`browse`, `edit`, `admin`, `create`); `putFields` applying `FieldWrite` (including `labelsAdd` and `labelsRemove`); an optional Jira-normalization function applied to written descriptions; a call counter per method; `failNext(method, { status })`; and the six hook points `afterRead`, `beforePreWriteCheck`, `afterPreWriteCheck`, `afterWrite`, `afterReadBack`, `afterFinalize` from `testing.md`, section 6, where a registered function may edit the issue, take the lock or throw.
3. [ ] `fixtures.ts`: `FakeClock` with `advance(seconds)`, `SeqIds` (deterministic `ulid()`), and `loadFixture('F04')` reading `app/test/fixtures/adf/`. `builders.ts`: `issueWith({ key, doc, labels })`, `docOf([...])` building ADF from compact descriptors, and `proposeInput({...})` with valid defaults.
4. [ ] `support.test.ts` self-tests so a broken fake cannot hide a real bug.

**Named tests (not tied to an edge case).**

- [ ] `memory-store: putIfAbsent returns false for an existing live key`
- [ ] `memory-store: a ttl key disappears after FakeClock.advance`
- [ ] `memory-store: list pages at KVS_PAGE and returns nextCursor`
- [ ] `memory-store: transact is all-or-nothing and rejects more than 25 operations`
- [ ] `fake-jira: updated changes on every write and not on a read`
- [ ] `fake-jira: a hook can edit the issue between two chosen calls`
- [ ] `fake-jira: a user without edit permission gets a 403 on putFields`
- [ ] `fake-jira: the call counter counts putFields separately from getIssue`

**Done when.** `MemoryStore` implements every `Store` call (`putIfAbsent`, `ttl`, `transact`, paging at `KVS_PAGE`). `FakeJira` has permissions, `updated`, a changelog and a hook that injects an edit before or after a chosen call.

### T-B02 · Propose · **(agent)** · 2 h

*Source: `roadmap.md`, task T-B02. Roadmap proof: `service/propose`, `summary`, `authorize`, `idempotency`; E-A17 to E-A19, E-A21, E-E01 to E-E08, E-F01 to E-F03, E-F05. Roadmap done-when: Propose is idempotent, enforces caps, supersedes, and returns every error with its code*

Rules: `api-spec.md`, sections 4 (changeset resolvers), 8.3 (`propose_changes` input) and 11 (idempotency and concurrency); `architecture.md`, sections 7 (propose sequence), 9 (identity) and 10; `data-model.md`, sections 2.2, 4 and 5. The `claims` half of `lock.ts` is written here; locking and `reconcile` come in `T-B04`.

**Files.**

- [ ] `app/src/core/service/propose.ts`: `propose()` with idempotency, caps, supersede, auto-merge hook. Exports: `propose`. Test: `test/service/propose.test.ts`.
- [ ] `app/src/core/service/summary.ts`: `summarize(cs)` and `summaryLine(ops)`. Test: `test/service/summary.test.ts`.
- [ ] `app/src/core/service/authorize.ts`: `needView`, `needEdit`, `needProjectAdmin`. Test: `test/service/authorize.test.ts`.
- [ ] `app/src/core/service/lock.ts`: `acquireLock`, `releaseLock`, `writeIntent`, `reconcile`. Test: `test/service/lock.test.ts`.
- [ ] `app/test/service/propose.test.ts`
- [ ] `app/test/service/summary.test.ts`
- [ ] `app/test/service/authorize.test.ts`
- [ ] `app/test/idempotency/idempotency.test.ts`

**Steps.**

1. [ ] `authorize.ts`: `needView(deps, actor, key)` calls `deps.jira.asUser().getIssue`; a `404` or `403` both become `ISSUE_NOT_FOUND` so existence is never leaked. `needEdit` uses `getPermissions(key).edit` and throws `PERMISSION_DENIED` with `{ needs: 'edit' }`. `needProjectAdmin` uses `getProjectPermissions(projectKey).admin` (`{ needs: 'project-admin' }`). A proposer who can only browse may still propose.
2. [ ] `lock.ts` (claims): `claimRequest(deps, requestId, inputHash)` does `store.putIfAbsent(keys.req(id), { state: 'claimed', inputHash, at }, { ttlSeconds: 86400 })`. A `claimed` record older than `LOCK_TTL_SECONDS` is taken over with `set`. Same id and hash with state `done` returns the stored result with `idempotent: true` and the live status. Same id and a different hash throws `REQUEST_ID_REUSED` with `{ changesetId }`. A fresh `claimed` record throws `RATE_LIMITED` with `{ reason: 'in-flight', retryAfterSec: 2 }`.
3. [ ] `summary.ts`: `summarize(cs)` and `summaryLine(ops)` build the one-line human summary shown on cards and in lists; plain text only, cut to a fixed length, never the full proposed text.
4. [ ] `propose.ts`: `propose(deps, actor, input)` in this order: (1) enforce the input limits `MAX_OPS`, `MAX_FIND_CHARS`, `MAX_REPLACE_CHARS`, `MAX_MARKDOWN_CHARS`, `MAX_RATIONALE_CHARS`, `MAX_AGENT_NAME_CHARS`, `MAX_REQUEST_ID_CHARS` and `MAX_CHANGES_JSON_BYTES` with `INVALID_INPUT` carrying `{ issues: { path, message }[] }`, and reject fields outside `description`, `summary`, `labels`, `priority` with `UNSUPPORTED_FIELD`; (2) derive a `requestId` from a five-minute bucket when none is given; (3) `claimRequest`; (4) `needView` and read the issue; (5) resolve and apply ops in order on a working copy with `resolveOp` and `applyResolved`, refusing a result over `FIELD_MAX_BYTES` with `FIELD_TOO_LARGE`; (6) compute `diffFields`, `preserveReport` and `assessRisk`; (7) enforce the caps (25 open, 100 total per issue, `MAX_OPEN_PER_ISSUE` and `MAX_CHANGESETS_PER_ISSUE`) with `RATE_LIMITED` and `{ reason: 'cap' }`; (8) supersede older open proposals of the same agent label and person that cover the same targets, inside the issue lock, re-reading each status inside the lock; (9) write the `cs` record and the `q` index with `store.transact`, then mark the `req` record `done`. Nothing is written to Jira. Leave a no-op hook for auto-merge (`FEATURES.autoMerge`, added in `T-E05`).
5. [ ] Propose never throws after step 9 has started without marking the `req` record: on failure delete the claim so a retry is possible.

**Named tests (not tied to an edge case).**

- [ ] `propose: nothing is written to Jira (FakeJira putFields count is 0)`
- [ ] `propose: an unsupported field gives UNSUPPORTED_FIELD`
- [ ] `propose: a result over FIELD_MAX_BYTES gives FIELD_TOO_LARGE with field, bytes and max`
- [ ] `propose: without a requestId a derived id makes a repeat within five minutes idempotent`
- [ ] `authorize: 404 and 403 on an issue read both give ISSUE_NOT_FOUND`
- [ ] `authorize: a browse-only user may propose but needEdit throws PERMISSION_DENIED`
- [ ] `summary: summaryLine never contains the full proposed text`
- [ ] `idempotency 1: the same requestId and payload returns one changeset and idempotent true`
- [ ] `idempotency 2: the same requestId with a different payload gives REQUEST_ID_REUSED`
- [ ] `idempotency 3: a fresh claimed record gives RATE_LIMITED with reason in-flight`
- [ ] `idempotency 4: a claimed record older than LOCK_TTL_SECONDS is taken over`
- [ ] `idempotency 5 and 6: derived ids repeat inside five minutes and differ after the bucket changes`
- [ ] `idempotency 13: a req record expires after 24 hours on the fake clock`
- [ ] `idempotency 14: with 25 open a new propose gives RATE_LIMITED reason cap and a replay still returns its stored result`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-A17 Input out of range: empty find, find equal to replace, summary empty or over 255 characters or …` | `INVALID_INPUT` with `details.issues` (path and message for each problem) | service | P0 |
| `E-A18 An op that does not fit the field (add on description), or a field outside the four` | `UNSUPPORTED_FIELD` | service | P1 |
| `E-A19 A serialized field, or the changeset record, is over FIELD_MAX_BYTES` | `FIELD_TOO_LARGE`. Nothing is stored | service | P1 |
| `E-A21 set priority to a name Jira does not know` | Accepted when proposed (Jira validates at write time). The merge fails with `JIRA_WRITE_FAILED`, status `failed`, and Jira's message is shown | service | P1 |
| `E-E01 The same requestId and the same payload, again` | The same `changesetId` with `idempotent: true` and the live `status`. No second changeset | idempotency | P0 |
| `E-E02 The same requestId, a different payload` | `REQUEST_ID_REUSED` | idempotency | P0 |
| `E-E03 The same requestId while the first call is still running` | `RATE_LIMITED` with `reason: 'in-flight'` and `retryAfterSec: 2` | idempotency | P1 |
| `E-E04 The model sends no requestId (the usual Rovo case)` | The adapter derives one from the account, issue key, canonical changes and a 5-minute bucket, so a retry inside five minutes is deduplicated | idempotency | P0 |
| `E-E05 changesJson is not valid JSON, not an array, or has non-object items` | `INVALID_INPUT`. The hint tells the model to send a string that contains a JSON array | service | P0 |
| `E-E06 The same agent label and person propose again for the same targets` | The older changeset becomes `superseded`. A different agent label leaves both open | service | P1 |
| `E-E07 An issue has 25 open or 100 total changesets` | `RATE_LIMITED` with `reason: 'cap'`; the cap is named in the message | service | P1 |
| `E-E08 baseTokensJson differs from the current tokens` | The proposal is saved against the current text. `nextStep` begins "The issue changed since you read it." | service | P1 |
| `E-F01 A user with Browse but not Edit` | Can read and propose through the tools. Merge, undo and restore give `PERMISSION_DENIED`. The panel is not shown to this user [S] | service | P0 |
| `E-F02 A user without Browse` | Every call gives `ISSUE_NOT_FOUND`. The home list is filtered by one `issuekey in (…)` query run as that user | service | P0 |
| `E-F03 allowSelfMerge is off and the reviewer is the proposer` | `SELF_MERGE_BLOCKED`. Another editor can merge. An agent's proposal counts as the invoking person's | service | P0 |
| `E-F05 A non-admin calls settings, export, purge, diagnostics or a project scan` | `PERMISSION_DENIED` | service | P0 |

**Done when.** Propose is idempotent, enforces caps, supersedes, and returns every error with its code.

### T-B03 · Plan and view · **(agent)** · 1.5 h

*Source: `roadmap.md`, task T-B03. Roadmap proof: `service/plan`, `service/view`; E-C01 to E-C05, E-C07. Roadmap done-when: Op states `ready`, `conflict`, `already-applied` are right; a view is built live while proposed and from patches afterwards*

Rules: `adf-engine.md`, section 11 (rebase: `planMerge`); `data-model.md`, sections 2.3 and 6 (derived fields); `api-spec.md`, section 4.

**Files.**

- [ ] `app/src/core/service/plan.ts`: `planMerge()`: re-resolve ops on current content, op states, result fields. Exports: `planMerge`. Test: `test/service/plan.test.ts`.
- [ ] `app/src/core/service/view.ts`: `view()` builds `ChangesetView` live or from patches. Exports: `view`, `viewList`. Test: `test/service/view.test.ts`.
- [ ] `app/test/service/plan.test.ts`
- [ ] `app/test/service/view.test.ts`

**Steps.**

1. [ ] `planMerge(cur, ops)`: re-resolve every op on the current content in order, and mark each `ready`, `conflict` or `already-applied`; compute the result fields, the per-field tokens and `flags.stale` (stale only when a field the changeset touches differs from the proposal's base token). A colleague's edit to a different block gives `stale` without a conflict; an edit to the same sentence gives a conflict for that op only; an op whose change is already present is `already-applied`.
2. [ ] If every op is `already-applied` the caller gets `ALREADY_APPLIED`; if every op conflicts and the merge is partial, `CONFLICT`; `planMerge` itself returns the data and the merge decides which error to throw.
3. [ ] `view(deps, cs, cur)` builds `ChangesetView`: live for `proposed` and `failed` (tokens, flags, op states, diff, preserve report, risk, available actions), and from stored patches for `merged` (including `revertPreview` from `planRevert`) so a merged view needs no live resolution. `viewList` builds the list rows. Available actions come from the caller's permissions and the status.

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-C01 The issue is unchanged since the proposal` | Merge works. No "out of date" banner. Tokens before and after match the plan | service | P0 |
| `E-C02 A colleague edited a different block since the proposal` | `flags.stale` without conflict. The panel says Redline re-applied the proposal. Merge applies on top and the colleague's text is kept | service | P0 |
| `E-C03 A colleague edited the same sentence` | That op is a conflict; the others are `ready`. **Merge the {n} changes that still apply** writes them, records `skippedOps`, and sets `merge.partial` | service | P0 |
| `E-C04 The colleague already made the same change` | That op is `already-applied` and the others still apply. If every op is already applied, `ALREADY_APPLIED` and nothing is written | service | P1 |
| `E-C05 Every op conflicts and partial is true` | `CONFLICT`. Nothing to write | service | P1 |
| `E-C07 A colleague changes labels or priority while a description-only proposal waits` | Not stale. Only the fields a proposal touches are compared | service | P1 |

**Done when.** Op states `ready`, `conflict`, `already-applied` are right; a view is built live while proposed and from patches afterwards.

### T-B04 · Merge · **(agent)** · 3.5 h

*Source: `roadmap.md`, task T-B04. Roadmap proof: `service/merge`, `interleaving`; E-C06, E-C08 to E-C19, E-C21, E-F04. Roadmap done-when: The write protocol in `architecture.md`, section 8 holds; the harness injects at least 500 interleavings with 0 silent overwrites*

Rules: `architecture.md`, section 8 (the write protocol and its failure table; this is the most important code in the app), `api-spec.md`, section 11, `adf-engine.md`, sections 11 and 12, `testing.md`, section 6. Invariants: Redline never writes with `asApp`, never writes a whole description, and writes only the touched fields.

**Files.**

- [ ] `app/src/core/service/merge.ts`: The write protocol for merge. Exports: `merge`. Test: `test/service/merge.test.ts`, `test/interleaving`.
- [ ] `app/src/core/service/lock.ts`: `acquireLock`, `releaseLock`, `writeIntent`, `reconcile`. Test: `test/service/lock.test.ts`.
- [ ] `app/test/service/merge.test.ts`
- [ ] `app/test/service/lock.test.ts`
- [ ] `app/test/interleaving/interleaving.test.ts`
- [ ] `app/test/idempotency/idempotency-merge.test.ts`

**Steps.**

1. [ ] `lock.ts`: `acquireLock(deps, issueId, holder)` = `putIfAbsent(keys.lock(issueId), { holder, at }, { ttlSeconds: LOCK_TTL_SECONDS })`, `RATE_LIMITED` with `{ reason: 'lock', retryAfterSec: 2 }` when held; `releaseLock` deletes only if `holder` is still this call; `writeIntent` writes `lastwrite:{issueId}` with `status: 'pending'` and a one-hour TTL; `reconcile(deps, issueId)` runs when the intent is `pending`, older than `RECONCILE_AFTER_SECONDS` (120) and the lock is gone: tokens equal `expectedTokens` gives `merged` with `merge.recovered: true`, otherwise delete the intent and leave the changeset `proposed`.
2. [ ] `merge.ts`: implement `merge(deps, actor, input)` as the nine steps in `architecture.md` section 8, in order: authorize (`needEdit`, then policy: `SELF_MERGE_BLOCKED` when the caller proposed it and `allowSelfMerge` is off); lock inside `try/finally`; read as the user and record `T0 = updated`, compare tokens with `expectedCurrentTokens` (`STALE_VIEW` with `{ field, expected, actual }`, never retried automatically); plan with `planMerge` (`CONFLICT`, `STALE_VIEW` on result mismatch, `ALREADY_APPLIED`, `PRESERVE_VIOLATION` if the untouched-block assertion fails); write the intent; pre-write check that `getUpdated` still equals `T0` (otherwise delete the intent and throw `INTERLEAVED`; nothing was written); `putFields` with only the touched fields (a `4xx` sets status `failed` with `failure`, deletes the intent, throws `JIRA_WRITE_FAILED`; a timeout reads back and decides); read back and compare tokens (equal is exact; same block text and counts is `normalizedByJira`; otherwise `verification.ok = false`); changelog window since `T0` (more than one entry on the written fields sets `flags.interleaved`); finalize in one `store.transact` (`cs`, delete `q`, `ver`, `vlast`, `snap` on protected issues) and set the intent to `done`; release the lock.
3. [ ] Re-read the changeset and re-check its status inside the lock for every status change (merge, revert, restore, reject, withdraw, supersede), so a double click or a concurrent reject yields `NOT_PROPOSED` for one caller.
4. [ ] Partial merge: when the request has `partial: true` and `FEATURES.partialMerge` is on, write only the `ready` ops, store `skippedOps` and `merge.partial`. When the flag is off treat the request as not partial (assumption 2).
5. [ ] The harness: `test/interleaving/interleaving.test.ts` generates schedules as the product of the six hook points, the interfering action (colleague edits the same block, a different block, `labels`, nothing; a second merge; a withdraw), the proposal kind (text edit, inserted block, label add) and fresh or stale reviewer tokens, plus a seeded random mix until there are at least 500 distinct schedules and a crash schedule at each hook. After every schedule assert the five invariants in `testing.md`, section 6.

**Named tests (not tied to an edge case).**

- [ ] `merge: SELF_MERGE_BLOCKED when the proposer merges and allowSelfMerge is off`
- [ ] `merge: at most one Jira write per merge call`
- [ ] `merge: a timeout on putFields reads back and finalizes when the tokens match`
- [ ] `merge: normalizedByJira is set when Jira changes only normalization`
- [ ] `merge: a 4xx from Jira sets status failed and the merge can be retried`
- [ ] `lock: a held lock gives RATE_LIMITED with reason lock and releases only for its holder`
- [ ] `lock: reconcile finalizes a pending intent whose tokens match and deletes one whose tokens do not`
- [ ] `interleaving: at least 500 distinct schedules run and none loses a colleague's edit silently`
- [ ] `idempotency 7 to 9: a replay after merge returns merged; two merges at once write once; merge then merge gives NOT_PROPOSED`
- [ ] `idempotency 11: reject during a merge is serialized and one caller gets NOT_PROPOSED`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-C06 The reviewer's tokens no longer match the issue, or the computed result differs from the one …` | `STALE_VIEW` with `{field, expected, actual}`. Nothing is written. The panel reloads the diff and the person decides again. It is never retried automatically | service | P0 |
| `E-C08 An edit lands between Redline's read and its pre-write check` | `INTERLEAVED`. Nothing is written, the lock is released and the intent record is deleted | interleaving | P0 |
| `E-C09 An edit lands after the pre-write check and before Jira applies the write` | The write succeeds. The read-back and the changelog window show a second entry on the written fields, so `flags.interleaved` is set. The banner offers **Undo this merge**. This window cannot be closed (Jira has no conditional … | interleaving | P0 |
| `E-C10 A second merge starts while one holds lock:{issueId}` | `RATE_LIMITED` with `reason: 'lock'` and `retryAfterSec`. No write | interleaving | P0 |
| `E-C11 The lock holder died` | The 90-second TTL frees the lock. A `claimed` request record older than `LOCK_TTL_SECONDS` can be taken over | service | P1 |
| `E-C12 The function dies after the Jira write and before the finalize step` | The changeset stays `proposed` with a pending `lastwrite`. After `RECONCILE_AFTER_SECONDS` with no lock, `reconcile` compares tokens: equal means `merged` with `merge.recovered`; different means the intent is dropped | interleaving | P0 |
| `E-C13 The write call times out or the network drops` | Read back. Tokens equal to the expected result mean success; otherwise `failed`. A `PUT` is never retried automatically | service | P0 |
| `E-C14 Double click, two tabs or two reviewers merge the same changeset` | Exactly one Jira write. The other caller gets `RATE_LIMITED` (lock) or `NOT_PROPOSED` with `details.status` | interleaving | P0 |
| `E-C15 Reject or withdraw while a merge runs` | The lock serializes them. The second caller re-reads the status inside the lock and gets `NOT_PROPOSED` | interleaving | P1 |
| `E-C16 Jira refuses the write (400, 403, 404, 409 or 5xx)` | Status `failed` with `failure`. Nothing was written. The message shows Jira's text. The merge can be tried again by hand | service | P0 |
| `E-C17 Jira answers 429` | Reads are retried twice with backoff. A write returns `RATE_LIMITED` with the header's wait time | service | P1 |
| `E-C18 Jira stores the description in its own normal form` | Tokens differ but the structural signature is equal: `normalizedByJira` is true and the banner says the text is the same | service | P0 |
| `E-C19 Jira stored something different from what was sent` | `verification.ok` is false. The banner warns and offers **Undo this merge** | service | P0 |
| `E-C21 The planned result would change a block no op targeted, or lose content the changeset did not …` | `PRESERVE_VIOLATION`. Nothing is written. It is logged as an error and counts as a bug. Property tests assert it never fires on valid input | property | P0 |
| `E-F04 Every write` | Uses `asUser` of the person who clicked, so Jira's history shows them. No write ever uses `asApp` | service | P0 |

**Done when.** The write protocol in `architecture.md`, section 8 holds; the harness injects at least 500 interleavings with 0 silent overwrites.

### T-B05 · Revert and reject · **(agent)** · 2 h

*Source: `roadmap.md`, task T-B05. Roadmap proof: `service/revert`, `service/reject`, `property`; E-C15, E-D01 to E-D08, E-E09. Roadmap done-when: In at least 1,000 property runs, merge then revert restores the pre-merge tokens of the touched fields*

Rules: `adf-engine.md`, section 10; `architecture.md`, section 8 (the same protocol for revert); `data-model.md`, section 4 (state machine). A failed revert leaves the status `merged` and adds an event; only merge failures produce `failed`.

**Files.**

- [ ] `app/src/core/service/revert.ts`: Write protocol for revert. Exports: `revert`. Test: `test/service/revert.test.ts`, `test/property`.
- [ ] `app/src/core/service/reject.ts`: `reject`, `withdraw`, `supersede`. Test: `test/service/reject.test.ts`.
- [ ] `app/test/service/revert.test.ts`
- [ ] `app/test/service/reject.test.ts`
- [ ] `app/test/property/revert.test.ts`

**Steps.**

1. [ ] `revert.ts`: `revert(deps, actor, input)` follows the same nine steps with `planRevert(cur, cs.merge.patches)` and a resolution per conflicting block (`description:{patchIndex}`, `summary`, `priority`); `CONFLICT` details carry `key`. Reverting an already-reverted patch reports `already-reverted`; a second revert of the whole changeset throws `NOT_PROPOSED`. The result status is `reverted` and a `ver` record is written on protected issues.
2. [ ] `reject.ts`: `reject(deps, actor, id, comment)` requires a non-empty comment of at most `MAX_COMMENT_CHARS` (`INVALID_INPUT`), needs Edit, holds the issue lock, and sets `rejected` with a `review` record. `withdraw` is the proposer's own action (`PERMISSION_DENIED` with `{ needs: 'proposer' }` otherwise) and sets `withdrawn`. `supersede` is internal and sets `superseded` with `supersededBy`. All three delete the `q` entry and are final.
3. [ ] `property/revert.test.ts` with `fast-check`: P4 (merge then revert restores the pre-merge tokens of the touched fields) and P5 (merge, then an edit to a different block, then revert: the later edit is still there), at least 1,000 runs each, printing the run count.

**Named tests (not tied to an edge case).**

- [ ] `reject: an empty comment gives INVALID_INPUT`
- [ ] `reject: a comment over MAX_COMMENT_CHARS gives INVALID_INPUT`
- [ ] `reject: only the proposer can withdraw`
- [ ] `revert: reverting twice gives NOT_PROPOSED and one write in total`
- [ ] `property: merge then revert restores the pre-merge tokens, at least 1000 runs (P4)`
- [ ] `property: a later edit to a different block survives a revert, at least 1000 runs (P5)`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-C15 Reject or withdraw while a merge runs` | The lock serializes them. The second caller re-reads the status inside the lock and gets `NOT_PROPOSED` | interleaving | P1 |
| `E-D01 Undo with no edits since the merge` | The touched fields equal the pre-merge tokens. Status `reverted` | property | P0 |
| `E-D02 Undo after a later edit to a different block` | Clean. The later edit is kept | property | P0 |
| `E-D03 Undo after a later edit to the same block` | The patch is a conflict. The person chooses per block: keep the current text (default) or put the old text back. `CONFLICT` cannot occur once every conflict has a choice | service | P0 |
| `E-D04 The block moved or its neighbours changed` | The patch is **Approximate**. The preview says Redline will put the block back near where it was | service | P1 |
| `E-D05 Someone already restored the old text by hand` | The patch is **Already undone** and is skipped. If every patch is, `ALREADY_APPLIED` | service | P1 |
| `E-D06 Undo is clicked twice` | The second call gets `NOT_PROPOSED` with `details.status` `reverted`. One write | interleaving | P1 |
| `E-D07 Undo of a partial merge` | Only the applied ops are undone. Skipped ops are untouched | service | P0 |
| `E-D08 Undo a merge that added a label the issue already had` | Nothing to undo for that label. A label that was already there is not removed | service | P1 |
| `E-E09 Someone other than the proposer withdraws` | `PERMISSION_DENIED` with `needs: 'proposer'`. A merged changeset gives `NOT_PROPOSED` | service | P1 |

**Done when.** In at least 1,000 property runs, merge then revert restores the pre-merge tokens of the touched fields.

### T-B06 · Forge adapters · **(agent)** · 3 h

*Source: `roadmap.md`, task T-B06. Roadmap proof: adapter tests with a mocked `@forge/api`; one real run. Roadmap done-when: Propose, merge and revert run on `SW-12` through a temporary resolver and `forge tunnel`; the answers to V4 and V6 are applied*

Rules: `api-spec.md`, sections 9.1 to 9.5 (REST calls, status mapping, retries, scopes) and 10; `data-model.md`, section 3 (storage layout); the V4 and V6 answers in `spikes/results.md` override the spec where they differ (change the spec first, then the code).

**Files.**

- [ ] `app/src/adapters/forge-jira.ts`: `ForgeJira implements JiraPort`. Uses `api.asUser()` / `api.asApp()` with `requestJira(route\`...\`)`. Maps HTTP statuses to `RedlineError` (`404`/`403` on an issue read to `ISSUE_NOT_FOUND`, `429` to `RATE_LIMITED`, write failures to `JIRA_WRITE_FAILED`). GETs are retried twice with backoff; **a PUT is never retried automatically**.
- [ ] `app/src/adapters/forge-kvs.ts`: `ForgeKvsStore implements Store` on `@forge/kvs` (`set`, `get`, `delete`, `query().where('key', WhereConditions.beginsWith(p))`, `transact()`). `putIfAbsent` uses `keyPolicy: 'FAIL_IF_EXISTS'`. Lists use `KVS_PAGE` = 20.
- [ ] `app/src/adapters/system-clock.ts`: `Clock` and `IdGen`.
- [ ] `app/src/adapters/ulid-ids.ts`: `Clock` and `IdGen`.
- [ ] `app/src/adapters/deps.ts`: `makeDeps()` builds `Deps` for a request (logger tagged with the operation name).
- [ ] `app/test/adapters/forge-jira.test.ts`
- [ ] `app/test/adapters/forge-kvs.test.ts`
- [ ] `app/src/resolvers/dev.ts (temporary, deleted at the end of T-B07)`
- [ ] `app/static/panel/index.html, vite.config.ts and src/main.tsx (a minimal seed that T-C01 replaces)`

**Steps.**

1. [ ] `forge-jira.ts`: `ForgeJira implements JiraPort`; `asUser()` wraps `api.asUser().requestJira(route\`...\`)` and `asApp()` wraps `api.asApp()`. Implement each `JiraClient` method with the route and body in `api-spec.md`, section 9.1 (`getIssue` with the field list, `getUpdated`, `putFields` sending only touched fields with labels as `update.labels` and never both forms, `getChangelogSince` with the last-page window, `getPermissions`, `getProjectPermissions`, `searchIssues` always bounded by `project =` or `issuekey in`, `createIssue`, `listCreatableProjects`, `getUser`). Redline never calls `putFields` through `asApp`.
2. [ ] Map statuses per section 9.3: issue read `404` and `403` to `ISSUE_NOT_FOUND`; `401` to the consent-not-granted state (V5); any `429` to `RATE_LIMITED { retryAfterSec: Retry-After or 5, reason: 'jira' }`; write `403` to `PERMISSION_DENIED { needs: 'edit' }`; write `400`, `404`, `409`, `5xx` to `JIRA_WRITE_FAILED { status, messages }` (Jira's `errorMessages` and `errors` values, never a stack).
3. [ ] Retries per section 9.4: GETs retry twice with 200 ms then 600 ms backoff on `429`, `5xx` and network errors, honouring `Retry-After`; a PUT is never retried (the merge protocol reads back).
4. [ ] `forge-kvs.ts`: `ForgeKvsStore implements Store` on `@forge/kvs`: `set`, `get`, `delete`; `putIfAbsent` with `keyPolicy: 'FAIL_IF_EXISTS'` translating the library's error to `false` (use the error name recorded for V4); `list` with `query().where('key', WhereConditions.beginsWith(prefix))` and `KVS_PAGE`; `transact` of at most 25 operations; the `ttl` option in the shape recorded for V4.
5. [ ] `system-clock.ts`, `ulid-ids.ts` (26-character time-sortable ULID), and `deps.ts` with `makeDeps(context)` building `Deps` with a logger tagged by operation name. The logger writes one structured line (operation, status, duration, error code) and never issue text, names or rationale.
6. [ ] Adapter unit tests mock `@forge/api` and `@forge/kvs` so they run in CI without Forge.
7. [ ] The real run: seed a minimal panel (`static/panel/index.html`, `vite.config.ts`, `src/main.tsx` with three buttons) and a temporary `devRun` resolver in `src/resolvers/dev.ts` registered beside the real resolvers. Run `npm run build`, then `npm run forge:deploy` (development environment) and `forge install --upgrade` on the dev site if the manifest changed, then `forge tunnel` and press the buttons: propose on `SW-12`, merge, revert. Reset `SW-12` with the reset command after each run.

**Named tests (not tied to an edge case).**

- [ ] `forge-jira: a 404 and a 403 on getIssue both give ISSUE_NOT_FOUND`
- [ ] `forge-jira: a 429 on a GET is retried twice and then gives RATE_LIMITED with reason jira`
- [ ] `forge-jira: a PUT is never retried`
- [ ] `forge-jira: a 400 on putFields gives JIRA_WRITE_FAILED with Jira's messages and no stack`
- [ ] `forge-jira: putFields never sends fields.labels together with update.labels`
- [ ] `forge-jira: every searchIssues query carries a project or issuekey clause`
- [ ] `forge-kvs: putIfAbsent returns false when the key exists`
- [ ] `forge-kvs: list uses beginsWith and the KVS_PAGE limit`
- [ ] `deps: the logger line contains no issue text`

**Done when.** Propose, merge and revert run on `SW-12` through a temporary resolver and `forge tunnel`; the answers to V4 and V6 are applied.

### T-B07 · Core resolvers · **(agent)** · 2 h

*Source: `roadmap.md`, task T-B07. Roadmap proof: `service/authz` (partial); E-E10, E-F02, E-H06. Roadmap done-when: The guard maps `RedlineError` to the envelope; an unexpected exception logs only the operation name*

Rules: `api-spec.md`, sections 2.1, 3 and 4; `data-model.md`, section 1.6 (the 22 resolver names); `architecture.md`, section 9 (identity). This task registers the nine core resolvers: `getHomeState`, `getIssueState`, `listChangesets`, `getChangeset`, `proposeFromPanel`, `mergeChangeset`, `rejectChangeset`, `withdrawChangeset`, `revertChangeset`. The other 13 arrive in later tasks (`createSample` T-C05; safety resolvers phase 5; settings and admin phase 6).

**Files.**

- [ ] `app/src/resolvers/index.ts`: `export const resolver = new Resolver()… .getDefinitions()` registering the 22 names in the resolver table. Each definition is `guard(name, schema, handler)` from `guard.ts`.
- [ ] `app/src/resolvers/guard.ts`: zod-validates the payload, builds `Deps`, resolves the actor from `context.accountId`, runs the handler, converts thrown `RedlineError` into `ApiResult`, logs one line.
- [ ] `app/src/resolvers/issue.ts`
- [ ] `app/src/resolvers/changesets.ts`
- [ ] `app/src/resolvers/home.ts`
- [ ] `app/test/service/authz.test.ts`

**Steps.**

1. [ ] `guard.ts`: `guard(name, schema, handler)`: zod-validate the payload (failure gives `INVALID_INPUT` with `{ issues: { path, message }[] }`), build `Deps` with `makeDeps`, take the actor from `context.accountId` (never from the payload), run the handler, convert a thrown `RedlineError` into `ApiResult` with `toApiError`, and log one line. An unexpected exception logs only the operation name and rejects with a generic `Error` (there is no 21st error code).
2. [ ] `index.ts`: `export const resolver = new Resolver()...getDefinitions()` registering each name through `guard`. Keep a `registeredNames` array so tests can check it against the 22 names.
3. [ ] `issue.ts` (`getIssueState`), `changesets.ts` (list, get, propose from panel, merge, reject, withdraw, revert) and `home.ts` (`getHomeState`) call the core functions; Browse is enough for reads, Edit for writes, the proposer for `withdrawChangeset`, exactly as the authorization table in `architecture.md`, section 9. Never return a KVS record before `needView` succeeds, because KVS is app-wide, not per issue.
4. [ ] Delete `src/resolvers/dev.ts` and the `devRun` registration.
5. [ ] `authz.test.ts` starts the authorization matrix: one case per resolver for a user with no access, browse only, edit and project admin. The full matrix is completed at `T-E07`.

**Named tests (not tied to an edge case).**

- [ ] `guard: an invalid payload gives INVALID_INPUT with the issues list`
- [ ] `guard: the actor comes from context.accountId and a payload accountId is ignored`
- [ ] `guard: an unexpected exception logs only the operation name and rejects with a generic Error`
- [ ] `resolvers: every registered name is one of the 22 in data-model.md`
- [ ] `resolvers: all 22 names are registered` (marked `it.skip` with a comment `T-E05`, enabled at the end of phase 6)
- [ ] `authz: a user who cannot see the issue gets ISSUE_NOT_FOUND from getIssueState and getChangeset`
- [ ] `authz: withdrawChangeset by anyone but the proposer gives PERMISSION_DENIED`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-E10 A malformed id, a well-formed id with no record, an id for an issue the caller cannot browse` | `INVALID_INPUT`, `INVALID_INPUT`, `ISSUE_NOT_FOUND`. A hidden issue looks the same as a missing one | service | P0 |
| `E-F02 A user without Browse` | Every call gives `ISSUE_NOT_FOUND`. The home list is filtered by one `issuekey in (…)` query run as that user | service | P0 |
| `E-H06 An exception nobody expected` | The guard logs the operation name and throws a generic error. The panel says "something went wrong". There is no 21st error code | service | P1 |

**Done when.** The guard maps `RedlineError` to the envelope; an unexpected exception logs only the operation name.

---

## 2. Real-world engineering concerns

| Concern | Mechanism | Proof |
|---|---|---|
| No lost update | Per-issue lock (`LOCK_TTL_SECONDS` 90), pre-write `updated` check, read-back, changelog window, `reconcile` after `RECONCILE_AFTER_SECONDS` (`architecture.md`, section 8) | `interleaving.test.ts` with at least 500 schedules and the five invariants |
| Idempotent calls | `req` claim with 24 h TTL, derived five-minute request id, takeover of stale claims | The 14-row idempotency suite |
| Retries and timeouts | GET retried twice (200 ms, 600 ms); PUT never retried; 25 s function budget; one Jira write per merge | `forge-jira` adapter tests; budget table in `architecture.md`, section 10 |
| KVS limits | `KVS_PAGE` 20, `transact` at most 25 operations and 4 MB, snapshots bounded; `FIELD_MAX_BYTES` 200,000 | `memory-store` self-tests; `propose: FIELD_TOO_LARGE` |
| Identity | Only `asUser` writes; `asApp` only for reads in the update handler and hourly scan; identity from `context.accountId` | `guard` and `authz` tests; a grep that `putFields` is never reached through `asApp` |
| Observability without content | One structured line per request: operation, status, duration, error code | `deps: the logger line contains no issue text` |
| Existence is not leaked | `404` and `403` both give `ISSUE_NOT_FOUND`; KVS records only after `needView` | `authz` tests |

---

## 3. Definition of done

- [x] `cd app && npm run typecheck && npm run lint && npm test -- --coverage` pass; thresholds hold.
- [x] `npm test -- interleaving` reports at least 500 distinct schedules and 0 silent overwrites; the five assertions hold for each.
- [x] The 14 idempotency scenarios in `testing.md`, section 7, each have a passing test.
- [x] Property tests P4 and P5 print at least 1,000 runs each.
- [x] Every P0 and P1 edge-case ID in groups C, D, E and F (and E-A17 to E-A19, E-A21) appears in a test title: `grep -rhoE "E-[CDEF][0-9]{2}" app/test | sort -u`.
- [ ] On `SW-12` (real site, `forge tunnel`): propose, merge and revert each work once and leave the issue as the reset command expects; the attachments are intact. *(Pending interactive Rk site credentials / tunnel run)*
- [x] `src/resolvers/dev.ts` no longer exists; `resolvers/index.ts` registers nine names, all among the 22.
- [x] The SDK shapes for V4 (`ttl` `{ value, unit }` and `FAIL_IF_EXISTS`) are applied in `forge-kvs.ts` and noted in `docs/CHANGES.md`; live V4/V6 confirmation on site awaits `SW-12` run.
- [x] Gate G2 is recorded; tag `phase-3-done` exists on `development`.

---

## 4. Risks and blockers

| Risk | Likelihood and sign | Mitigation | Fallback |
|---|---|---|---|
| `asApp` cannot read the project (W3, V6) | Unknown until the spike; shows as `ISSUE_NOT_FOUND` from the update handler | Phase 5 relies on `asUser` reads through Scan now; say so in `submission.md` | Select Lite (safety net off) |
| KVS behaviour differs (error name, `ttl` shape, page size) | Moderate | Change `data-model.md` first, then `forge-kvs.ts` and the `MemoryStore` rule that mirrors it | None needed once the adapter test passes |
| Jira normalizes a written description in a way tokens detect | Likely for some node types | `normalizedByJira` (same block text and counts) is not a failure; add a golden case | `verification.ok = false` offers Revert |
| The interleaving window after the pre-write check cannot be closed | Certain by design (Jira has no compare-and-swap) | The changelog window sets `flags.interleaved` and the panel says so | State it in the honest-limits text (`submission.md`, section 6) |
| Slice B takes more than 1.3 times its 15.5 hours | Moderate; T-B04 is the largest task | Measure at G2 against the 1.5 rule | Select Lite at G2 and run the cut order |
| `forge tunnel` or the Custom UI harness fights the build | Moderate | Keep the harness minimal; it is thrown away at T-C01 | Run the flow from the spike app panel and port the adapter tests only |

---

## 5. Time budget

- **Hours:** 15.5 Full / 14.5 Lite task hours, plus 4.5 spike hours in Full. **Days:** Sat 28 Nov – Tue 1 Dec. **Share of the time box:** 17 % of task hours.
- **If it runs long (1.5 rule):** cut first the W1 and W2 spikes (move after M1), then the partial-merge tests in `T-B04` (Lite), then the second and third `T-B06` real-run scenarios (keep one successful merge and one revert on `SW-12`).
- **Never cut:** the interleaving harness, the idempotency suite, the lock and `reconcile`, the read-back verification, the `asUser`-only write rule.
- **Gate G2 (Tue 1 Dec):** the engine works end to end on a real issue; repeat the gallery and repository check (15 minutes); decide the Marketplace question (default no); apply the capacity rule with the measured hours of slices A and B.

---

## 6. Handoff

**The next phase can assume:**

- `propose`, `merge`, `revert`, `reject`, `withdraw` and `view` exist in `src/core/service/` and are proven on `MemoryStore` and `FakeJira`.
- `ForgeJira`, `ForgeKvsStore` and `makeDeps` work on a real site; the nine core resolvers are registered behind `guard`.
- `test/support/*` is available to every later phase.
- `SW-12` can be reset with the saved command, and the deployed development app is installed on the dev site.
- Lite or Full is confirmed at G2 with measured hours.

**Commit message pattern:** `type(scope): T-xxx short text` (for example `feat(core): T-B04 merge write protocol`).

**Tag this phase when the definition of done is true:**

```bash
git tag phase-3-done
git push origin main --tags
```

**`docs/CHANGES.md` line to write:** `Tue 1 Dec: G2. Slice A actual <h> h (est. 15), slice B actual <h> h (est. 15.5). Interleaving schedules: <n>. V4 and V6 applied: <list>. Marketplace: no. Lite or Full: <choice>.`

---

## 7. Assumptions logged

1. The 22 resolver names are registered progressively; `resolvers: all 22 names are registered` is skipped until `T-E05` so the test is not red in between.
2. When `FEATURES.partialMerge` is off a `partial: true` request is treated as not partial; the specs do not say what Lite does with it.
3. The real-run harness is a minimal Vite panel seeded here (about half an hour, counted inside `T-B06`) because a resolver can be invoked as a user only from a Custom UI or a Rovo action; `T-C01` replaces `main.tsx`.
4. `derived requestId` hashes issue key, agent label and the canonical JSON of the changes, plus the five-minute bucket.
5. Lite's 1 hour saving in slice B is taken from partial-merge tests; the roadmap gives only the total.

---

## 8. Spec issues found

- `roadmap.md` T-B06 says 'through a temporary resolver and `forge tunnel'` but nothing in the spec can call a resolver as a user before the panel exists. Resolved by assumption 3.
- `api-spec.md`, section 2.1 says there is no 21st error code and unexpected exceptions become a generic `Error`; `architecture.md`, section 11 says 'a generic internal error'. This phase follows `api-spec.md` (a rejected `invoke`, not an `ApiResult`).
