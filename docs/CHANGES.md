# Redline · Change and Decision Log

This file records architecture decisions, deviations from specs, cut order choices, and phase transitions.

---

## Phase 1 Transition
- Date: Mon 23 Nov 2026
- Status: Phase 1 Done
- Build Choice: Full
- Estimated capacity: 30 hours/week
- Contract: Version 1.0.0, Schema 1 frozen. 20 error codes, 12 key families, 7 statuses, 11 risk reasons.
- Scopes: 4 frozen scopes (`read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`), no external egress.

---

## Phase 2 Transition
- Date: Wed 25 Nov 2026
- Status: Phase 2 Done (Slice A: Document Engine)
- Fixtures passing: 14 of 14 golden fixtures
- Document Engine: Pure ADF core implemented in `app/src/core/adf/` (canonical, known, blocks, plain, readview, resolve, apply, markdown, diff, preserve, risk, patches, merge).
- Preserve & Word-level diff: Refined `computeRemovedPct` using block pairing (`diffArrays`) and intra-block word diffs (`diffWordsWithSpace`) per adf-engine.md section 9.
- Property Tests: 1,000+ runs passing for lossless diff (P1) and valid ADF invariants (P2).
- Edge Case Coverage: E-A01 to E-A06, E-A09 to E-A12, E-A15, E-A16, E-B10, E-D04, E-D05 verified.
- Security & Invariants: Zero `@forge` imports in `src/core`, zero egress, structural sharing, fail-closed anchor resolution.

---

## Phase 3 Transition (Gate G2)
- Date: Wed 9 Dec 2026
- Status: Phase 3 Core, Adapters & Core Resolvers Implemented (Slice B)
- Interleaving Harness: `520` distinct schedules executed (`silent_overwrites=0`, `flagged=42`).
- Idempotency Suite: All 14 idempotency scenarios passing (`test/idempotency/` + `test/service/revert.test.ts`).
- Revert Property Tests: `P4` (`1000` runs) and `P5` (`1000` runs) passing.
- Test & Coverage Verification: `39` test files, `266` passing tests (`1` deferred `T-E05` skip), `90.33%` lines, `96.71%` functions, `76.42%` branches.
- SDK & Adapter Findings: `@forge/kvs` SDK confirms `ttl: { value: number, unit: 'SECONDS' }` object shape and `FAIL_IF_EXISTS` throwing `ForgeKvsAPIError` (`409` / `KEY_ALREADY_EXISTS`); applied in `ForgeKvsStore` and `ForgeJira`.
- Core Resolvers: 9 of 22 resolvers registered behind `guard` with strict `zod` schemas and `context.accountId` identity; `0` `@forge/*` imports in `src/core/`.
- Note: Automated test & CI suite passes offline via `MemoryStore`/`FakeJira` and mocked `@forge/*` unit tests; interactive Jira Cloud `forge tunnel` verification on `SW-12` awaits site deployment by Rk.
- Build Choice: Full (`FEATURES_FULL`). Marketplace: no.

---

## Phase 5 Transition
- Date: Mon 15 Dec 2026
- Status: Phase 5 Safety Net Implemented (`T-E01` to `T-E03`)
- Safety Core & Triggers: Added `damage.ts`, `versions.ts`, `events.ts`, `scan.ts`, `service/restore.ts`, `triggers/on-issue-updated.ts`, `triggers/scheduled-scan.ts`, and `resolvers/safety.ts` (resolvers 11–17 of 22 registered).
- Safety Corpus & Tests: 40 fixture pairs in `app/test/fixtures/safety/`, `46` Vitest test files (`315` passed, `1` skipped `T-E05`), and `24` passing Playwright UI/axe specs including `test/ui/history.spec.ts`.
- UI: Added `DamageBanner.tsx` and `HistoryTab.tsx` (protection controls, version timeline, diff preview, field-selective restore, and undoable restore changesets).
- Note: Live Jira Cloud `avi:jira:updated:issue` delay measurement and `SW-12` rehearsal remain pending live site deployment by Rk (`spikes/results.md`).

---

