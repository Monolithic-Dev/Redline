# Forge Permissions & Scope Justifications

Redline requests strictly **4 Forge scopes** in [app/manifest.yml](../app/manifest.yml) with **zero `permissions.external`** outbound egress entries. Each scope justification below is sized between 250 and 5,000 characters for Atlassian Marketplace Privacy & Security review and Devpost documentation.

## `read:jira-work`

Redline uses `read:jira-work` strictly within the customer's Jira Cloud site to read the targeted issue's `summary`, `description` (ADF), `labels`, `priority`, and caller project/issue permissions (`Browse`, `Edit`, `Admin`) when preparing a proposal preview, displaying a side-by-side diff, checking for concurrent modifications before a human merge, restoring a previous version, or inspecting explicitly opted-in protected issues under the safety net. Redline never reads issue attachments, comments, worklogs, or issue links, never crawls unrelated Jira projects outside bounded admin diagnostics/backfill, and never transmits any Jira issue text outside Atlassian's Forge runtime.

## `write:jira-work`

Redline uses `write:jira-work` exclusively to apply human-approved changeset merges, undo a previously merged changeset, restore an explicitly protected issue version, or create the single guided-walkthrough sample issue inside the issue panel and Home workflow. Every field mutation in `app/src/adapters/forge-jira.ts` executes strictly in user context (`asUser`), so Jira enforces the reviewing user's own project permissions and records that human user in Jira's native issue history. Redline never writes via `asApp`, never exposes a merge tool to AI/Rovo or MCP agents, and never posts comments or modifies fields outside `summary`, `description`, `labels`, and `priority`.

## `read:jira-user`

Redline uses `read:jira-user` only to resolve display names and avatars of Jira users already named on proposals, review decisions, merges, reverts, or sample audit records shown inside the Forge UI panels and the Project Settings audit report. User identity for authorization and audit attribution is always derived from the Forge runtime invocation context (`context.accountId`) rather than caller-supplied inputs or user lookups. Redline never queries user email addresses for marketing, never enumerates workspace user directories globally, and never exports or transmits user profile data to any external endpoint.

## `storage:app`

Redline uses `storage:app` to persist operational app state inside Atlassian-hosted Forge Key-Value Storage (`cs`, `q`, `snap`, `ver`, `vlast`, `prot`, `cfg`, `req`, `metrics`, `lastwrite`, `dmg`, `lock`) so human reviewers can inspect pending proposals, compare structural diffs, verify concurrent-edit safety, undo merges, and maintain version history for explicitly protected issues. Issue field snapshots are stored only when an issue is protected or queued for merge/undo and are bounded by configurable project retention (90 days default), admin purge controls, and 100 versions per issue. Storage contains zero secrets or third-party credentials, and all data remains isolated per Jira site inside Forge Storage.
