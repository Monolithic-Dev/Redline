# Privacy & Data Handling

Redline operates strictly inside Atlassian's Forge platform (`storage:app` and Forge Node runtime). Issue content stays on the customer's Jira Cloud site and never leaves Atlassian infrastructure.

## What Redline Stores

When installed on a Jira site, Redline stores only operational records needed to review AI/automation proposals and protect opted-in issues:

| Data Category | Storage Key Families | Purpose |
|---|---|---|
| Proposals & review queues | `cs`, `q` | Diff operations, risk tier/reasons, proposer/agent metadata, review/merge/revert audit records |
| Protected issue versions & snapshots | `prot`, `ver`, `vlast`, `snap`, `lastwrite`, `dmg` | Baseline & pre/post-merge field versions for **explicitly protected issues only**, enabling undo and safety-net damage detection |
| Project configuration | `cfg` | Review mode (`review_all` / `auto_merge_low`), self-merge rule, safety-net threshold, retention days |
| Operational state & concurrency | `req`, `metrics`, `lock` | Request idempotency deduplication, daily aggregate counts (no text), short-TTL per-issue write locks |

Redline never collects third-party analytics, never phones home, and never forwards issue content to external AI providers.

## Retention, Export & Purge

- **Configurable retention:** Default retention is **90 days** (`RETENTION_DAYS_DEFAULT = 90` in [docs/data-model.md](docs/data-model.md)), adjustable per project in Project Settings.
- **History export (`exportHistory`):** Project Admins can export project config, changeset metadata, and version metadata as JSON (or download a human-readable Markdown audit summary in Project Settings). By design, JSON exports **omit raw `snap` snapshot text** and enforce a 2 MB response guard (`FIELD_TOO_LARGE`).
- **Admin purge (`purgeData`):** Project Admins can purge expired records (`scope: 'expired'`) or wipe all stored project records (`scope: 'all'` with explicit `DELETE` confirmation in Settings).

## Permissions Requested

See [docs/permissions.md](docs/permissions.md) for the scope-by-scope justification covering `read:jira-work`, `write:jira-work`, `read:jira-user`, and `storage:app`.