## Phase 6 Transition
- Date: Tue 15 Dec 2026
- Status: Phase 6 Assistant, Policy, and Settings Implemented (`T-E04`, `T-E05`)
- Agent & Skill: Verified `app/agent/prompts/redline-agent.txt` matches `agent-surface.md` section 3.1; created `app/skills/redline/SKILL.md` matching section 4.
- Resolvers & Policy: Registered all `22` of `22` resolvers (`admin.ts`: `getSettings`, `saveSettings`, `exportHistory`, `purgeData`, `getDiagnostics`); implemented `settings.ts`, `admin.ts`, and `auto_merge_low` policy (`E-C20`) in `propose.ts`.
- UI & Tests: Added `LimitsLink.tsx` matching `submission.md` section 6, built `app/static/settings` Custom UI (`SettingsPage.tsx`), and verified `48` Vitest suites (`336` passed) + `27` Playwright UI/axe specs (including `test/ui/settings.spec.ts`).
- Note: Live Jira Cloud site acceptance checks (Transcripts A/B/C and Devpost settings walkthrough) remain pending live `forge deploy` by Rk (`spikes/results.md`).

---

## Phase 7 Transition (T-E06 & T-E07 Offline Gates)
- Date: Wed 16 Dec 2026
- Status: Benchmark tooling (`T-E06`) & Corpora/Gates (`T-E07`) implemented and verified offline on `feature/phase-7-benchmark-corpora-freeze`
- Benchmark Suite (`app/bench/`): Implemented `RestJira` (`rest-jira.ts`), 30-issue golden corpus (`edits.ts`), `seed.ts`, `run-control.ts`, `run-redline.ts` (including `--interleave 30` and control-label guard), `report.ts` (publishable paragraph with zero `FILL` markers), and `test/service/bench-port.test.ts`. Offline run across all 30 specs passed with `0` Redline content losses vs non-zero losses on naive Markdown round-trip control.
- Coverage & Authz Gates: Added `test/edge-coverage.test.ts` (every P0/P1 test-folder ID verified in `test/`), `test/fixtures/injection.json` (12 payloads) & `test/service/injection.test.ts`, strict `http:`/`https:`/`mailto:` link checks in `test/ui/xss.spec.ts`, `.github/workflows/ci.yml` `dangerouslySetInnerHTML` grep gate, `test/service/forge-jira.test.ts` (`E-H04`/`E-H05`), and dynamic 5-identity matrix across all 22 `registeredNames` + 5 tools + project isolation in `test/service/authz.test.ts`.
- Numbers at G3:
  - `GOLDEN fixtures=14 checks_per_fixture=6 extra_assertions=2`
  - `PROPERTY P2 runs=1000`
  - `PROPERTY P4 runs=1000`
  - `PROPERTY P5 runs=1000`
  - `INTERLEAVINGS schedules=520 silent_overwrites=0 flagged=42`
  - `IDEMPOTENCY scenarios=14 passed=14`
  - `SAFETY-CORPUS pairs=40 passed=40`
- Manifest Freeze Check: `git diff phase-6-done -- app/manifest.yml` empty (4 frozen scopes, no `permissions.external`).
- Remaining for `(Rk)`: Configure `app/.env` + second Jira writer token, run live Jira Cloud `npm run bench:seed / control / seed --reseed / redline / redline -- --interleave 30 / report`, complete `P7-01` gallery/repo review, and tag `phase-7-done` & `g3-freeze`.

---

