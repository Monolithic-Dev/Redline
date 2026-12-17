# Production Operations Runbook

## 1. Environments & Manifest Freeze

Redline uses Forge's standard three environments:
- **`development`:** Active feature iteration and sandbox testing (`forge deploy -e development`).
- **`staging`:** Pre-submission release candidate checks when available.
- **`production`:** Submission build deployed with `forge deploy -e production`.

**Scope freeze rule:** `app/manifest.yml` is frozen at 4 scopes (`read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`) and zero `permissions.external` entries. Any scope change forces Jira admin re-consent and invalidates submission verification; confirm `git diff` against `app/manifest.yml` is empty before deploying.

## 2. Deployment & Rehearsal Verification

Run locally before deploying:

```bash
cd app
npm ci
npm run typecheck && npm run lint && npm test -- --coverage
npm run build && npm run test:ui
npm audit --omit=dev --audit-level=high
forge lint
```

Deploy to production and verify on a clean Jira Cloud site:

```bash
forge deploy -e production
forge logs -e production --limit 50
```

Execute clean-site rehearsal steps 2–7 immediately after production deploy:
1. Open Redline Home -> click **Create sample issue and proposal**.
2. Verify Feature A (`NaiveLossCard`), Feature D (summary strip & `j`/`k`/`n`/`m`/`u`/`?` shortcuts), Merge (`asUser`), Simulate overlap + **Undo this merge**, and **Protect this issue**.
3. Open **Project Settings -> Diagnostics -> Run checks** and confirm all 3 probes report healthy with zero errors.
4. Check `forge logs -e production` to verify structured log lines contain request IDs, durations, and counts only — zero issue descriptions or ADF snapshot text.

## 3. Rollback & Kill Switches

### Option A: Redeploy Previous Git Tag (Full Code Rollback)

```bash
git fetch --tags
git checkout <previous-verified-tag>
cd app && npm ci && npm run build
forge lint && forge deploy -e production
```

Re-run rehearsal steps 2–7 after rolling back.

### Option B: Disable an Individual Feature Flag

Features A–E are gated behind boolean flags in [app/src/core/features.ts](../app/src/core/features.ts) (`FEATURES_FULL` and `FEATURES_LITE`):
- `naiveLossCard` (Feature A)
- `agentScorecard` (Feature B)
- `guidedTour` (Feature C)
- `prReviewShortcuts` (Feature D)
- `auditReport` (Feature E)

To disable any feature cleanly without changing Jira scopes or storage schemas, set its flag to `false`, rebuild (`npm run build`), re-run `npm test && npm run test:ui`, and redeploy `forge deploy -e production`.

## 4. Schema Forward Compatibility (`E-H07`)

All persisted storage records include a `schema` integer matching `SCHEMA` in [app/src/core/version.ts](../app/src/core/version.ts). If a reader encounters a record written by a newer schema version during a staged rollout or rollback (`record.schema > SCHEMA`), it safely skips parsing/rewriting that record rather than corrupting newer data.

## 5. Observability & Alerting Targets (Atlassian Developer Console)

Production alerting rules are configured in the Atlassian Developer Console ([Forge Manage App Alerts](https://developer.atlassian.com/platform/forge/manage-app-alerts)) for the `production` environment (**live Console action required by Rk after deploy**):

| Rule | Metric | Threshold / Severity | Consecutive Periods | Runbook Action on Fire |
|---|---|---|---|---|
| **Invocation Success Rate** | Success Rate (%) | **Major:** < 95%, **Critical:** < 85% | 2 consecutive periods | Run `forge logs -e production`, inspect failing resolver/trigger name, run **Settings -> Diagnostics -> Run checks**, roll back tag if regression started after deploy |
| **Invocation Errors** | Error Count | **Minor:** >= 5, **Critical:** >= 20 | 2 consecutive periods | Inspect error codes (`CONFLICT`, `PERMISSION_DENIED`, `RATE_LIMIT`, Jira API 5xx), confirm zero `SECURITY VIOLATION` or `storage` failures, rollback if needed |

### "Runs on Atlassian" Verification

Because [app/manifest.yml](../app/manifest.yml) declares zero `permissions.external` egress domains and uses only Atlassian-hosted Forge compute and `storage:app`, `npx forge deploy -e development --non-interactive` confirmed: `The version of your app [2.0.0] that was just deployed to [development] is eligible for the Runs on Atlassian program.` Re-verify on `forge deploy -e production` after tagging.
