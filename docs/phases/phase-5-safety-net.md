# Phase 5 · Safety net

**File:** `phases/phase-5-safety-net.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Mon 23 Nov 2026 · **For:** Rk and the coding agent that executes this phase

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** This is a standalone runbook: you need the spec files (cited by name and section) but not the other phase files. **(agent)** marks work the coding agent does; **(Rk)** marks work only the person can do (browser, accounts, site admin, recording, judgement). Work the checklists top to bottom, one task per pull request (`project-structure.md`, section 7). If a spec is wrong or silent, write one line in `docs/CHANGES.md` and take the most conservative reading; never rename anything in `data-model.md`.

---

## 0. Header

| Item | Value |
|---|---|
| Phase | 5 of 9: Safety net (slice E, first part). Full only; Lite skips this phase |
| Goal (done means) | On a protected issue a native Jira edit that removes content is detected within 60 seconds (or by **Check now**), flagged with a banner that names what was lost, and restorable from the History tab as a revertible merge; Redline's own writes are never flagged |
| Dates and budget | Mon 7 – Wed 9 Dec. Task hours 7 Full / 0 Lite; no spike hours. Share of the time box: 8 % of task hours |
| Preconditions | Phase 4 is done (tags `checkpoint`, `m1`, `phase-4-done`) and the Full option was kept at the Checkpoint (`docs/CHANGES.md` has the M1 line saying Full). Spikes W1 (`avi:jira:updated:issue` payload, V9) and W2 are answered in `spikes/results.md`. The merge, revert and write protocol from phase 3 pass on `MemoryStore` and `FakeJira` |
| Specs implemented | `architecture.md` sections 7.4, 7.5, 8 (self-write detection) and 12; `api-spec.md` sections 6 and 10; `data-model.md` (keys `snap`, `ver`, `vlast`, `prot`, `dmg`, `lastwrite`; `VersionRecord`, `DamageFlag`, `ProtRecord`; retention); `ux-flows.md` section 7 and 14; `edge-cases.md` groups G and D (E-D09, E-D10); `testing.md` section 8 (safety-net corpus) |
| Roadmap tasks | T-E01, T-E02, T-E03 |
| Full or Lite | Full only. In Lite the whole phase is skipped: `safetyNet` stays off in `src/core/features.ts`, the History tab stays hidden, and the three days become buffer (not new features). The decision was made at the Checkpoint (`roadmap.md`, section 3) |

## Where this phase sits

- Previous: phase 4, panel, first tools and clean-site M1 (Wed 2 – Sun 6 Dec), ends with tags `checkpoint`, `m1` and `phase-4-done`.
- This phase: Mon 7 – Wed 9 Dec, ends with tag `phase-5-done`. In Lite this phase does not run.
- Next: phase 6, assistant, policy and settings (Wed 9 – Fri 11 Dec), starts with `T-E04`.

### Preconditions, checked

| Must be true | Check |
|---|---|
| Phase 4 is tagged | `git tag --list m1 phase-4-done` prints both |
| Full was kept | `grep -n "Full" docs/CHANGES.md` shows the M1 line; `app/src/core/features.ts` exports `FEATURES_FULL` with `safetyNet: true` |
| The event payload is known | `spikes/results.md` has the W1 block with a sample `avi:jira:updated:issue` payload (V9). If W1 was never run, run it first (2 h, counts inside `T-E02`; cut `T-E03` polish first) |
| Write protocol is complete | `cd app && npm test -- service/merge service/interleaving` passes; `core/service/merge.ts` exports `mergeChangeset` |
| Dev site has two users | The clean-site test user from `T-M01` (or any second account) can edit an issue in the Jira UI |

---

## 1. Tasks

### T-E01 · Versions and damage · **(agent)** · 2 h

*Source: `roadmap.md`, task T-E01. Roadmap proof: `safety`; E-G04 to E-G08, E-G10. Roadmap done-when: Versions are recorded only when tokens change, capped at `MAX_VERSIONS_PER_ISSUE`; damage is flagged at the thresholds*

Rules: `data-model.md` (`VersionRecord`, `DamageFlag`, retention rules for `MAX_VERSIONS_PER_ISSUE`), `architecture.md` section 7.4, `adf-engine.md` (preserve counts), `testing.md` section 8. Pure core code: no Forge import (`architecture.md`, section 6).

**Files.**

- [ ] `app/src/core/safety/versions.ts`: `recordVersion`, `ensureBaseline`, snapshots. Test: `test/safety/versions.test.ts`.
- [ ] `app/src/core/safety/damage.ts`: Damage rules between two descriptions. Exports: `detectDamage`. Test: `test/safety/damage.test.ts`.
- [ ] `app/test/safety/versions.test.ts`
- [ ] `app/test/safety/damage.test.ts`
- [ ] `app/test/fixtures/safety/*.json (about 40 pairs)`

**Steps.**

1. [ ] `damage.ts`: `detectDamage(before: Adf | null, after: Adf, opts: { thresholdPct: number }): DamageResult | null`. It uses the preserve counts of `adf-engine.md` (images, mentions, tables, links, text length by word diff). It returns `{ lost: Partial<Counts>, removedPct }` when an image, a mention or a table was removed or `removedPct >= thresholdPct`, otherwise `null`. Comparison is by count, not identity (E-G06 is a stated limit). `thresholdPct` outside 5 to 100 throws a programming error (the settings resolver validates first).
2. [ ] `versions.ts` exports `ensureBaseline(deps, issue, source)`, `recordVersion(deps, input)` and `snapshotFields(deps, tokens, values)`. `recordVersion` reads `vlast:{issueId}`; if the new tokens equal `vlast.tokens` it writes nothing and returns `{ recorded: false }` (E-G07, E-G08, duplicate events E-G09).
3. [ ] When tokens differ, one `store.transact` (at most 25 operations, `data-model.md` access patterns) writes `ver:{issueId}:{ulid}`, `vlast:{issueId}`, and a `snap:{token}` for each changed field that is not stored yet (content-addressed: `putIfAbsent`, then refresh `lastRefAt` at most once a day). If the `transact` would exceed the limit, split: snapshots first, then the version and `vlast` together, so a crash leaves unused snapshots (purged by retention), never a version without its snapshot.
4. [ ] Each field value over `FIELD_MAX_BYTES` throws `RedlineError('FIELD_TOO_LARGE')` before anything is written. Description is the only field with a diff, but all four tokens are recorded.
5. [ ] Cap: after recording, `list('ver:{issueId}:')` (pages of `KVS_PAGE`); if more than `MAX_VERSIONS_PER_ISSUE` (100), delete the oldest and release its snapshot references (only `lastRefAt` aging removes a snapshot; never delete a shared snapshot directly).
6. [ ] A second damaging edit replaces the open `dmg:{issueId}` with a new `DamageFlag`; the earlier version keeps `damage` set so it shows as 'Content lost' (E-G10). The version `damage` field is `{ fields, lost, removedPct }`.
7. [ ] Wire the merge, revert and restore finalize steps to call `recordVersion` inside the same `transact` for protected issues only (`get(prot:{issueId})`), with source `redline-merge`, `redline-revert` or `restore` and the `changesetId`. Merge finalize in `T-B04` already deletes `q`; here it also writes `ver` and `vlast` (`architecture.md`, section 8, step 9). An unprotected issue writes nothing extra.
8. [ ] Build the safety-net corpus: about 40 JSON pairs `{ before, after, expect: { damage, lost, removedPct } }` in `test/fixtures/safety/` covering image removed, table removed, mention removed, 29.9 % and 30.0 % text removal, image replaced by an image, attribute-only change, empty description, very long description.

**Named tests (not tied to an edge case).**

- [ ] `damage: the safety-net corpus of about 40 pairs gives the expected damage, lost counts and removedPct`
- [ ] `versions: an equal-token event records nothing`
- [ ] `versions: a changed description records ver, vlast and one snapshot in one transact`
- [ ] `versions: the 101st version deletes the oldest and keeps shared snapshots`
- [ ] `versions: a field over FIELD_MAX_BYTES gives FIELD_TOO_LARGE and writes nothing`
- [ ] `versions: merge on a protected issue records a redline-merge version and on an unprotected issue none`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-G04 A native edit removes an image, a mention or a table, or removes at least damageRemovedPct of …` | A damage record is set, the version is marked, and the banner names what was lost | safety | P0 |
| `E-G05 Removed text is just under and exactly at the threshold (29.9% and 30.0% with the default 30)` | Flagged only at or above the threshold. Settings accept 5 to 100 | safety | P1 |
| `E-G06 An image is replaced by another image (the counts are equal)` | Not flagged. The check counts nodes, not identity; this is a stated limit | safety | P1 |
| `E-G07 Jira re-saved the description with different generated attributes only` | Tokens are equal after canonicalization, so no new version and no damage | safety | P0 |
| `E-G08 A burst of ten edits in a minute (autosave)` | A version is recorded only when tokens differ from `vlast`. The oldest versions beyond `MAX_VERSIONS_PER_ISSUE` are deleted. Storage reads and writes stay inside the per-minute quota | safety | P1 |
| `E-G10 A second damaging edit after the first` | The damage record is replaced by a fresh flag. The first stays visible in the version list as "Content lost" | safety | P1 |

**Done when.** `npm test -- safety/versions safety/damage` passes; the corpus has at least 40 pairs; `src/core/safety` imports nothing from `@forge/*`.

### T-E02 · Events, scan and restore · **(agent)** · 3 h

*Source: `roadmap.md`, task T-E02. Roadmap proof: `safety`; E-G01 to E-G03, E-G09, E-G12 to E-G14, E-D09, E-D10. Roadmap done-when: Our own writes are skipped; a native edit on a protected issue flags damage within 60 seconds on the dev site, or **Check now** does*

Rules: `architecture.md` sections 7.4, 7.5 and 8; `api-spec.md` sections 6 and 10; `data-model.md` resolver table (`scanNow`, `protectIssue`, `unprotectIssue`, `listVersions`, `getVersionDiff`, `restoreVersion`, `dismissDamage`). These seven are resolvers 11 to 17 of the 22.

**Files.**

- [ ] `app/src/core/safety/events.ts`: `handleIssueUpdated(event)`. Test: `test/safety/events.test.ts`.
- [ ] `app/src/core/safety/scan.ts`: `scanIssue`, `scanProjects`, `backfillPage`, `purgeExpired`. Test: `test/safety/scan.test.ts`.
- [ ] `app/src/core/service/restore.ts`: Write protocol for restore. Exports: `restore`. Test: `test/safety/restore.test.ts`.
- [ ] `app/src/triggers/on-issue-updated.ts`
- [ ] `app/src/triggers/scheduled-scan.ts`
- [ ] `app/src/resolvers/safety.ts`
- [ ] `app/manifest.yml (trigger and scheduled-trigger entries)`
- [ ] `app/test/safety/events.test.ts`
- [ ] `app/test/safety/scan.test.ts`
- [ ] `app/test/safety/restore.test.ts`

**Steps.**

1. [ ] `events.ts`: `parseUpdatedEvent(raw): ParsedEvent` with every key optional (three payload variants, V9; use the W1 sample for the first). `handleIssueUpdated(deps, event)` follows `architecture.md` section 7.4 line by line and never throws: (1) no `prot:{id}` returns at once, with no read and no write (E-G01); (2) skip when `selfGenerated`, when `lock:{id}` exists, when `lastwrite:{id}.status == 'pending'`, or when `lastwrite.expectedTokens` equals the current tokens (E-G03); (3) read as the app, compare tokens with `vlast`; (4) `recordVersion` with source `event` and the actor from `atlassianId`; (5) `detectDamage`, then set `dmg:{id}` and `version.damage`. One log line, no issue text.
2. [ ] If `issue.id` is missing but `issue.key` is present, one `asApp` read supplies the id (`api-spec.md`, section 10). If the project has `safetyNetEnabled` false, return early and keep the data (E-G12).
3. [ ] `scan.ts`: `scanIssue(deps, issue, source)` (the same code path as the handler, source `scan`), `scanProjects(deps, budget)`: for each project with `safetyNetEnabled`, list its `prot:` records, sort by `lastScanAt` (never scanned first), take `SCAN_BATCH` (40), read them with one `searchIssues('issuekey in (...)')` as the app, scan each, update `prot.lastScanAt` and `cfg.scan.lastScanAt`. `backfillPage(deps, projectKey)` protects at most `SCAN_BATCH` unprotected issues per call, newest first, up to `BACKFILL_CAP` (200) in total, skips an issue with an oversized field without stopping the batch, and returns `more` (E-G13). `purgeExpired(deps, budget)` with a budget of 100 key deletions (`data-model.md`, retention rules).
4. [ ] `scheduled-scan.ts` runs, in order: reconcile (`list('lastwrite:')`, `pending` entries older than `RECONCILE_AFTER_SECONDS` (120) with no lock), scan, purge. Each step checks a deadline well under the 25 s limit and returns `{ statusCode: 204 }`. A deleted or moved protected issue logs `ISSUE_NOT_FOUND` and is skipped (E-G14).
5. [ ] `restore.ts`: `restoreVersion(deps, actor, req)` is the write protocol with `kind: 'restore'` (`architecture.md`, section 8): authorize Edit, lock, read, `STALE_VIEW` when `expectedCurrentTokens` differ (E-D09), result fields come from the version's snapshots for `fields` (default: every differing field), intent, pre-write `updated` check, `putFields` as the user, read-back, finalize. A missing snapshot returns `INVALID_INPUT` with the message 'That version can no longer be restored' (E-D10). It is recorded as a changeset with `via: 'safety-net'`, empty `ops`, status `merged` and a `restore` block, so `revertChangeset` can undo it.
6. [ ] `resolvers/safety.ts`: `protectIssue` (one `transact` for `prot` with source `button`, baseline `ver`, `vlast` and snapshots; already protected returns the existing `versionId` and writes nothing; oversized field gives `FIELD_TOO_LARGE` and leaves the issue unprotected, E-G02), `unprotectIssue` (deletes `prot` and `dmg` only), `listVersions` (at most `MAX_VERSIONS_PER_ISSUE`, newest first, `isCurrent`, `restorable`), `getVersionDiff` (`against: 'previous'` or `'current'`), `restoreVersion`, `dismissDamage` (`dismissedAt`, `dismissedBy`; E-G11), `scanNow` (`{ issueKey }` needs Edit; `{ projectKey, mode }` needs project admin; `RATE_LIMITED` when another scan or backfill of the project ran in the last 10 seconds, as `api-spec.md` section 7 says; the single-issue form needs the issue to be protected and, as the spec says, re-reads as the user). Every resolver first checks `features.safetyNet` and `cfg.safetyNetEnabled` and returns `INVALID_INPUT` ('The safety net is off for this project') otherwise (E-G12). All go through `guard` and are added to the authorization matrix.
7. [ ] `manifest.yml`: add the trigger `avi:jira:updated:issue` and the hourly scheduled trigger bound to the exports `onIssueUpdated` and `scheduledScan` in `src/index.ts` (no new scopes; confirm with `forge lint`, V1). Redeploy to development: a manifest change with a new trigger needs `forge deploy -e development` and `forge install --upgrade` (**Rk**).
8. [ ] **(Rk) Real-site proof (budget 20 minutes):** protect the sample issue in the UI; as the second user delete the image or table in the Jira editor; within 60 seconds open the History tab or press **Check now**; the flag must exist. Record the delay in `spikes/results.md` (rehearsal section). If events do not arrive, the hourly scan and **Check now** are the documented fallback (`api-spec.md`, section 10); record that in `docs/CHANGES.md` and say so in the README honest-limits text only if it still holds at G3.

**Named tests (not tied to an edge case).**

- [ ] `events: parseUpdatedEvent accepts three payload variants and missing keys`
- [ ] `events: a self-generated event, a held lock and a pending lastwrite are skipped`
- [ ] `events: an event after our own finished write with equal expectedTokens is skipped and a High delete_block the reviewer approved is not flagged`
- [ ] `scan: a scan batch makes at most SCAN_BATCH reads and a bounded number of writes`
- [ ] `scan: backfillPage protects at most SCAN_BATCH issues, newest first, stops at BACKFILL_CAP and skips an oversized issue`
- [ ] `scan: a lost event is found by scanIssue with source scan`
- [ ] `scan: purgeExpired deletes at most 100 keys per run and keeps unexpired data`
- [ ] `restore: restoreVersion records a restore changeset that revertChangeset can undo`
- [ ] `restore: protectIssue twice writes once and an oversized field leaves the issue unprotected`
- [ ] `events: the handler never throws and logs one line without issue text`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-G01 An event for an unprotected issue` | The handler returns at once. No read, no record | safety | P0 |
| `E-G02 Protect this issue` | One `transact` writes the protection record, a baseline version, `vlast` and the snapshots. Already protected returns the existing version and writes nothing. A field over `FIELD_MAX_BYTES` gives `FIELD_TOO_LARGE` and leaves the … | safety | P0 |
| `E-G03 The event comes from Redline's own write` | Skipped when `selfGenerated`, a lock exists, a `lastwrite` is pending, or its `expectedTokens` equal the current tokens. A High `delete_block` the reviewer approved is never flagged | safety | P0 |
| `E-G09 Events are late, lost or duplicated` | A duplicate changes nothing (tokens equal `vlast`). A lost one is found by the hourly scan or by **Check now** (`source: 'scan'`) | safety | P0 |
| `E-G12 The safety net is off for the project` | The resolvers return `INVALID_INPUT` ("The safety net is off for this project") and the handler returns early. Data is kept | safety | P1 |
| `E-G13 Backfill (Scan now in project mode)` | Protects at most `SCAN_BATCH` unprotected issues per call, newest first, up to `BACKFILL_CAP` in total; `more: true` means call again. Already protected issues are skipped. An issue with an oversized field is skipped without … | safety | P1 |
| `E-G14 A protected issue was deleted or moved` | The scan logs `ISSUE_NOT_FOUND` and skips it. Data stays until retention | safety | P2 |
| `E-D09 Restore with expectedCurrentTokens that no longer match` | `STALE_VIEW`. The preview reloads | safety | P0 |
| `E-D10 Restore a version whose snapshot was purged` | `restorable` is false, the button is disabled with the retention message, and a direct call returns `INVALID_INPUT` | safety | P1 |

**Done when.** `npm test -- safety` passes; on the dev site a native edit on a protected issue sets `dmg:{issueId}` within 60 seconds or **Check now** does; `restoreVersion` works from a test and is revertible.

### T-E03 · History tab · **(agent)** · 2 h

*Source: `roadmap.md`, task T-E03. Roadmap proof: `ui`; rehearsal. Roadmap done-when: **Protect this issue**, **Check now**, **Compare and restore**, **Restore this version** work on a real site*

Rules: `ux-flows.md` section 7 (S5), 11.3 (labels), 12 (accessibility), 14 (test ids). The tab shows only when `features.safetyNet` and `settings.safetyNetEnabled` are on.

**Files.**

- [ ] `app/static/panel/src/routes/HistoryTab.tsx`
- [ ] `app/static/panel/src/components/DamageBanner.tsx`
- [ ] `app/static/panel/src/mock/fixtures.ts (history scenarios)`
- [ ] `app/test/ui/history.spec.ts`

**Steps.**

1. [ ] Protection card: not protected shows 'Protect this issue. Redline records each version and flags edits that remove content. It cannot block edits made elsewhere.' and **Protect this issue** (`btn-protect`, `protectIssue`). Protected shows 'Protected since {date}. Last checked {time}.', **Check now** (`btn-scan-now`, `scanNow` with the issue key) and **Stop protecting** (`btn-unprotect`) with the inline confirm 'History is kept until it expires.'
2. [ ] `DamageBanner` above the tabs on every tab while the issue state has an open flag: 'Content may have been lost. {actor} edited the description {time} and removed {lostSummary}.' with `lostSummary` such as '1 image, 1 table and 41.5% of the text'. Buttons **Compare and restore** (`btn-damage-compare`) and **Dismiss** (`btn-damage-dismiss`, `dismissDamage`). The text never says an edit was blocked. `role="alert"` is not used; the banner is a `role="status"` region so it does not steal focus.
3. [ ] Version list (`history-list`, `version-row`): time, actor ('{name}' or 'someone'), source in words ('Protection started', 'Edited in Jira', 'Found by a check', 'Redline merge', 'Redline undo', 'Restore'), changed fields, 'Content lost' and 'Current' lozenges, **Show changes** (`btn-version-changes`, `against: 'previous'`) and **Compare with current** (`btn-version-compare`, `against: 'current'`). Load more with `Page` 20 at a time.
4. [ ] Restore preview (`restore-preview`): heading 'If you restore this version, these changes are made', `DiffView` of the `against: 'current'` diff, a checkbox per differing field mapped to `fields`, **Restore this version** (`btn-restore-confirm`) sending `expectedCurrentTokens` from the response, and **Cancel**. `STALE_VIEW` reloads the preview and shows the standard stale message. When `restorable` is false the button is disabled with 'This version's snapshot was deleted after the retention period.' next to it.
5. [ ] After a restore: `restore-result` status 'Restored. {issueKey} now has the content from {time}. This restore can be undone from the Proposals tab.' The Proposals tab lists the restore as a merged item (`via` label for `safety-net`) with **Undo this merge**; add a mock scenario for this and a `?scenario=damage` switch.
6. [ ] Footer `LimitsLink` ('What Redline can and can't do'): if the component does not exist yet it is added in `T-E05`; here render the existing link from `strings.ts`.

**Named tests (not tied to an edge case).**

- [ ] `ui history: not protected shows the card and Protect this issue`
- [ ] `ui history: the damage banner names the lost items, shows Compare and restore and Dismiss and never says blocked`
- [ ] `ui history: version rows show source words, Content lost and Current lozenges`
- [ ] `ui history: restore preview lists field checkboxes and Restore this version sends expectedCurrentTokens`
- [ ] `ui history: a non-restorable version disables the button and shows the retention text`
- [ ] `ui history: STALE_VIEW on restore reloads the preview and writes nothing`
- [ ] `ui history: axe finds no violations on the History tab and the banner is reachable by keyboard`

**Done when.** `npm run test:ui` passes with the history spec; on the real site **Protect this issue**, **Check now**, **Compare and restore** and **Restore this version** work (checked by Rk).

---

## 2. Real-world engineering concerns

| Concern | Mechanism | Proof |
|---|---|---|
| Self-write loops | `selfGenerated`, `lock`, `lastwrite.pending` and `lastwrite.expectedTokens` checks before any record (`architecture.md`, section 8) | `events: a self-generated event ...` and `E-G03` tests; the real-site merge on a protected issue must not create a flag (**Rk**) |
| Idempotency of events | Equal tokens to `vlast` change nothing; duplicate and late events are harmless | `E-G07`, `E-G08`, `E-G09` tests |
| Platform quotas | Unprotected issues cost one KVS `get`; a scan batch is `SCAN_BATCH` (40) reads; purge budget 100 deletions; the scheduled run stays under the 25 s limit | `scan: a scan batch makes at most SCAN_BATCH reads` and the deadline check test |
| Atomicity | Version, `vlast` and snapshots in one `transact` (25-operation limit); snapshots first when splitting | `versions: ... in one transact` test |
| Privacy | Snapshots hold issue text: reachable only through resolvers that prove Browse or Edit; logs carry ids and counts only | authorization matrix rows for the seven resolvers; the log assertion in `events` |
| Graceful degradation | Event handler and scan never throw; a missing event stream falls back to the scan and **Check now** | `events: the handler never throws ...` and the Rk proof |
| Honest scope | The safety net detects and restores; it cannot block edits made elsewhere (`submission.md`, section 6) | `DamageBanner` copy test: the word 'blocked' never appears |

---

## 3. Definition of done

- [ ] `cd app && npm run typecheck && npm run lint && npm test && npm run build && npm run test:ui` all pass; CI is green.
- [ ] `ls app/src/core/safety` shows `versions.ts`, `damage.ts`, `events.ts`, `scan.ts`; `app/src/core/service/restore.ts`, `triggers/on-issue-updated.ts`, `triggers/scheduled-scan.ts` and `resolvers/safety.ts` exist.
- [ ] `ls app/test/fixtures/safety | wc -l` is at least 40 and `damage.test.ts` runs them all.
- [ ] Every P0 and P1 ID of E-G01 to E-G13, E-D09 and E-D10 appears in a test title (`grep -rn "E-G0" app/test/safety | wc -l` is at least 9).
- [ ] `forge lint` passes; `manifest.yml` has the trigger and the scheduled trigger and still lists four scopes and no `permissions.external`.
- [ ] On the dev site: a native edit on a protected issue gives a flag within 60 seconds (or **Check now** does); a Redline merge on the same issue gives no flag; a restore is listed on the Proposals tab and can be undone. The measured delay is in `spikes/results.md`.
- [ ] Tag `phase-5-done` exists; `docs/CHANGES.md` has the phase line.

---

## 4. Risks and blockers

| Risk | Likelihood and sign | Mitigation | Fallback |
|---|---|---|---|
| `avi:jira:updated:issue` does not arrive, arrives late, or has a different payload (V9, W1) | Moderate; sign: no flag after 2 minutes on the dev site | Tolerant parser with all keys optional; the hourly scan and **Check now** are the documented fallback | Ship detection by scan only; say so in the README (`submission.md`, section 6 stays word for word) |
| Redline's own merge is flagged as damage | Moderate; sign: a flag right after an approved High `delete_block` | Four self-write checks; test with the interleaving harness | Add the changeset id to `ver` and skip flags for `redline-*` sources |
| Jira normalizes the description so tokens differ on every read (V4) | Low; sign: a new version on each scan | Compare canonical tokens only (E-G07) | Raise the threshold for equality to block-text comparison and log a line in `docs/CHANGES.md` |
| KVS quota or the 25 s function limit is hit by the scan | Low | `SCAN_BATCH` 40, deadline check, purge budget 100 | Lower `SCAN_BATCH` to 20 in `limits.ts` (the contract change goes into `data-model.md` first) |
| The phase runs over 1.5 times its 7 hours | Watch at the end of Tue 8 Dec | Cut `T-E03` polish, then backfill progress text | Select Lite for the rest: hide the tab through `features`; do not leave a half-built tab visible |

---

## 5. Time budget

- **Hours:** 7 Full / 0 Lite. **Days:** Mon 7 – Wed 9 Dec (shares the Wednesday with phase 6). **Share of the time box:** 8 % of task hours.
- **If it runs long (1.5 rule, `roadmap.md` section 2; limit 10.5 hours):** cut first the backfill progress text, then `Compare with current` polish (keep **Show changes**), then the 'Found by a check' source label detail. If `T-E02` alone passes 4.5 hours, stop and select Lite.
- **Never cut:** the four self-write checks, the idempotency rule for equal tokens, the revertible restore, the `FIELD_TOO_LARGE` guard, the rule that the banner never says blocked.

---

## 6. Handoff

**The next phase can assume:**

- `features.safetyNet` is true in Full and the History tab works end to end on the dev site.
- Resolvers 11 to 17 are registered (`protectIssue`, `unprotectIssue`, `listVersions`, `getVersionDiff`, `restoreVersion`, `dismissDamage`, `scanNow`); the settings resolvers (`getSettings`, `saveSettings`, `exportHistory`, `purgeData`, `getDiagnostics`, and the rest of the 22) come in phase 6.
- `scanProjects`, `backfillPage` and `purgeExpired` exist, so phase 6 only wires the settings buttons to `scanNow` and `purgeData`.
- The safety-net corpus exists in `test/fixtures/safety/`; phase 7 only adds the coverage gate and the XSS and injection corpora.

**Commit message pattern:** `type(scope): T-xxx short text` (for example `feat(safety): T-E02 events, scan and restore`).

**Tag this phase when the definition of done is true:**

```bash
git tag phase-5-done
git push origin main --tags
```

**`docs/CHANGES.md` line to write:** `Wed 9 Dec: phase 5 done. Event delay measured: <seconds>. Events arrive: <yes|no, scan fallback>. Actual <h> h (est. 7).`

---

## 7. Assumptions logged

1. `T-B04` already left a finalize hook that deletes `q` and writes the changeset; `recordVersion` is added to that same `transact` here (the roadmap lists no separate task for it, so it counts inside `T-E01`). If the hook is not there, add it in `merge.ts`, `revert.ts` and `restore.ts` and note it in `docs/CHANGES.md`.
2. `scanNow` for one issue has no stated interval; it is limited like the project form only by the 10-second project rule, and the panel disables **Check now** while a call runs.
3. The trigger and scheduled trigger go into `manifest.yml` in this phase, not in phase 1, so a Lite build never subscribes to events.
4. Damage thresholds come from `cfg.damageRemovedPct` (default `DAMAGE_REMOVED_PCT_DEFAULT` 30); the settings UI for it is built in phase 6.
5. The banner is a status region, not an alert, so it does not take focus on load.

---

## 8. Spec issues found

None found.