## Phase 8 Transition (Hardening, README & Audit Checks — Agent Deliverables)
- Date: Wed 16 Dec 2026
- Status: Agent documentation, license, and audit checks complete (`T-F02`, `T-F03`, `T-F06` static checks); live Jira Cloud rehearsals (`T-F01` R2/R3), `forge lint` auth, and production `forge deploy -e production` await Rk credentials.
- License & Version: Added MIT `LICENSE` at repo root and `"license": "MIT"` in `app/package.json`; version verified at `1.0.0` in both `app/package.json` and `app/src/core/version.ts`.
- Honest Limits Sync: Unified `SUBMISSION_LIMITS_TEXT` in `app/static/panel/src/strings.ts`, `app/static/panel/src/components/LimitsLink.tsx`, `README.md`, and `docs/submission.md`; verified by `app/test/release-hygiene.test.ts`.
- Supply Chain & Hygiene (`npm audit --omit=dev --audit-level=high` on Wed 16 Dec 2026):
  - High/critical runtime vulnerabilities: `0` (`7` moderate transitive findings only: `css-what`, `glob`, `minimatch`).
  - Runtime dependency licenses: `diff@9.0.0` (BSD-3-Clause), `markdown-it@15.0.3` (MIT), `node-diff3@4.0.0` (MIT), `ulid@3.0.2` (MIT), `zod@4.6.7` (MIT), `@forge/api@8.5.1` / `@forge/kvs@2.1.3` / `@forge/resolver@2.0.2` (Atlassian Forge SDK `LICENSE.txt`).
  - Dangerous sinks grep (`static/panel/src`, `static/settings/src`, `src`): `0` matches.
  - Secrets `git grep`: `0` matches.
  - `npx forge lint`: Blocked only on interactive Forge CLI login (`Not logged in`).
- Claim / Value / Source Table (`T-F03`):

| Claim | Value | Source |
|---|---|---|
| Golden fixtures passing | `14` (`6` checks each + container/atom assertions) | `app/test/golden/golden.test.ts` (`GOLDEN fixtures=14 checks_per_fixture=6 extra_assertions=2`) |
| Property tests passing | `P2=1000`, `P4=1000`, `P5=1000`, `P3=200` | `app/test/property/engine.test.ts` & `revert.test.ts` |
| Interleaving schedules | `520` schedules (`silent_overwrites=0`, `flagged=42`) | `app/test/interleaving/interleaving.test.ts` |
| Idempotency scenarios | `14` passed (`14/14`) | `app/test/idempotency/idempotency.test.ts` & `idempotency-merge.test.ts` |
| Safety-net corpus | `40` pairs (`40/40` passed) | `app/test/safety/damage.test.ts` |
| Full automated test & coverage | `53` files / `361` passing Vitest tests (`89.66%` lines, `96.7%` functions, `76.31%` branches); `28` Playwright specs (`0` axe violations) | `npm test -- --coverage`, `npm run test:ui` |
| Offline 30-issue benchmark | `0` Redline content losses outside edit vs lossy naive control | `app/test/service/bench-port.test.ts` |
| Live Jira Cloud benchmark | Pending `(Rk)` run with `app/.env` | `app/bench/results/report.md` (to be generated by `npm run bench:report`) |

---

## Phase 9 Transition (Submission Draft Prep — Agent Deliverables)
- Date: Wed 16 Dec 2026
- Status: Agent text preparation (`T-F05` sections 4, 10, and 11 narration updates) complete in `docs/submission.md`; all `(Rk)` actions (`forge lint` auth, live `bench:seed`/`control`/`redline`/`report`, clean-site rehearsals R2/R3/R4, screenshots, YouTube video recording/upload, Devpost submit, and `v1.0.0`/`phase-8-done`/`submitted` tags) remain pending live Atlassian site/account access by Rk.

---

## 1.1.0 Win-Upgrades & Production Hardening Contract Note
- Date: Wed 16 Dec 2026
- Contract Invariance: Zero new Forge scopes, zero new resolvers (`22` unchanged), zero new KVS key families (`12` unchanged), zero new error codes (`20` unchanged), zero outbound network calls (`permissions.external` absent).
- Additive Optional Response Fields (`docs/data-model.md`):
  - `ChangesetView.naiveLoss?: NaiveLossReport` — counts of structured nodes (`media`, `mentions`, `links`, `tables`, `panels`, `codeBlocks`, `statuses`, `dates`, `emojis`, `unknown`, `totalLost`) that Redline preserves and our own naive text round-trip would drop on the same ops.
  - `ChangesetSummary.rejectComment?: string` — optional normalized reviewer comment summary for rejected changesets.
  - `HomeState.recent?: ChangesetSummary[]` (capped at `<= 100` Browse-visible project proposals) and `HomeState.protectedCount?: number` for the Home page agent scorecard and 5-step guided tour.
