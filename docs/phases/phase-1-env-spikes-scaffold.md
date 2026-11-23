# Phase 1 · Environment, spikes and scaffold

**File:** `phases/phase-1-env-spikes-scaffold.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Mon 23 Nov 2026 · **For:** Rk and the coding agent that executes this phase

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** This is a standalone runbook: you need the spec files (cited by name and section) but not the other phase files. **(agent)** marks work the coding agent does; **(Rk)** marks work only the person can do (browser, accounts, site admin, recording, judgement). Work the checklists top to bottom, one task per pull request (`project-structure.md`, section 7). If a spec is wrong or silent, write one line in `docs/CHANGES.md` and take the most conservative reading; never rename anything in `data-model.md`.

---

## 0. Header

| Item | Value |
|---|---|
| Phase | 1 of 9: Environment, spikes and scaffold |
| Goal (done means) | A working developer site and CLI, the blocker spikes (`W4`, `V1`, `V2`) recorded with a decision at G1, a repository whose three commands and CI are green, a manifest that `forge lint` accepts, and the frozen contract present in code under its exact names |
| Dates and budget | Mon 23 – Tue 24 Nov. Task hours 3 (Full and Lite) plus about 3.25 spike hours (set-up 0.75, `W4` 2, `V1` and `V2` 0.5). Share of the time box: 3 % of task hours |
| Preconditions | You have read `readme.md` and answered its one question (solo? hours per week?). An Atlassian account, a GitHub account and Node 24 are available. The 16 spec files are downloaded |
| Specs implemented | `roadmap.md` sections 3 and 4.1; `spikes.md` sections 2, 6 (W4), 8 (V1, V2) and 10 (G1); `deployment.md` section 2; `project-structure.md` sections 1 to 7; `data-model.md` section 1 to 3 (for T-A02); `architecture.md` sections 5, 6 and 12 |
| Roadmap tasks | T-A01, T-A02. Sub-steps P1-01 to P1-03 are the spike and set-up work from `spikes.md` |
| Full or Lite | Identical. Select Lite today if your answer to the hours question puts you under about 26 hours a week (`roadmap.md`, section 3); selecting it changes flags in `features.ts` only |

## Plan at a glance

The whole roadmap, so a reader who opens only this file still sees it. Task hours are owner hours from `roadmap.md`, section 3 (Full 91, Lite 71.5); spike hours are separate.

| # | Phase | Goal | Dates (IST) | Task hours Full / Lite | Share | Ends with |
|---|---|---|---|---|---|---|
| 1 | Environment, spikes and scaffold | Dev site, `W4`, `V1`, `V2`, the repository, CI and the contract in code | Mon 23 – Tue 24 Nov | 3 / 3 | 3 % | `phase-1-done`; **G1 Mon 23 Nov** |
| 2 | Document engine | The pure ADF core passes the golden fixtures; spikes `W3`, `W5`, `W6` | Tue 24 – Fri 27 Nov | 12 / 12 | 13 % | `phase-2-done` (slice A done) |
| 3 | Service core and Forge adapters | Propose, merge, revert on fakes, then on one real issue; `W1`, `W2` (Full) | Sat 28 Nov – Tue 1 Dec | 15.5 / 14.5 | 17 % | `phase-3-done`; **G2 Tue 1 Dec** |
| 4 | Panel, first tools and clean-site M1 | Diff UI, sample flow, three Rovo tools, install on a second site | Wed 2 – Sun 6 Dec | 16.5 / 15 | 18 % | `checkpoint` Sat 5 Dec, `m1` and `phase-4-done` Sun 6 Dec |
| 5 | Safety net | Versions, damage flags, events, scan, history tab (skipped in Lite) | Mon 7 – Wed 9 Dec | 7 / 0 | 8 % | `phase-5-done` |
| 6 | Assistant, policy and settings | Rovo agent and skill file, review modes, export, purge (Lite: agent only) | Wed 9 – Fri 11 Dec | 8 / 4 | 9 % | `phase-6-done` |
| 7 | Benchmark, corpora and freeze | The evidence, the coverage gate, the freeze | Fri 11 – Sun 13 Dec | 9 / 5 | 10 % | `phase-7-done`, `g3-freeze`; **G3 Sun 13 Dec** |
| 8 | Hardening and release | Rehearsals R2 and R3, README, final benchmark, production release | Mon 14 – Thu 17 Dec | 7 / 6 | 8 % | `phase-8-done` |
| 9 | Video, Devpost and submit | Rehearsal R4, video public Fri 18 Dec, submit Sat 19 Dec | Thu 17 – Sat 19 Dec | 13 / 12 | 14 % | `submitted` |

### Preconditions, checked

| Must be true | Check |
|---|---|
| Node 24 is installed | `node -v` prints `v24.x` |
| You can log in to Forge | `forge --version` prints a version; `forge login` completes |
| The spec files are in hand | 16 `.md` files from `redline-build-spec.zip` |

---

## 1. Tasks

### P1-01 · One-time set-up (about 45 minutes) · **(Rk)** · 0.75 h

Source: `spikes.md`, section 2, and `deployment.md`, section 2. The commands are there; this list is the order and the checks.

**Steps.**

1. [ ] Install the Forge CLI: `npm install -g @forge/cli`, then `forge login`. If a flag differs from the spec, run `forge --help` and note the difference in `docs/CHANGES.md`.
2. [ ] Provision a free developer site (`forge site provision`, `spikes.md` section 2 step 1) and create a software project with key `SW`. Make sure Rovo is active on it.
3. [ ] Create an API token for your account and export `JIRA_BASE_URL`, `JIRA_EMAIL` and `JIRA_API_TOKEN` in your shell. Never write them to a file that is committed.
4. [ ] Create the repository: `mkdir redline && cd redline && git init`; `mkdir -p docs app spikes/scripts spikes/fixtures`; copy the 16 spec files into `docs/`; add a root `.gitignore` containing `node_modules`, `.env`, `build`, `dist`, `coverage` and `spikes/app/node_modules`; commit as `docs: add Redline build specification 1.0.0`.
5. [ ] Build the test issue `SW-12` by hand in the Jira editor with every feature listed in `spikes.md` section 2 step 5, and attach a PDF, a PNG and a text file. Use no real names or data.
6. [ ] Save `spikes/fixtures/SW-12.before.json` with the `curl` command in `spikes.md` section 2 step 6, save `spikes/scripts/count-nodes.mjs` (code in step 7) and test the reset command (step 8).
7. [ ] Create `spikes/results.md` from the template in `spikes.md`, section 9.

**Done when.** `node spikes/scripts/count-nodes.mjs spikes/fixtures/SW-12.before.json` prints node types that include a table, a mention, a media node and a code block, and `attachments` is 3; `git log --oneline` shows the docs commit.

### P1-02 · Spike W4 and the V1 and V2 checks (about 2.5 hours) · **(Rk)** · 2.5 h

Source: `spikes.md`, section 6 (W4) and the V1 and V2 rows of section 8. `W4` is the blocker for the write path: do not build the merge on a write that damages what it does not touch. Latest date: Mon 23 Nov, evening (`spikes.md`, section 11).

**Steps.**

1. [ ] Volatile attributes: fetch `SW-12` twice a minute apart and `diff` the two `description` values (W4 step 1). Write every attribute that changed by itself into `spikes/results.md` as a candidate for `VOLATILE_ATTRS`.
2. [ ] No-op `PUT` of the unchanged description, fetch again and `diff` (steps 2 and 3). Attachment count and ids, `summary`, `labels` and `priority` must be identical to `SW-12.before.json`, and `updated` must have changed. Confirm in the browser that the inline image, mentions and table still render.
3. [ ] One call, two fields: `PUT` with `fields.description` and `update.labels` in a single request, then remove the label (step 4, V6).
4. [ ] Fetch `/rest/api/3/issue/SW-12/changelog` and record `field`, `fromString`, `toString`, order and paging for a description change (step 5, V6). Try the search, `mypermissions`, `project/search?action=create` and create-issue calls in step 6 and record each response shape.
5. [ ] Create the 14 golden issues `F01` to `F14` in the editor (step 7). Save each description as `F01-plain.json`, `F02-marks.json` and so on with names and ids replaced. At least `F01` to `F10` today; the rest by Thu 26 Nov. They are copied into `app/test/fixtures/adf/` in phase 2.
6. [ ] `V1` and `V2`: in `spikes/app/` run `forge create` (Jira issue panel, Custom UI template), then `forge lint`. Record the accepted shapes for `jira:globalPage`, `jira:projectSettingsPage`, `trigger` and handler paths (`V1`), and the runtime name and memory (`V2`; the spec assumes 512 MB).

**Done when.** `spikes/results.md` has a W4 block with pass or fail, the `VOLATILE_ATTRS` list, the changelog shape, and V1 and V2 answers. On a pass, attachments, inline media and the other fields all survived the description-only `PUT`. On a fail you stopped and wrote the failure down (see the decision table in P1-03).

### P1-03 · Gate G1: decide, freeze the scopes, check the neighbours (about 1 hour) · **(Rk)** · 1 h

Source: `spikes.md`, section 10, and `roadmap.md`, sections 1 and 3. G1 is Mon 23 Nov. Spikes you have not finished follow the latest dates in `spikes.md`, section 11; this task decides with the results in hand.

**Steps.**

1. [ ] Apply the decision table in `spikes.md`, section 10: a `W4` failure is a blocker and, if it cannot be fixed before Fri 27 Nov, the switch to Airlock rungs 1 and 2 in `codegeist-final-answer.md`, section 8; a result not in the table does not change the pick.
2. [ ] Gallery check (30 minutes): search the Codegeist 2026 project gallery on Devpost with the terms in `spikes.md`, section 9 (template). Then open the `agent-change-gate` repository's commit list and record the last commit date and whether any commit adds a text diff, a merge or a revert. Write both into `spikes/results.md` under the G1 headings, including 'gallery empty' if it is.
3. [ ] Select Lite or Full with the capacity rule in `roadmap.md`, section 3, and write the choice in `docs/CHANGES.md` with the hours you can give.
4. [ ] Freeze the `permissions` block of the manifest: four scopes (`read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`), no `permissions.external`. A later scope change forces admin re-consent and a major version.

**Done when.** `spikes/results.md` contains 'Decision at G1' with one of: stay, switch, or reassess; the gallery and repository notes; `docs/CHANGES.md` has the Lite or Full line.

### T-A01 · Scaffold the repository · **(agent)** · 1.5 h

*Source: `roadmap.md`, task T-A01. Roadmap proof: CI. Roadmap done-when: The three commands pass on a stub test; `forge lint` accepts the manifest (V1, V2); CI is green on the first push*

**Files.**

- [ ] `app/package.json`
- [ ] `app/package-lock.json`
- [ ] `app/tsconfig.json`
- [ ] `app/.eslintrc.cjs`
- [ ] `app/.prettierrc`
- [ ] `app/vitest.config.ts`
- [ ] `app/manifest.yml`
- [ ] `app/src/index.ts`
- [ ] `app/agent/prompts/redline-agent.txt`
- [ ] `app/agent/icons/redline.svg`
- [ ] `app/test/smoke.test.ts`
- [ ] `.github/workflows/ci.yml`

**Steps.**

1. [ ] `cd app && npm init -y`; set `"type": "module"` and the `scripts` block exactly as in `project-structure.md`, section 3 (`typecheck`, `lint`, `test`, `test:watch`, `test:ui`, `build:panel`, `build:settings`, `build`, `dev:panel`, `forge:lint`, `forge:deploy`, `bench:seed`, `bench:control`, `bench:redline`, `bench:report`).
2. [ ] Install with `npm install <name>` (never hand-write versions): runtime `@forge/api @forge/kvs @forge/resolver diff node-diff3 markdown-it zod ulid`; dev dependencies as listed in `project-structure.md`, section 3. Commit `package-lock.json`.
3. [ ] Write `tsconfig.json` and `vitest.config.ts` as in `project-structure.md`, section 4 (strict, `noUncheckedIndexedAccess`, no path aliases; coverage thresholds 85/85/75 on `src/core/**`).
4. [ ] Write `.eslintrc.cjs` as in section 4 including the `src/core` override that bans `@forge/*`, `**/adapters/*`, `**/resolvers/*`, `**/rovo/*`, `**/triggers/*`, `**/static/*`, `Date.now`, `Math.random`, `crypto.randomUUID` and `new Date()` with no arguments. Prove it works: create `app/src/core/_probe.ts` containing `import '@forge/api';`, run `npm run lint` (it must fail), then delete the probe.
5. [ ] (Rk) `forge register redline` inside `app/` (best known; if the CLI has none, use the `forge create` fallback in `deployment.md`, section 2) and put the printed app id into `manifest.yml`.
6. [ ] Write `manifest.yml` from the target shape in `project-structure.md`, section 6 (modules `jira:issuePanel` key `redline-issue-panel`, `jira:globalPage` key `redline-home`, `jira:projectSettingsPage` key `redline-project-settings`, `trigger`, `scheduledTrigger` with `interval: hour`, `rovo:agent`, `rovo:mcp`, the five `action` entries and the `function` list; the four scopes; no `permissions.external`; runtime as recorded for V2).
7. [ ] Write `src/index.ts` exporting exactly the eight handlers named in the manifest: `resolver`, `onIssueUpdated`, `scheduledScan`, `readIssueForEdit`, `proposeChanges`, `getChangesetTool`, `listChangesetsTool`, `withdrawChangesetTool`. Each is a stub that throws an Error whose message starts with `not implemented` and names the task that replaces it (`T-B07` for `resolver`, `T-E02` for the two triggers, `T-C06` for the first three tools, `T-E04` for the other two). No stub is left after those tasks.
8. [ ] Create the files the manifest names so `forge lint` passes: a one-line `agent/prompts/redline-agent.txt` (placeholder, replaced by `T-E04`), any valid `agent/icons/redline.svg`, and, if `forge lint` reports a missing resource path, create `static/panel/build` and `static/settings/build` each with a placeholder `index.html` on your machine only (they are git-ignored, so CI never needs them; `T-C01` replaces them with real builds).
9. [ ] `test/smoke.test.ts` with one test, `it('smoke: the test runner runs', () => expect(1 + 1).toBe(2))`.
10. [ ] `.github/workflows/ci.yml` from `project-structure.md`, section 6, reduced for this phase: `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`. Leave the `--coverage`, `npm run build`, `playwright install` and `npm run test:ui` steps as comments marked `# enable at T-A08` and `# enable at T-C01` (assumption 1).
11. [ ] Push to GitHub. No secret is needed in CI yet; `FORGE_EMAIL` and `FORGE_API_TOKEN` are used only by a later deploy job (`deployment.md`).

**Named tests (not tied to an edge case).**

- [ ] `smoke: the test runner runs` in `app/test/smoke.test.ts`

**Done when.** `cd app && npm run typecheck && npm run lint && npm test` pass; the `_probe.ts` check failed before deletion; `forge lint` accepts the manifest (Rk pastes the output into the V1 and V2 rows of `spikes/results.md`); CI is green on the first push; `git ls-files` shows no `.env` and no token.

### T-A02 · The contract in code · **(agent)** · 1.5 h

*Source: `roadmap.md`, task T-A02. Roadmap proof: `service/errors`, `service/keys`, `service/features`. Roadmap done-when: Every status, error code, risk reason, op, limit and key family in `data-model.md` exists under its exact name; a test lists the 20 codes and 12 key families*

**Files.**

- [ ] `app/src/core/types.ts`: All shared types (engine, persistence). Exports: `Change`, `FieldSet`, `Changeset`, `VersionRecord`, ….
- [ ] `app/src/core/api.ts`: API shapes for panel and tools. Exports: `ApiResult`, `ChangesetView`, `ProposeResult`, `ReadIssueOutput`.
- [ ] `app/src/core/errors.ts`: `RedlineError` and per-code metadata (retryable, default hint). Exports: `RedlineError`, `ERROR_META`, `toApiError()`. Test: `test/service/errors.test.ts`.
- [ ] `app/src/core/limits.ts`: Every constant in the limits table. Exports: `MAX_OPS`, `FIELD_MAX_BYTES`, ….
- [ ] `app/src/core/features.ts`: Feature flags (Full and Lite). Exports: `FEATURES`, `type Features`. Test: `test/service/features.test.ts`.
- [ ] `app/src/core/version.ts`: Versions. Exports: `CONTRACT_VERSION = '1.0.0'`, `SCHEMA = 1`.
- [ ] `app/src/core/ports.ts`: Ports (see `architecture.md`, section 5). Exports: `JiraPort`, `JiraClient`, `Store`, `Clock`, `IdGen`, `Logger`, `Deps`.
- [ ] `app/src/core/keys.ts`: One builder per KVS key family and a prefix helper. Exports: `keys.cs(issueId, id)`, `keys.q(...)`, `keys.lock(issueId)`, …. Test: `test/service/keys.test.ts`.
- [ ] `app/test/service/errors.test.ts`
- [ ] `app/test/service/keys.test.ts`
- [ ] `app/test/service/features.test.ts`
- [ ] `app/test/service/contract.test.ts`

**Steps.**

1. [ ] `limits.ts`: one `export const` per row of the limits table in `data-model.md`, section 1.7, with the exact names and values (`MAX_OPS` 50, `MAX_FIND_CHARS` 2000, `READ_TEXT_BUDGET_CHARS` 40000, `LOCK_TTL_SECONDS` 90, `RECONCILE_AFTER_SECONDS` 120, `KVS_PAGE` 20, and the rest). No literal limit appears anywhere else in `src`.
2. [ ] `version.ts`: `CONTRACT_VERSION = '1.0.0'` and `SCHEMA = 1`.
3. [ ] `types.ts` and `api.ts`: the engine, persistence and API types in `data-model.md`, sections 2.1 to 2.3, including the union types for statuses (7), ops (6), fields (4), risk tiers (3), risk reasons (11) and `via` (4). Type-only; no logic.
4. [ ] `errors.ts`: the `ErrorCode` union of the 20 codes in `data-model.md`, section 1.3; `ERROR_META` with `retryable` and a default `hint` for each; `class RedlineError extends Error` with `code`, optional `details` and optional `retryAfterSec`; `toApiError(e: RedlineError)` returning the `ApiError` envelope of `data-model.md`, section 2.3 (code, message, hint, retryable, details; never a stack). There is no 21st error code: an unexpected exception is handled by the `guard` wrapper in `T-B07` (it logs the operation name and rejects with a generic `Error`), not by `errors.ts` (`api-spec.md`, section 2.1).
5. [ ] `ports.ts`: `JiraPort`, `JiraClient`, `Store`, `Clock`, `IdGen`, `Logger` and `Deps` as specified in `architecture.md`, section 5. Interfaces only.
6. [ ] `keys.ts`: one builder per storage key family in `data-model.md`, section 3 (12 families: `cs`, `q`, `snap`, `ver`, `vlast`, `prot`, `cfg`, `req`, `metrics`, `lastwrite`, `dmg`, `lock`) exposed as `keys.cs(issueId, id)`, `keys.q(...)`, `keys.lock(issueId)` and so on, plus a `prefix(family, ...)` helper. A changeset id is `cs_{issueId}_{ULID}`.
7. [ ] `features.ts`: `FEATURES_FULL`, `FEATURES_LITE` and `FEATURES` per `architecture.md`, section 12. Lite switches off `safetyNet`, `partialMerge`, `autoMerge`, `reviewQueue`, `versionsUi`, `settingsPage` and `exportPurge`. Set `FEATURES` to the selection you made in P1-03.
8. [ ] `test/service/contract.test.ts`: reads `docs/data-model.md`, extracts the names in the backticks of sections 1.1 to 1.7 and asserts each exists in code. This is the guard that keeps spec and code from drifting.

**Named tests (not tied to an edge case).**

- [ ] `errors: ERROR_META has an entry for each of the 20 error codes` and `errors: no code is missing from or extra in data-model.md section 1.3`
- [ ] `errors: toApiError keeps the code and details and never includes a stack`
- [ ] `keys: one builder exists for each of the 12 key families`
- [ ] `keys: every key a family builds starts with that family's prefix`
- [ ] `features: FEATURES_LITE turns off exactly the seven flags in architecture.md section 12`
- [ ] `contract: statuses, ops, risk reasons and limits in code equal the names in data-model.md`

**Done when.** `npm test` passes `errors`, `keys`, `features` and `contract` tests; a test lists the 20 codes and the 12 key families; renaming any one in code fails `contract.test.ts`.

---

## 2. Real-world engineering concerns

| Concern | Mechanism | Proof |
|---|---|---|
| Secrets never reach the repository | `.gitignore` covers `.env`; API token only in the shell; CI has no secrets in this phase | `git ls-files \| grep -i env` returns nothing; review the first push |
| The core stays pure from the first file | ESLint `no-restricted-imports` and `no-restricted-properties` on `src/core` (`project-structure.md`, section 4) | The `_probe.ts` lint failure in T-A01 |
| Errors never leak content | `toApiError` never includes a stack; `guard` (T-B07) turns unexpected exceptions into a generic `Error` with no content and logs only the operation name | `errors: toApiError ...` test here; `guard: an unexpected exception ...` test in phase 3 |
| Contract drift | `contract.test.ts` compares code names with `docs/data-model.md` | The test fails if either side changes alone |
| Scope and egress freeze | Four scopes, no `permissions.external` in `manifest.yml` | A grep in the release checklist (`deployment.md`, section 7); `forge lint` |

---

## 3. Definition of done

- [ ] `cd app && npm run typecheck && npm run lint && npm test` all exit 0.
- [ ] `forge lint` accepts `app/manifest.yml` and the output is pasted in `spikes/results.md` (V1 and V2).
- [ ] CI shows a green run for the first push.
- [ ] `app/src/core/errors.ts` exports 20 codes and `keys.ts` exports 12 families; `contract.test.ts` passes.
- [ ] `spikes/results.md` has the W4 block (pass or fail, `VOLATILE_ATTRS` list, changelog shape) and the V1 and V2 answers.
- [ ] At least `F01` to `F10` exist as JSON files outside the repository's `app/` folder or in `spikes/fixtures/` (they move in phase 2).
- [ ] 'Decision at G1' is written, with the gallery and `agent-change-gate` notes and the Lite or Full choice.
- [ ] Tag `phase-1-done` exists on `main`.

---

## 4. Risks and blockers

| Risk | Likelihood and sign | Mitigation | Fallback |
|---|---|---|---|
| W4 shows the description-only `PUT` damages attachments or media | Unlikely; fails visibly in the browser and in `count-nodes` | Stop; follow the G1 table; check whether a field other than `description` was sent | Switch to Airlock rungs 1 and 2 per `codegeist-final-answer.md`, section 8 |
| `forge register` or `forge site provision` flags differ from the spec | Likely; `forge` prints usage | Run `forge --help`; use the `forge create` fallback in `deployment.md`, section 2 | Note the real command in `docs/CHANGES.md` |
| `forge lint` rejects the manifest shape for a module (V1) | Moderate | Fix with the shape that `forge create` generates; keep the key names in `project-structure.md` | Drop the module that blocks and re-add it in its own phase |
| Node 24 is missing on the CI image | Low | Use Node 22 in CI (`project-structure.md`, section 6) | None needed |
| The 14 fixtures take longer than planned | Moderate | Do `F01` to `F10` first | T-A08 only needs 10 by Fri 27 Nov |

---

## 5. Time budget

- **Hours:** 3 task hours (Full and Lite) plus about 3.25 spike hours. **Days:** Mon 23 – Tue 24 Nov. **Share of the time box:** 3 % of task hours.
- **If it runs long (1.5 rule, `roadmap.md`, section 2):** the spike hours are the flexible part. Cut first: `F11` to `F14`, then the search and create-issue calls in W4 step 6 (keep the no-op `PUT` and the changelog). Slice A does not need them until `T-A08`.
- **Never cut:** the no-op `PUT` check, the attachment-survival check, the lint probe, the `contract.test.ts` guard, the G1 decision line.

---

## 6. Handoff

**The next phase can assume:**

- Phase 2 can import every name in `data-model.md` from `app/src/core/types.ts`, `errors.ts`, `limits.ts`, `keys.ts`, `ports.ts` and `features.ts`.
- `npm run typecheck`, `lint` and `test` work and run in CI; the `src/core` purity rule is enforced.
- `spikes/results.md` holds the `VOLATILE_ATTRS` list that `canonical.ts` needs, and `SW-12` plus at least 10 fixtures exist.
- Lite or Full is selected and written down.

**Commit message pattern:** `type(scope): T-xxx short text` (for example `feat(core): T-A02 contract in code`).

**Tag this phase when the definition of done is true:**

```bash
git add -A && git commit -m "chore: phase 1 done"
git tag phase-1-done
git push origin main --tags
```

**`docs/CHANGES.md` line to write:** `Mon 23 Nov: phase 1 done. Lite or Full: <choice>, hours per week: <n>. W4 <pass|fail>. VOLATILE_ATTRS: <list>.`

---

## 7. Assumptions logged

1. CI runs only typecheck, lint and test in this phase. The spec's CI file also runs `npm run build`, coverage and `test:ui`, which cannot pass before the panel (`T-C01`) and the engine (`T-A08`) exist.
2. The repository root is `redline/` with `docs/` holding the 16 spec files and `app/` the Forge app, as in `project-structure.md`, section 1.
3. `forge register redline` is the best-known way to obtain the app id; the fallback is `forge create` and copying the id.
4. Handler stubs throw instead of returning data, so a forgotten stub fails loudly rather than silently.

---

## 8. Spec issues found

- `roadmap.md` T-A01 lists `eslint.config.js`, but `project-structure.md` (sections 1 and 4) and the `lint` script use `.eslintrc.cjs`. This phase uses `.eslintrc.cjs`; `roadmap.md` was corrected to match.
- `project-structure.md`, section 6, CI runs `npm run build`, coverage and `npm run test:ui` from the first push, while `roadmap.md` T-A01 asks for CI green on the first push. Resolved by assumption 1.
