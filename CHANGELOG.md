# Changelog

All notable changes to Redline are documented here. Detailed architectural & spec decisions live in [docs/CHANGES.md](docs/CHANGES.md).

## [1.3.0] - 2026-12-18

Context-aware AST composer upgrades, side-by-side diff viewer, and live agent-connect controls on top of the frozen `1.0.0` [docs/data-model.md](docs/data-model.md) contract (zero new scopes, resolvers, storage keys, or error codes).

### Added
- **Live AST structure bar & clickable block chips (`getIssueState`, `IssuePanel`, `ProposalComposer`):** `handleGetIssueState` attaches optional `blocks?: ReadBlock[]` and `docCounts?: Counts` to `IssueState` from the already-fetched Jira issue after `needView` authorization; the issue panel renders a structural context bar (`blocks · tables · mentions · images · links · short hash`) and clickable AST block chips inside `+ Propose edit` to target `replace_text`, anchor `insert_block_after`, or select `delete_block`.
- **Inline / Side-by-side redline diff switcher (`DiffView`) & Token proof disclosure (`IssuePanel`):** Reviewers can toggle between compact inline redline diff and two-column **Before** | **After (Proposed)** view, and expand per-field base/result hash tokens (`Verification & token proof`).
- **Agent scorecard confidence & live App ID Connect card (`AgentScorecard`, `Home`):** Summarizes reviewed merges vs undone count alongside `asUser` execution, displays the registered Forge MCP endpoint (`https://mcp.atlassian.com/forge/93f38277-cb71-47e2-9650-942ea78f5dc2` and gateway path), and adds a one-click **Copy Rovo prompt** button targeting an open/sample issue.
- **Benchmark `.env` fallback (`loadBenchEnv`):** Falls back cleanly to root `../.env` when `app/.env` is absent and no explicit `dotenvPath` override is passed.

## [1.2.0] - 2026-12-17

In-panel authoring, Home governance dashboard, and live Jira Cloud fixes verified on `krramkumar.atlassian.net`:
- **In-panel `+ Propose edit` Composer (`ProposalComposer`)**: Propose Markdown insertions, exact text replacements, summary updates, or label changes directly in the panel without needing Rovo (`proposeFromPanel`).
- **Home governance dashboard (`Home.tsx`)**: Added 4-card KPI strip (`Open`, `Merged`, `Undone`, `Protected`), agent and status activity filters, `@forge/bridge` `router.open` deep links, and one-click MCP CLI command copy.
- **Live Jira Cloud fixes**: Fixed `getPermissions` `?issueId=` query mismatch, fixed `Sample scenarios` card rendering on already-sampled issues, fixed `Undo merge` token reconciliation (`resultTokens` & `description:<idx>` anchors), and switched UI font stack to `--rl-font-body` sans-serif.

## [1.1.0] - 2026-12-16

Win-upgrades & production-hardening release on top of the frozen `1.0.0` [docs/data-model.md](docs/data-model.md) contract (zero new scopes, zero new resolvers, zero new storage key families, zero new error codes).

### Added
- **Feature A — Plain-text loss comparison (`NaiveLossCard`):** Pure `naiveLoss` engine (`app/src/core/adf/naive.ts`) attaches optional `naiveLoss` counts to `ChangesetView` showing what our own naive Markdown round-trip would lose (tables, media, mentions, links, panels, code blocks, dates, statuses) when non-zero; hidden automatically when loss is zero.
- **Feature B — Agent scorecard & earned-trust suggestion (`AgentScorecard`):** Aggregates up to the last 100 visible proposals per agent on the Home page (proposals, merged, rejected, reverted, merge rate, frequent rejection keywords) and surfaces an earned suggestion toward Low-risk auto-merge in Settings once an agent reaches >= 10 merged with 0 reverted and 0 failed.
- **Feature C — Guided 5-step Judge Tour (`JudgeTour`):** Progress strip on the Home page derived from existing workspace state with resilient `try/catch` `localStorage` dismissal.
- **Feature D — PR-style keyboard review & summary strip:** One-line review summary header plus non-intrusive keyboard shortcuts (`j`/`k` across blocks, `n` next waiting proposal, `m` focuses Merge without triggering, `u` opens Undo dialog, `?` toggles help; suppressed inside editable inputs and dialogs).
- **Feature E — Settings audit report preview & Markdown export:** Adds a readable governance summary table and downloadable Markdown report in Project Settings reusing `exportHistory` (with revert attribution alongside original approver, containing zero snapshot body text).
- **Production hardening docs & CI gates:** Added [SECURITY.md](SECURITY.md), [PRIVACY.md](PRIVACY.md), [SUPPORT.md](SUPPORT.md), [docs/permissions.md](docs/permissions.md), [docs/runbook.md](docs/runbook.md), Production Readiness & Limits/Budgets documentation in [README.md](README.md), and production dependency audit gate (`npm audit --omit=dev --audit-level=high`) in CI.

### Changed
- `app/bench/run-control.ts` now imports `adfToNaiveMarkdown` and `naiveRoundTrip` from `app/src/core/adf/naive.ts` instead of duplicating round-trip logic.
- `summarize()` in `app/src/core/service/summary.ts` and `getHomeState` in `app/src/resolvers/home.ts` populate `rejectComment`, `HomeState.recent` (<= 100 Browse-filtered items), and `HomeState.protectedCount`.

## [1.0.0] - 2026-12-16

Initial feature-complete Codegeist build:
- Deterministic ADF operation planner, diff engine, node-preservation verifier, and baseline/concurrent merge + revert protocol (`asUser` writes, per-issue lease lock, pre-write drift check, read-back reconciliation).
- 22 Forge Custom UI resolvers (`jira:issuePanel`, `jira:globalPage`, `jira:projectSettingsPage`), issue-updated trigger + scheduled safety-net scan triggers, Rovo Agent (`rovo:agent`) + 5 MCP tools (`rovo:mcp`).
- Offline golden/property/interleaving/idempotency/authz/Playwright+axe test suites and 30-issue golden benchmark corpus.