- Feature Flags (`app/src/core/features.ts`): Added `naiveLossCard`, `agentScorecard`, `guidedTour`, `prReviewShortcuts`, and `auditReport` for single-line rollback control.
- Root & Ops Docs + CI Hardening: Added `SECURITY.md`, `PRIVACY.md`, `SUPPORT.md`, `CHANGELOG.md`, `docs/permissions.md`, `docs/runbook.md`, Production Readiness / Limits & Budgets / Roadmap sections in `README.md`, and manifest scope-freeze + `npm audit --omit=dev --audit-level=high` checks in `.github/workflows/ci.yml`.
- Verification after `1.1.0` changes: `54` Vitest files / `364` passing tests (`89.94%` lines, `96.18%` functions, `76.53%` branches, `88.12%` statements on `src/core/**`), `E-B11` ~1,900-block benchmark `940ms`, `npm run build` clean, `34` Chromium Playwright + `@axe-core/playwright` checks passing with `0` accessibility violations, `git diff` against `app/manifest.yml` empty, and `npm audit --omit=dev --audit-level=high` exit `0`.
- Live Forge CLI Registration, Lint & Dev Deploy (Thu 17 Dec 2026):
  - Registered real Forge app ID (`ari:cloud:ecosystem::app/93f38277-cb71-47e2-9650-942ea78f5dc2`) in `app/manifest.yml` (4 scopes & zero `permissions.external` preserved).
  - Shortened `action.description` fields (`<= 255` chars) and tool function keys (`fn-read-issue`, `fn-propose`, `fn-get-cs`, `fn-list-cs`, `fn-withdraw-cs`) to satisfy `forge lint` (`0` errors; only non-blocking `app.rovo` future-2027 deprecation warning).
  - Removed `"noEmit": true` from `app/tsconfig.json` (`typecheck` still passes `--noEmit`) and converted relative imports in `app/src/**` to extensionless paths so Forge's Webpack `ts-loader` bundles cleanly.
  - Added `app/static/panel/public/icon.svg` so Vite emits `static/panel/build/icon.svg` referenced by `jira:issuePanel`.
  - Deployed to `development` and installed on `krramkumar.atlassian.net`; Forge CLI confirmed: `The version of your app [2.0.0] that was just deployed to [development] is eligible for the Runs on Atlassian program.`
- Pending `(Rk)` live actions: Developer Console alert rules (`Invocation Success Rate` & `Invocation Errors`), `forge deploy -e production` + sharing install link, live benchmark runner (`app/.env`), clean-site rehearsals R2/R3/R4, screenshots, video, and Devpost submit.

---

## 1.3.0 Context-Aware AST UX & Split-Diff Upgrades (Codegeist Win Polish)
- Date: Fri 18 Dec 2026
- Additive Optional Response Fields (`docs/data-model.md`):
  - `IssueState.blocks?: ReadBlock[]` and `IssueState.docCounts?: Counts` — live AST block inventory (`readViewOf` + `countNodes`) computed from the already-fetched Jira issue after `needView` authorization, enabling click-to-target AST block anchors inside `ProposalComposer` and live structure display on any Jira issue without extra resolvers or scopes.
- UI & Benchmark Enhancements (`feature/win-upgrades-v3`):
  - `DiffView.tsx`: added **Inline** / **Side-by-side** diff mode switcher (`btn-diff-inline`, `btn-diff-split`).
  - `ProposalComposer.tsx` & `IssuePanel.tsx`: added live `AST context` bar (`ast-context-bar`), clickable AST block chips (`block-chip-<ref>`), `delete_block` composer mode, and collapsible `Verification & token proof` hash disclosure (`token-proof-disclosure`).
  - `AgentScorecard.tsx` & `Home.tsx`: added reviewed-merge confidence line (`scorecard-confidence`), live registered Forge App ID MCP endpoint (`https://mcp.atlassian.com/forge/93f38277-cb71-47e2-9650-942ea78f5dc2`), and one-click `Copy Rovo prompt` (`btn-copy-rovo`).
  - `app/bench/rest-jira.ts`: added `../.env` fallback in `loadBenchEnv` when `app/.env` is absent and no explicit `dotenvPath` argument is passed (verified isolated by `app/test/service/bench-env.test.ts`).
