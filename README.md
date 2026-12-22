# Redline

**Pull requests for Jira work items.** An agent or a person proposes an edit. You review it as a redline diff. Redline merges it only if nothing changed underneath, as you, and undoes it in one click.

Built for Codegeist 2026 (Apps for Software Teams). Atlassian Forge, Jira Cloud. No LLM in the core, no outbound network calls.

**Demo video:** Pending public YouTube upload · **Install:** [Install Redline on Jira Cloud (production)](https://developer.atlassian.com/console/install/93f38277-cb71-47e2-9650-942ea78f5dc2?signature=AYABeBz%2B%2FX3hQfQXk03J%2Bw5UOpoAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBbQzG9DF%2F3Ya3AX7mdMYLAQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNidTCPqmDly%2FKf8QQIBEIA7A8HYzGWNo91AIL%2B6yNKQDmEn39e%2FM2L0OBOLfvjBq3eAK0RErNtusGMy%2BtkGfcOEavQ8yK2M8zw%2BU%2FcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGHaswS6aFuT9yX9AL%2BbFxjAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMJAJ%2FBH9UhwCGPf6bAgEQgDue9VNCLKZz0pMVSaGyMy4LCyejgbcY8tufPNSrm%2B0lAN6yIYImWrKMLePvJ60g1ykAiuywHwoFx4ZYFgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaCjmsJo3lc7rjMQXiwwTL4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyN5vgskpvQtGs8SrQCARCAO6GtNKRUo5MMuNGcSc720pbh0%2Bj1ANeb7w2e8XOIZ74vzscOI%2BXH%2F2xwYtCqblvLPmbCp96Mw9vc8E8UAgAAAAAMAAAQAAAAAAAAAAAAAAAAAGiHVyouePeBHbXzUCdaLV7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL9NBFr3%2F%2F4LzaRPAq%2FqyIPIN2rl1%2BpJ%2BJoNEbPTLXI2Juw8a%2Fb6c1%2FCInFzXYebj60x6Aj58HkoaDKGWnEHnqSsdg%3D&product=jira) · **Judge instructions:** below

## Why

Agents can now edit Jira issues, but Jira has no preview, no conflict check and no undo. Its REST API has no conditional update ([JRACLOUD-26005](https://jira.atlassian.com/browse/JRACLOUD-26005)), and a text-only rewrite can drop what it does not understand: images, mentions, tables.

## What it does

1. **Propose.** Anchored edits to a description, summary, labels or priority. Jira is not touched.
2. **Review.** Interactive **Inline** or **Side-by-side** redline diff, structural risk tier with reasons, what plain text would have lost, verification token proof, and preserved nodes.
3. **Merge as you.** Only if nothing changed underneath; a changed paragraph elsewhere is re-applied on top; a changed sentence is flagged and the rest merges.
4. **Undo.** One click; later edits that do not overlap are kept.
5. **Safety net.** For protected issues, versions are kept, large losses from edits that bypass Redline are flagged, and one click restores.

## Setup and testing

**You need:** a Jira Cloud site where you are a site admin (a free site works) with at least one software project. No accounts, keys or payments. Redline makes no outside network calls.

### Setup

1. Open the [production install link](https://developer.atlassian.com/console/install/93f38277-cb71-47e2-9650-942ea78f5dc2?signature=AYABeBz%2B%2FX3hQfQXk03J%2Bw5UOpoAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBbQzG9DF%2F3Ya3AX7mdMYLAQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNidTCPqmDly%2FKf8QQIBEIA7A8HYzGWNo91AIL%2B6yNKQDmEn39e%2FM2L0OBOLfvjBq3eAK0RErNtusGMy%2BtkGfcOEavQ8yK2M8zw%2BU%2FcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGHaswS6aFuT9yX9AL%2BbFxjAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMJAJ%2FBH9UhwCGPf6bAgEQgDue9VNCLKZz0pMVSaGyMy4LCyejgbcY8tufPNSrm%2B0lAN6yIYImWrKMLePvJ60g1ykAiuywHwoFx4ZYFgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaCjmsJo3lc7rjMQXiwwTL4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyN5vgskpvQtGs8SrQCARCAO6GtNKRUo5MMuNGcSc720pbh0%2Bj1ANeb7w2e8XOIZ74vzscOI%2BXH%2F2xwYtCqblvLPmbCp96Mw9vc8E8UAgAAAAAMAAAQAAAAAAAAAAAAAAAAAGiHVyouePeBHbXzUCdaLV7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL9NBFr3%2F%2F4LzaRPAq%2FqyIPIN2rl1%2BpJ%2BJoNEbPTLXI2Juw8a%2Fb6c1%2FCInFzXYebj60x6Aj58HkoaDKGWnEHnqSsdg%3D&product=jira). Choose your site and click **Get app**.
2. The consent screen lists four permissions (`read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`). Accept. Only a site admin can install; an app contributor on someone else's site cannot.
3. In Jira's top bar open **Apps** and choose **Redline**.

### Test 1. The main path (no agent, Rovo or MCP needed)

1. Pick a project and click **Create sample issue and proposal**, then open the new issue.
2. Find the **Redline** panel on the issue. Expect: 1 proposal waiting, risk **Medium**, and what it keeps (`1 table`, `1 mention`).
3. Read the redline diff. Deletions and insertions are marked with `[- -]` and `[+ +]` as well as colour. The issue itself has not changed yet.
4. Click **Merge**. Expect confirmation that the merge was read back from Jira. Jira's history shows your name.
5. Click **Undo this merge**, then **Undo merge**. Expect the description to return to its pre-merge state.

### Test 2. Try it on your own issue (not a hardcoded demo)

The sample button only saves setup time. On **any** Jira issue you can edit, open the **Redline** panel, click **+ Propose edit** (or ask **Redline Assistant** in Rovo to fix a typo), review the **Inline** or **Side-by-side** redline diff, click **Merge**, and click **Undo merge**.

### Test 3. A colleague edits while you review

1. On the Redline page, in **Sample issues**, click **Propose again**, then **Simulate edit: no overlap** (a colleague edits another paragraph).
2. Open the issue. Redline re-applies the proposal to the current text with nothing overlapping. Click **Merge**; your changes land and the colleague's sentence is kept.
3. Click **Undo this merge**, **Propose again**, then **Simulate edit: overlap** (a colleague edits the same sentence).
4. Open the issue. One change is marked conflicting and two still apply. Click **Merge the 2 changes that still apply**. The skipped change is listed separately.

### Test 4. Rovo (optional, needs Rovo on your site)

Open Rovo chat, choose **Redline Assistant**, open the sample issue and use the first conversation starter ("Tighten the repro steps on this issue and add acceptance criteria"). Expect the assistant to save a proposal and state that nothing has changed in Jira yet. The proposal appears in the issue's Redline panel.

### Test 5. The safety net (optional)

1. In the project, open **Project settings**, choose **Redline**, turn on the safety net, and click **Save settings**.
2. On the sample issue open the panel's **History** tab and click **Protect this issue**.
3. In Jira's own editor delete the table from the description and save.
4. Back in the **History** tab click **Check now**. Expect a damage warning naming the lost table. Click **Compare and restore**, then **Restore this version**.

### Test 6. An outside agent over MCP (optional)

Follow "Agents" below once an admin enables external MCP access. Expect five tools: `read_issue_for_edit`, `propose_changes`, `get_changeset`, `list_changesets`, `withdraw_changeset`.

## How it works

```text
Panel · Home · Settings (Custom UI)      Redline Assistant (Rovo)      Outside MCP client
          │ resolvers (22)                       │ five actions                │ five tools
          └────────────────────────┬───────────┴─────────────────────────────┘
                                   ▼
                Core: ADF engine · changesets · write protocol (no Forge imports)
                                   │ ports: JiraPort · Store · Clock · IdGen · Logger
                   ┌───────────────┴────────────────┐
             Jira Cloud REST (asUser)          Forge storage (KVS)
```

Details: [docs/architecture.md](docs/architecture.md), [docs/adf-engine.md](docs/adf-engine.md), [docs/data-model.md](docs/data-model.md).

**Security model:** Agents can only propose; a person merges, and every write in `app/src/adapters/forge-jira.ts` executes strictly as that person (`asUser`), so Jira's own permissions apply and Jira's history shows them. Redline declares 4 scopes, has zero `permissions.external` entries, and makes no outbound calls. App-context reads (`asApp`) are confined to background safety-net trigger/scan workers for explicitly protected issues, and every user-facing resolver and tool verifies caller permissions from `context.accountId` before returning stored records or mutating fields. See [SECURITY.md](SECURITY.md), [PRIVACY.md](PRIVACY.md), [SUPPORT.md](SUPPORT.md), [docs/permissions.md](docs/permissions.md), [docs/runbook.md](docs/runbook.md), and [CHANGELOG.md](CHANGELOG.md).

## Production readiness

| Area | Evidence in Repository |
|---|---|
| **Correctness** | Golden (`14` fixtures), property (`P2`/`P4`/`P5` 1,000 runs, `P3` 200 runs), interleaving (`520` schedules, `0` silent overwrites), and idempotency (`14` scenarios) suites |
| **Safety** | Per-issue write lock, intent + pre-write token check, read-back reconciliation, conflict attribution, one-click Undo, and safety-net restore (`40/40` damage corpus pairs) |
| **Security** | 4 Forge scopes, zero `permissions.external`, `asUser`-enforced writes, 5-identity authz matrix, hostile XSS/markup suites ([SECURITY.md](SECURITY.md)) |
| **Privacy** | 90-day default retention, JSON/Markdown audit report excluding raw snapshots, project-admin purge controls ([PRIVACY.md](PRIVACY.md)) |
| **Observability** | Structured JSON logs with zero issue text, in-app Settings -> Diagnostics probes, Forge Console alert targets documented in [docs/runbook.md](docs/runbook.md) |
| **Release & CI** | Automated `typecheck`, `lint`, `--coverage` thresholds (`85/85/75`), zero unsafe DOM sinks check, manifest scope-freeze check, `npm audit --omit=dev --audit-level=high`, Playwright + axe in [.github/workflows/ci.yml](.github/workflows/ci.yml) |
| **Accessibility** | Keyboard-only review path (`j`/`k`/`n`/`m`/`u`/`?` + Tab), dark and light themes, `0` axe violations across UI suites |
| **Runs on Atlassian** | Zero `permissions.external` egress; `forge deploy -e production` (`[2.2.0]`) and `-e development` (`[2.7.0]`) confirmed: `"eligible for the Runs on Atlassian program"` |

## Evidence

Tested offline across deterministic unit, property, fuzz, and UI suites (`app/`):

- **14** golden ADF fixtures (`6` checks each plus container/atom preservation assertions)
- **3,000+** property runs (`P2`: 1,000 valid-ADF checks, `P4`: 1,000 merge/revert round-trips, `P5`: 1,000 concurrent non-overlapping revert survival checks, plus `P1`/`P3`/`P6`/`P9`)
- **520** injected interleaving schedules (`0` silent overwrites, `42` flagged after write)
- **14** idempotency scenarios and **40** safety-net damage-detection pairs (`40` passed)
- **55** Vitest files (`372` passing tests) and **40** Chromium Playwright UI & `@axe-core/playwright` checks (`0` accessibility violations)
- **Offline benchmark corpus (`T-E06`):** across all **30** seeded golden specs on `FakeJira`, `0` of `30` Redline edits lost non-target rich-text nodes while our own naive Markdown round-trip control lost nodes on structured documents. Live Jira Cloud site runs (`bench:seed`, `bench:control`, `bench:redline -- --interleave 30`, `bench:report`) read site credentials from `.env` or `app/.env`.

Run `npm test` in `app/`.

## What Redline cannot do

1. Redline reviews changes that come through it: from the Redline panel, Redline Assistant or an MCP client.
2. It cannot block edits made elsewhere: Jira's editor, automation, other apps or Atlassian's own tools. For issues you protect, it records versions and flags large losses after the fact, and you can restore.
3. It reads and writes only an issue's description, title, labels and priority. Attachments, comments, links and other fields are never touched.
4. A merge is written to Jira as you, and Jira's history shows you.
5. Redline stores proposals, and versions of protected issues, in Atlassian's Forge storage on your site. Nothing leaves Atlassian.
6. If Jira's events are delayed, the safety net can lag. **Check now** reads the issue immediately.
7. **Jira has no conditional update** (JRACLOUD-26005). Redline checks what you reviewed against the issue, takes a per-issue lock, writes, and reads the issue back. A colleague's edit that lands in the few milliseconds between the final check and the write can still be overwritten; Redline then flags the merge as interleaved and offers undo.
8. **The risk tier is structural, not semantic.** It counts blocks, removed text, and lost media, mentions, links and tables. It cannot tell you that a rewritten sentence is wrong. The reviewing person is the check.
9. **Size and history caps.** A description over 200 KB is refused (`FIELD_TOO_LARGE`). Redline keeps up to 100 versions per protected issue and 90 days of history by default, and an admin can export or purge.
10. **Where it runs.** Jira Cloud, new issue view. The panel is visible to people who can edit the issue. Proposing needs Browse permission; merging, undoing and restoring need Edit.
11. **MCP needs an admin.** An outside agent can use Redline's five tools only after a site admin enables external access, and clients differ in how they show the consent step.
12. **Benchmark honesty.** The offline results above come from the 30 synthetic golden issues exercised against the same TypeScript core the app runs. The "control" is our own naive text round-trip, not Atlassian's product.

## Limits and budgets

| Budget / Limit | Value | Reference |
|---|---|---|
| Near-limit large doc (`E-B11`, ~1,900 blocks / >150 KB) | Read + resolve + apply + diff + token test (`940ms` total; `< 2s` per stage) | `app/test/adf/resolve.test.ts` |
| Max issue field size (`FIELD_MAX_BYTES`) | `200,000` bytes (`~200 KB`) | [docs/data-model.md](docs/data-model.md) |
| Max operations per proposal (`MAX_OPS`) | `50` | [docs/data-model.md](docs/data-model.md) |
| Safety-net scan batch (`SCAN_BATCH`) / backfill cap | `40` issues/scan / `200` backfill cap | [docs/data-model.md](docs/data-model.md) |
| Version & default retention caps | `100` versions/issue · `90` days retention (`RETENTION_DAYS_DEFAULT`) | [docs/data-model.md](docs/data-model.md) |
| Forge execution ceilings (per spec) | `25 s` resolver functions · `55 s` Rovo actions | [docs/runbook.md](docs/runbook.md) |

## Related work

Redline works well next to approval and policy gates such as AgentGate and `agent-change-gate`. A gate decides *whether* an agent may act. Redline shows *exactly what* it will change, merges it only if nothing changed underneath, and undoes it. Redline does not do policy: no user caps, no kill switch.

## Develop

```bash
cd app
npm ci
npm run typecheck && npm run lint && npm test -- --coverage
npm run build && npm run test:ui
```

Commands, environments, and the release checklist: [docs/deployment.md](docs/deployment.md).

Production deployment is available through the guarded **Forge production deploy** GitHub Actions workflow after `FORGE_EMAIL` and `FORGE_API_TOKEN` are configured and the `production` environment is protected. It requires typing `DEPLOY` at manual dispatch and reruns the release gates before deploying.

## Agents

Five tools: `read_issue_for_edit`, `propose_changes`, `get_changeset`, `list_changesets`, `withdraw_changeset`. There is no merge tool. An agent skill definition lives at [app/skills/redline/SKILL.md](app/skills/redline/SKILL.md).

To connect an outside MCP client (see [docs/agent-surface.md](docs/agent-surface.md)):
1. Install Redline on a Jira site where Rovo is active and ask a site/org admin to enable external access under **Connected apps**.
2. Point the client to `https://mcp.atlassian.com/forge/93f38277-cb71-47e2-9650-942ea78f5dc2` (for Claude Code: `claude mcp add --transport http redline https://mcp.atlassian.com/forge/93f38277-cb71-47e2-9650-942ea78f5dc2`).
3. Copy [app/skills/redline/SKILL.md](app/skills/redline/SKILL.md) into the client's skills folder.

## What's next (planned roadmap)

None of the items below are implemented in `1.3.0`; they outline planned post-Codegeist work:

- **Two-person rule for High-risk proposals:** require an independent second reviewer when structural risk is `High` (requires extending project settings in [docs/data-model.md](docs/data-model.md)).
- **Run-level undo (`T-S02`):** group proposals by agent run so teams can revert an entire multi-issue batch together.
- **Per-agent auto-merge policies:** graduate trusted agents to automatic Low-risk merge individually, building on the Home page Agent Scorecard suggestion.
- **Atlassian Marketplace listing & Teamwork Graph integration:** scheduled post-Codegeist to accommodate partner verification and Marketplace security review timelines.
- **Confluence page support:** apply the same propose, review, merge, and undo lifecycle to Confluence documents.

## Licence

[MIT](LICENSE).
