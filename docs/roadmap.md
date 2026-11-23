# Redline · Roadmap, Capacity, Tasks and Risks

**File:** `roadmap.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Mon 23 Nov 2026 · **For:** Rk and the coding agent that builds from this package

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** Section 1 is the calendar and the gates. Section 2 is how the work runs day to day. **Section 3 is the capacity rule and the Lite build: read it before you start, because it decides how much of the rest you attempt.** Section 4 is the numbered task list (`T-A01` onwards) that the coding agent works through, one task per pull request. Sections 5 to 7 hold the definition of done, the cut order and the risks.

---

## 1. The plan at a glance

The deadline is **Tue 22 Dec 2026, 12:00 pm PT = Wed 23 Dec, 01:30 IST** [S]. The plan never uses it: submit on Sat 19 Dec, with Sun 20 Dec as the latest day and Mon 21 Dec as the buffer.

| Slice | Dates (IST, weekdays checked) | Definition of done |
|---|---|---|
| **Spikes** | Mon 23 Nov (blockers) to Sun 29 Nov (last), dates in `spikes.md`, section 11 | W1 to W6 and the V-checks recorded in `spikes.md`, about 13 net owner hours. **G1: Mon 23 Nov**, decided with the results in hand. Slice A starts the same day |
| **A. Core** | Mon 23 – Fri 27 Nov | The ADF engine passes 10 golden fixtures captured from your site. Unknown nodes survive. No Forge code |
| **B. Engine** | Sat 28 Nov – Tue 1 Dec | Propose, merge, reject, revert, stale and rebase pass on `MemoryStore` and `FakeJira`. Forge adapters work on one issue through `forge tunnel`. Idempotency and interleaving tests pass. **G2: Tue 1 Dec** |
| **C. Panel and first tools** | Wed 2 – Sat 5 Dec | Panel (diff, merge, reject, revert, history), the sample flow, `read_issue_for_edit`, `propose_changes`, `get_changeset`. **Checkpoint: Sat 5 Dec** |
| **M1** | Sun 6 Dec | Installed from the link on a clean second site by a non-contributor site admin. The loop runs from the panel and from the Rovo agent. If W2 passed, also from an outside MCP client |
| **E. Depth** | Mon 7 – Sun 13 Dec | E1 safety net, E2 assistant polish and `SKILL.md`, E3 policy, settings and empty states, E4 benchmark and corpus. Stretch only if M1 was on time. **G3: Sun 13 Dec** |
| **F. Hardening** | Mon 14 – Sat 19 Dec | Clean-site rehearsals, setup and test instructions, video public by Fri 18 Dec, Devpost draft complete |
| **Submit** | Sat 19 – Sun 20 Dec, buffer Mon 21 Dec | Submit target Sat 19 Dec, latest Sun 20 Dec. **Hard stop: Wed 23 Dec 01:30 IST** (Tue 22 Dec 12:00 pm PT) |

**Gates.** A gate is a date on which one decision is made with the facts then available.

| Gate | Date | What happens |
|---|---|---|
| **G1** | Mon 23 Nov | Confirm Redline using the switch rules (`codegeist-final-answer.md`, section 8) and the W1 to W6 results. Also: a 30-minute look at the Devpost gallery and the `agent-change-gate` commits |
| **G2** | Tue 1 Dec | The engine works end to end on a real issue. Marketplace go or no-go (default no). Repeat the gallery and repository check |
| **Checkpoint** | Sat 5 Dec | Merge and revert work from the panel. If not, stop and ship **Redline-lite** |
| **M1** | Sun 6 Dec | Clean-site loop from the panel and the Rovo agent |
| **G3** | Sun 13 Dec | Feature and manifest freeze. Repeat the gallery and repository check |
| **Video** | Fri 18 Dec | Public on YouTube and tested logged out |
| **Submit** | Sat 19 Dec (latest Sun 20 Dec) | Final Devpost submission. Mon 21 Dec is the buffer |
| **Hard stop** | Wed 23 Dec 01:30 IST | Tue 22 Dec 12:00 pm PT. No changes after the period ends |

---

## 2. How the work runs

1. **One task at a time.** Each task in section 4 names its files, the tests that prove it and the definition of done. A task is done when `npm run typecheck`, `npm run lint` and `npm test` pass in `app/` and the "Done when" line is true (`project-structure.md`, section 7).
2. **The agent prompt for a task** (paste it with the task row):

```text
Task T-A04 from roadmap.md. Read first: adf-engine.md section 5, data-model.md section 1, edge-cases.md group A.
Write the tests first, name each test with its edge-case ID, then the code. Keep src/core free of Forge imports.
Do not rename anything in data-model.md. If a file is wrong or silent, add a line to docs/CHANGES.md and use the most conservative reading.
Stop when the "Done when" line is true. Do not start the next task.
```

3. **The 1.5 rule.** If a task takes more than one and a half times its estimate, stop and cut scope inside the task (an edge case moved from P1 to a written waiver, never a P0), or ask whether the task should move to the cut list. Never extend a slice's date.
4. **Hours.** Write the hours a task took in its pull request description. After slice A, compare with the estimates (section 3).
5. **Every Sunday evening (10 minutes).** Check the days left against the plan, re-read the rules page for edits, and write one line in `docs/CHANGES.md`: what slipped, what was cut, what is next.
6. **Commit and branch.** `type(scope): T-A04 short text`; one task per pull request; `main` always passes CI.

---

## 3. Capacity and the Lite build

**What Lite is.** The reduced build defined in `prd.md`: propose, preview, merge, revert, the sample flow and the Rovo agent, with the safety net, settings page, auto-merge, review queue, partial merge, version history screen and export and purge switched off. It is a configuration of the same code (`architecture.md`, section 12), not a rewrite. Lite still has the redline diff, the conflict check, the honest-limits text, the benchmark and the video, which are what win.

**Estimates.** These are my guesses **[I]**, in owner hours with a coding agent writing the first drafts and you reviewing, running and fixing. The slice numbers are the sums of the task hours in section 4. The spikes (`spikes.md`) are a separate line, because the package reaches you on Mon 23 Nov and they now run inside the calendar instead of before it.

| Slice | Full | Lite |
|---|---|---|
| A. Core | 15 | 15 |
| B. Engine | 15.5 | 14.5 |
| C. Panel and first tools | 13.5 | 12 |
| M1 | 3 | 3 |
| E. Depth | 24 | 9 |
| F. Hardening and submission | 20 | 18 |
| Spikes, net of the 2 hours already in T-A01 and T-A08 | 13 | 9 |
| **Total** | **about 104** | **about 81** |

Lite runs only W3 to W6, V1 and V2 (W1 and W2 change claims, not code, so they wait until after M1 and may be skipped). The calendar from Mon 23 Nov to Sat 19 Dec is 3.9 weeks, so Full needs about 27 hours a week and Lite about 21.

| Hours per week | Hours in total | Plan |
|---|---|---|
| Under 13 | Under about 50 | Even Lite will not fit. Decide on Mon 23 Nov: a smaller entry (Airlock rungs 1 and 2, `codegeist-final-answer.md`, section 8) or not entering. Do not start a build you cannot finish |
| 13 to 20 | About 50 to 78 | Lite is **below** its estimate (about 81 hours). Start Lite, run the cut order from the first week and skip W1 and W2. Decide on Mon 23 Nov whether you accept that the finish is at risk; the never-cut list (section 6) is what you protect |
| 20 to 26 | About 78 to 100 | **Lite from day one.** After M1, if it was on time, switch one Full feature back on at a time in the reverse of the cut order, and stop switching at G3 |
| Over 26 | Over about 100 | Start Full. Measure slice A by Fri 27 Nov. If slice A took more than 1.3 times its estimate, select Lite at G2 (Tue 1 Dec) |

`prd.md` and `architecture.md` say "start in Lite" when the hours are low. This table is the exact version: with the spikes counted, Lite needs about 21 hours a week and Full about 27 by my estimates. Let the measured hours from slice A overrule any of these numbers.

**How Lite is selected.** Set the flags in `src/core/features.ts` to the Lite column (`architecture.md`, section 12). The panel, the home page and the settings link hide what is off; the code stays. Do the selection once, in one pull request, and write the reason in `docs/CHANGES.md`.

**Lite is selected when any one is true.**
1. Your hours are under about 26 a week on Mon 23 Nov (the table above).
2. Slice A took more than 1.3 times its estimate (decided at G2, Tue 1 Dec).
3. On Sat 5 Dec (the checkpoint) merge and revert do not both work from the panel on the dev site, three times in a row.
4. More than three spikes are open on Wed 25 Nov (`spikes.md`, section 11).

**What changes in the story under Lite.** Delete the safety-net scene from the video and the safety-net bullet from the Devpost text; keep the limits text, which says Redline reviews what comes through it. The claim stays honest and the demo gets shorter.

---

## 4. Tasks

Estimates are owner hours (section 3). "Proof" lists the test folders under `app/test/` and the edge-case IDs from `edge-cases.md` that must be covered; the coverage test at T-E07 enforces them.

### 4.1 Slice A: core (Mon 23 to Fri 27 Nov). No Forge code.

| ID | Task | Files | Proof | Done when | h |
|---|---|---|---|---|---|
| T-A01 | Scaffold the repository | `app/package.json`, `tsconfig.json`, `.eslintrc.cjs`, `.prettierrc`, `vitest.config.ts`, `manifest.yml`, `src/index.ts`, `.github/workflows/ci.yml` | CI | The three commands pass on a stub test; `forge lint` accepts the manifest (V1, V2); CI is green on the first push | 1.5 |
| T-A02 | The contract in code | `src/core/types.ts`, `api.ts`, `errors.ts`, `limits.ts`, `features.ts`, `version.ts`, `ports.ts`, `keys.ts` | `service/errors`, `service/keys`, `service/features` | Every status, error code, risk reason, op, limit and key family in `data-model.md` exists under its exact name; a test lists the 20 codes and 12 key families | 1.5 |
| T-A03 | Document model | `core/adf/canonical.ts`, `known.ts`, `blocks.ts`, `plain.ts`, `readview.ts` | `adf/canonical`, `known`, `blocks`, `plain`, `readview` | Reading twice gives equal tokens; `blockRef` round-trips; display lines exist for every node kind; the read view stops at `READ_TEXT_BUDGET_CHARS` | 2 |
| T-A04 | Anchor resolution | `core/adf/resolve.ts` | `adf/resolve`; E-A01 to E-A06, E-A10, E-A12 | All three anchor kinds resolve; every anchor error carries its `details`; the input document is never mutated | 2 |
| T-A05 | Apply and Markdown | `core/adf/apply.ts`, `markdown.ts` | `adf/apply`, `adf/markdown`; E-A07 to E-A09, E-A13 to E-A16, E-A20, E-A22, E-B10, E-B12 | Unknown nodes are untouched; marks follow the rule; the Markdown subset works and everything else gives `UNSUPPORTED_MARKDOWN` | 2 |
| T-A06 | Diff, preserve report, risk | `core/adf/diff.ts`, `preserve.ts`, `risk.ts` | `adf/diff`, `preserve`, `risk`; E-A11, E-B14 | `removedPct` is computed from word diffs; the 11 reason codes and three tiers follow `adf-engine.md`, section 9 | 2 |
| T-A07 | Patches and three-way merge | `core/adf/patches.ts` | `adf/patches`; E-D04, E-D05 | Patches derive, revert plans classify every patch (clean, approximate, conflict, already undone) | 2 |
| T-A08 | Golden fixtures and engine properties | `test/fixtures/adf/F01-*.json` to `F14-*.json`, `test/golden/*`, `test/property/engine.test.ts` | `golden`, `property`; E-B01 to E-B13 | At least 10 fixtures pass by Fri 27 Nov; unknown nodes survive; at least 1,000 property runs of "diff then apply reproduces the after text" and "every produced document is valid" | 2 |

### 4.2 Slice B: engine (Sat 28 Nov to Tue 1 Dec)

| ID | Task | Files | Proof | Done when | h |
|---|---|---|---|---|---|
| T-B01 | Test support | `test/support/memory-store.ts`, `fake-jira.ts`, `fixtures.ts`, `builders.ts` | self-tests | `MemoryStore` implements every `Store` call (`putIfAbsent`, `ttl`, `transact`, paging at `KVS_PAGE`). `FakeJira` has permissions, `updated`, a changelog and a hook that injects an edit before or after a chosen call | 1.5 |
| T-B02 | Propose | `core/service/propose.ts`, `summary.ts`, `authorize.ts`, `lock.ts` (claims) | `service/propose`, `summary`, `authorize`, `idempotency`; E-A17 to E-A19, E-A21, E-E01 to E-E08, E-F01 to E-F03, E-F05 | Propose is idempotent, enforces caps, supersedes, and returns every error with its code | 2 |
| T-B03 | Plan and view | `core/service/plan.ts`, `view.ts` | `service/plan`, `service/view`; E-C01 to E-C05, E-C07 | Op states `ready`, `conflict`, `already-applied` are right; a view is built live while proposed and from patches afterwards | 1.5 |
| T-B04 | Merge | `core/service/merge.ts`, `lock.ts` (lock, intent, reconcile) | `service/merge`, `interleaving`; E-C06, E-C08 to E-C19, E-C21, E-F04 | The write protocol in `architecture.md`, section 8 holds; the harness injects at least 500 interleavings with 0 silent overwrites | 3.5 |
| T-B05 | Revert and reject | `core/service/revert.ts`, `reject.ts` | `service/revert`, `service/reject`, `property`; E-C15, E-D01 to E-D08, E-E09 | In at least 1,000 property runs, merge then revert restores the pre-merge tokens of the touched fields | 2 |
| T-B06 | Forge adapters | `adapters/forge-jira.ts`, `forge-kvs.ts`, `system-clock.ts`, `ulid-ids.ts`, `deps.ts` | adapter tests with a mocked `@forge/api`; one real run | Propose, merge and revert run on `SW-12` through a temporary resolver and `forge tunnel`; the answers to V4 and V6 are applied | 3 |
| T-B07 | Core resolvers | `resolvers/index.ts`, `guard.ts`, `issue.ts`, `changesets.ts`, `home.ts` | `service/authz` (partial); E-E10, E-F02, E-H06 | The guard maps `RedlineError` to the envelope; an unexpected exception logs only the operation name | 2 |

**G2 (Tue 1 Dec):** the engine works end to end on a real issue. Re-run the gallery and repository check, decide the Marketplace question (default no), and apply the capacity rule.

### 4.3 Slice C: panel and first tools (Wed 2 to Sat 5 Dec)

| ID | Task | Files | Proof | Done when | h |
|---|---|---|---|---|---|
| T-C01 | Panel scaffold | `static/panel/index.html`, `vite.config.ts`, `src/main.tsx`, `api.ts`, `strings.ts`, `a11y.ts`, `styles.css`, `mock/*` | build | `npm run build:panel` works; `npm run dev:panel` renders with `VITE_MOCK=1`; V11 is settled | 1.5 |
| T-C02 | Diff and cards | `DiffView.tsx`, `PreservePill.tsx`, `RiskLozenge.tsx`, `ProposalCard.tsx` | `ui`; E-I02, E-I07 | Markers `[- -]` and `[+ +]` as well as colour; risk reasons shown as the sentences in the copy deck | 2.5 |
| T-C03 | Issue panel states | `routes/IssuePanel.tsx`, `ConflictList.tsx`, `ErrorBanner.tsx`, `EmptyState.tsx` | `ui`; E-I04 to E-I06 | Screens S1 to S4 in `ux-flows.md` work, including out of date, conflict and the partial-merge button (Lite hides that button); S5 (history) comes in slice E | 3 |
| T-C04 | Undo and timeline | `RevertDialog.tsx`, `Timeline.tsx` | `ui`; E-I01, E-I03 | The inline undo dialog moves focus correctly and closes with `Esc`; the timeline lists proposal, merge, undo | 1.5 |
| T-C05 | Sample flow and home | `core/service/sample.ts`, `routes/Home.tsx`, resolvers `createSample`, `getHomeState` | `service/sample`; E-J02 to E-J04 | On a real site: create the sample, merge, undo, **Propose again**, both simulate buttons | 2.5 |
| T-C06 | First tools | `rovo/tools.ts` (`read_issue_for_edit`, `propose_changes`, `get_changeset`), manifest actions | `service/tools`; E-E05, E-E10, E-E11 | The three tools work from Rovo chat on the dev site | 2.5 |

**Checkpoint (Sat 5 Dec).** On the dev site, from the panel: create the sample, merge it, undo it, three times in a row. If any run fails, select Lite (section 3) and stop adding features.

### 4.4 M1 (Sun 6 Dec)

| ID | Task | Files | Proof | Done when | h |
|---|---|---|---|---|---|
| T-M01 | Clean-site install and loop | none (`deployment.md`) | rehearsal R1; E-J01, E-J05 to E-J07, E-J09 | Installed from the link on the second site by a site admin who is not a contributor; sample, merge and undo from the panel; a proposal from Rovo chat; if W2 passed, one from an outside client. Fix what failed | 3 |

### 4.5 Slice E: depth (Mon 7 to Sun 13 Dec)

Lite skips T-E01 to T-E03 and T-E05, and does a smaller T-E06 (about 3 hours) and T-E07 (about 2).

| ID | Task | Files | Proof | Done when | h |
|---|---|---|---|---|---|
| T-E01 | Versions and damage | `core/safety/versions.ts`, `damage.ts` | `safety`; E-G04 to E-G08, E-G10 | Versions are recorded only when tokens change, capped at `MAX_VERSIONS_PER_ISSUE`; damage is flagged at the thresholds | 2 |
| T-E02 | Events, scan and restore | `core/safety/events.ts`, `scan.ts`, `core/service/restore.ts`, `triggers/on-issue-updated.ts`, `scheduled-scan.ts`, `resolvers/safety.ts` | `safety`; E-G01 to E-G03, E-G09, E-G12 to E-G14, E-D09, E-D10 | Our own writes are skipped; a native edit on a protected issue flags damage within 60 seconds on the dev site, or **Check now** does | 3 |
| T-E03 | History tab | `HistoryTab.tsx`, `DamageBanner.tsx` | `ui`; rehearsal | **Protect this issue**, **Check now**, **Compare and restore**, **Restore this version** work on a real site | 2 |
| T-E04 | Redline Assistant and skill | manifest agent and `agent-files` prompt, `list_changesets` and `withdraw_changeset` in `rovo/tools.ts`, `app/skills/redline/SKILL.md` | `service/tools`; E-E12, E-E14; the eight checks in `agent-surface.md`, section 10 | The assistant runs transcripts A, B and C; it never claims a change is made before `get_changeset` says merged | 4 |
| T-E05 | Policy and settings | `core/service/settings.ts`, `admin.ts`, `static/settings/*`, `resolvers/admin.ts`, auto-merge in `propose.ts`, `LimitsLink.tsx` | `service/settings`, `service/admin`; E-C20, E-F05, E-K01 to E-K04 | Review mode, self-merge, safety net, retention, export, purge and diagnostics work; the limits link shows `submission.md`, section 6 | 4 |
| T-E06 | Benchmark | `bench/seed.ts`, `run-control.ts`, `run-redline.ts`, `rest-jira.ts`, `report.ts` | `npm run bench:*` | `bench:report` writes `bench/results/report.md` from a seeded run of 30 issues and the real-site interleaving trial (`submission.md`, section 8) | 5 |
| T-E07 | Corpora and gates | `bench/corpus/`, injection, XSS and safety-net corpora, `test/edge-coverage.test.ts`, the full `service/authz` matrix | `npm test` | Every P0 and P1 ID in `edge-cases.md` appears in a test title; the authorization matrix passes; the corpora pass | 4 |

**Stretch tasks** are done only if M1 was on time and T-E01 to T-E07 are done. In cut order, first cut first:

| ID | Task | Cut order | h |
|---|---|---|---|
| T-S01 | Teamwork Graph connector (only if the pool is claimed) | 1 | 6 |
| T-S02 | Run-level undo: everything one agent run changed | 2 | 4 |
| T-S03 | `log_finding` tool (not in the frozen contract; adding it needs `data-model.md` first) | 3 | 3 |
| T-S04 | Cross-project review queue | 4 | 3 |
| T-S05 | Lost-update heuristic | 5 | 3 |

**G3 (Sun 13 Dec):** freeze features and the manifest. Re-run the gallery and repository check and update `submission.md`, section 7.

### 4.6 Slice F: hardening and submission (Mon 14 to Sat 19 Dec)

Lite is 18 hours here instead of 20: T-F01 takes 4 hours (no safety-net scenario to rehearse) and T-F04 takes 6 (a video without the safety-net scene). R2 and R3 run in slice F's first week and R4 on Fri 18 Dec; of the 5 hours of T-F01, about 1.5 are R2, 1.5 are R3 and 2 are R4 **[I]**.

| ID | Task | Files | Proof | Done when | h |
|---|---|---|---|---|---|
| T-F01 | Clean-site rehearsals R2, R3, R4 | none | `deployment.md`, section 8 | Each run is timed; the median of three to the first redline is 3 minutes or less; R4 passes with someone who has only the README and the Devpost text | 5 |
| T-F02 | README and docs | `README.md`, `docs/*` | read-through | The README follows `submission.md`, section 14; section 6 is word for word the same everywhere | 1.5 |
| T-F03 | Final benchmark | `bench/results/*` | `bench:report` | Numbers in the README, story and video match the report | 1 |
| T-F04 | Video | outside the repository | `submission.md`, section 11 | Public by Fri 18 Dec, under 5:00, plays logged out | 7 |
| T-F05 | Devpost draft and images | outside the repository | `submission.md`, sections 4 and 12 | Complete, every bracket replaced | 3 |
| T-F06 | Release checklist and production | `deployment.md`, section 7; `security-privacy.md`, section 7 | checklists | Production deployed; install link tested from a fresh profile; audits clean | 1.5 |
| T-F07 | Submit | none | `submission.md`, section 15 | Devpost shows **Submitted**; every link clicked logged out | 1 |

---

## 5. Definition of done by milestone

| Milestone | Done means |
|---|---|
| **Slice A** (Fri 27 Nov) | At least 10 of 14 golden fixtures pass; unknown nodes survive; no Forge code exists in `src/core` |
| **G2** (Tue 1 Dec) | Propose, merge, revert, stale and rebase pass on `MemoryStore` and `FakeJira`; the Forge adapters work on one real issue; the interleaving and idempotency suites pass |
| **Checkpoint** (Sat 5 Dec) | Sample, merge and undo work from the panel three times in a row on the dev site |
| **M1** (Sun 6 Dec) | The loop runs on the clean second site, from the panel and from Rovo chat |
| **G3** (Sun 13 Dec) | Features and manifest frozen; every P0 and P1 edge case is tested; the benchmark has run once |
| **Submit** (Sat 19 Dec) | The checklist in `submission.md`, section 15 is fully ticked |

---

## 6. Cut order and what is never cut

**Cut first to last** (`prd.md`): Teamwork Graph connector; run-level undo; `log_finding`; cross-project review queue; lost-update heuristic; auto-merge; settings polish. After those, switch to Lite.

**Never cut:** the sample-issue button, the benchmark, the clean-site rehearsals, the video, the basic Rovo agent and the honest-limits text. These are what a judge can verify and what the criteria reward.

---

## 7. Risks

| # | Risk | Signal | Response |
|---|---|---|---|
| 1 | Hours are too few | Section 3 table on Mon 23 Nov; slice A actual hours on Fri 27 Nov | Lite from day one, or a smaller entry |
| 2 | The review layer grows | Slice C is not done on Sat 5 Dec | Ship Lite |
| 3 | A write path damages content (W4 fails, or a P0 case fails) | W4; the benchmark; any P0 failure | Stop. Fix before anything else. If it cannot be fixed, switch to Airlock rungs 1 and 2 |
| 4 | ADF edge cases | Fewer than 6 of 10 fixtures pass by Fri 27 Nov | Restrict to paragraphs, headings and lists, and fail safely on everything else |
| 5 | A close clone appears | Gallery and repository checks at G1, G2 and G3 | Compete on depth (rebase, undo, the benchmark); switch only per the written rules |
| 6 | Atlassian ships native diff and per-change approval | Weekly: ECO-1689, the changelog, the guardrails guide | Switch to Airlock |
| 7 | MCP fails (W2) | W2 | Rovo-first demo; no MCP claim; the pick stands |
| 8 | Update events are unreliable (W3) | W3 | "Scan now" plus hourly scan; keep the safety net out of the video |
| 9 | The judge path fails (admin toggle, empty site, first-use consent, team-managed project, no Rovo) | Any rehearsal failure | The sample button carries the whole story with no agent; fix `E-J` cases first |
| 10 | The rules or the form change | Re-read on Sun 13 Dec and Fri 18 Dec | Edit `submission.md` only |
| 11 | A Forge or Jira platform problem near the deadline | Deploys fail or behaviour changes after G3 | Freeze at G3; keep the last good production version; do not deploy after Sat 19 Dec except for a blocking bug |
| 12 | Video quality | First cut not ready on Wed 16 Dec | Cut the stretch scenes; a plain screen recording with clear narration is enough |
| 13 | Employer or internship rights to side work | A contract clause | Confirm in writing by Sun 13 Dec, before you submit |
| 14 | Eligibility or team rules on the Devpost page | Re-read the eligibility section | Check on Mon 23 Nov and again on Sun 13 Dec |
| 15 | Other commitments take the hours the plan assumed | Missing two Sunday reviews in a row | Drop to Lite and the cut order, and say so in `docs/CHANGES.md` |