- Verification after `1.3.0` changes: `55` Vitest files / `368` passing tests (`89.2%` lines, `93.95%` functions, `75.7%` branches, `87.34%` statements on `src/core/**`), `npm run build` clean, `39` Chromium Playwright + `@axe-core/playwright` checks passing with `0` accessibility violations (`test/ui/win-features.spec.ts` expanded to `10` specs), `git diff development -- app/manifest.yml` empty.

---

## 1.4.0 Multi-Agent Collision Radar, Home Test-2 Parity & Composer Block-Ref Fix
- Date: Mon 21 Dec 2026
- Contract Invariance: Zero new Forge scopes (`4`), zero new resolvers (`22`), zero new storage key families (`12`), zero new error codes (`20`), zero outbound calls.
- Additive Optional Response Field (`docs/data-model.md`):
  - `ChangesetView.peerOverlaps?: PeerOverlapSummary[]` — computed in `view.ts` from open (`proposed`) sibling changesets on the same issue that touch overlapping fields (`description`, `summary`, `labels`, `priority`).
- Bug Fixes & UX Enhancements (`feat/v1-4-tdd-upgrades`):
  - `app/src/resolvers/home.ts`: auto-loads `projects[0]?.key` when `req.projectKey` is omitted (preserving `browse` permission checks).
  - `app/static/panel/src/components/ProposalComposer.tsx`: sends `blockRef` (matching `Change`) instead of `targetBlockRef` on `replace_text`.
  - `app/static/panel/src/routes/Home.tsx`: adds inline Test-2 scenario actions (`Propose again`, `Simulate edit: no overlap`, `Simulate edit: overlap`) to **Sample issues** rows and upgrades **Connect an agent** with 5-tool chips, `0 merge tools exposed` badge, and `Copy MCP JSON`.
  - `app/static/panel/src/routes/IssuePanel.tsx`: renders `peer-collision-radar`, `blast-radius-bar`, and copyable Markdown `merge-receipt-card`.

---

## 1.5.0 Merge-Order Simulator, Word-Level Split Diff & Revision Loop
- Date: Mon 21 Dec 2026
- Contract Invariance: Zero new Forge scopes (`4`), zero new resolvers (`22`), zero new storage key families (`12`), zero new error codes (`20`), zero outbound calls.
- Additive Optional Fields on `PeerOverlapSummary` (`docs/data-model.md`): `thisFirstOk?: boolean`, `peerFirstOk?: boolean`, `recommendedOrder?: 'either' | 'this-first' | 'peer-first' | 'manual'` — simulated in memory with `planMerge` for up to 3 overlapping siblings when the description is `<= 50 KB`.
- UI Upgrades (`feat/v1-5-winning-polish`):
  - `DiffView.tsx`: word-level `<del>`/`<ins>` segment highlighting inside side-by-side (`split`) view columns.
  - `ProposalCard.tsx`: displays proposal channel (`Rovo`, `MCP`, `Panel`, `Safety net`).
  - `ProposalComposer.tsx`: accepts optional `initialRationale` for one-click revision drafting.
  - `IssuePanel.tsx`: renders simulated merge-order recommendations inside `peer-collision-radar`, a deterministic 4-point pre-merge `confidence-checklist`, and `Copy revision prompt` / `Revise in composer` actions for rejected or conflicting proposals.
- Production Release & Judging Freeze Record (Mon 21 Dec 2026):
  - Merged commit: `development` @ `221fa84` (PR #28, GitHub Actions CI run `50844338674` passed; `55` Vitest files / `372` tests, `40` Playwright/axe checks).
  - Deployed Forge environments: `production` **`[2.2.0]`** and `development` **`[2.7.0]`** (both confirmed `"eligible for the Runs on Atlassian program"`).
  - Production Sharing enabled (`product=jira`, Sharing with anyone, personal data declared `Yes`) and installation link added to `README.md`.
  - Secret hygiene check: `git grep -nE "ATATT|ghp_|API_TOKEN=" -- .` found zero real secrets; `.env` is not tracked in git.
  - Judging window (`5 Jan – 3 Feb 2027`): do not redeploy production after submission unless fixing a blocking bug.
