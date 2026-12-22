<p align="center">
  <img src="docs/images/banner.png" alt="Redline — Pull requests for Jira work items" width="100%" />
</p>

<h1 align="center">Redline</h1>

<p align="center">
  <strong>Pull requests for Jira work items.</strong><br />
  An AI agent or teammate proposes an edit. You review it as a redline diff.<br />
  Redline merges it only if nothing changed underneath—as you—and undoes it in one click.
</p>

<p align="center">
  <a href="https://developer.atlassian.com/console/install/93f38277-cb71-47e2-9650-942ea78f5dc2?signature=AYABeBz%2B%2FX3hQfQXk03J%2Bw5UOpoAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBbQzG9DF%2F3Ya3AX7mdMYLAQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNidTCPqmDly%2FKf8QQIBEIA7A8HYzGWNo91AIL%2B6yNKQDmEn39e%2FM2L0OBOLfvjBq3eAK0RErNtusGMy%2BtkGfcOEavQ8yK2M8zw%2BU%2FcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGHaswS6aFuT9yX9AL%2BbFxjAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMJAJ%2FBH9UhwCGPf6bAgEQgDue9VNCLKZz0pMVSaGyMy4LCyejgbcY8tufPNSrm%2B0lAN6yIYImWrKMLePvJ60g1ykAiuywHwoFx4ZYFgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaCjmsJo3lc7rjMQXiwwTL4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyN5vgskpvQtGs8SrQCARCAO6GtNKRUo5MMuNGcSc720pbh0%2Bj1ANeb7w2e8XOIZ74vzscOI%2BXH%2F2xwYtCqblvLPmbCp96Mw9vc8E8UAgAAAAAMAAAQAAAAAAAAAAAAAAAAAGiHVyouePeBHbXzUCdaLV7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL9NBFr3%2F%2F4LzaRPAq%2FqyIPIN2rl1%2BpJ%2BJoNEbPTLXI2Juw8a%2Fb6c1%2FCInFzXYebj60x6Aj58HkoaDKGWnEHnqSsdg%3D&product=jira"><strong>Install on Jira Cloud</strong></a>
  &nbsp;·&nbsp;
  <a href="#feature-walkthrough">Feature Walkthrough</a>
  &nbsp;·&nbsp;
  <a href="#setup-and-testing">Setup &amp; Testing</a>
  &nbsp;·&nbsp;
  <a href="#how-it-works">Architecture</a>
  &nbsp;·&nbsp;
  <a href="#agents-and-mcp">Rovo &amp; MCP</a>
  &nbsp;·&nbsp;
  <a href="SECURITY.md">Security</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Atlassian%20Forge-0052CC?style=flat-square&logo=atlassian" alt="Atlassian Forge" />
  <img src="https://img.shields.io/badge/Scopes-4%20Minimal-22c55e?style=flat-square" alt="4 Scopes" />
  <img src="https://img.shields.io/badge/Outbound%20Calls-0%20(Zero%20Egress)-22c55e?style=flat-square" alt="Zero Egress" />
  <img src="https://img.shields.io/badge/Tests-372%20Vitest%20%7C%2040%20Playwright-388bff?style=flat-square" alt="Test Suite" />
  <img src="https://img.shields.io/badge/License-MIT-94a3b8?style=flat-square" alt="MIT License" />
</p>

---

## Why Redline

AI agents can now edit Jira issues directly through Rovo and MCP—but Jira has **no preview**, **no conflict check**, and **no undo**. Its REST API has no conditional update ([JRACLOUD-26005](https://jira.atlassian.com/browse/JRACLOUD-26005)), and a plain text round-trip rewrite silently drops rich-text nodes it does not understand: **tables, mentions, images, panels, and code blocks**.

Redline brings the pull-request safety loop to Jira Cloud—with **zero LLMs in the core**, **zero outbound network calls**, and **four minimal Forge scopes**.

| Step | What Happens | Guarantee |
|---|---|---|
| **1. Propose** | A Rovo agent, MCP client, or human submits anchored ADF block operations (`description`, `summary`, `labels`, `priority`). | Jira is **never** touched until a human approves. |
| **2. Review** | Inspect an Inline or Side-by-side redline diff, structural risk tier, naive-loss proof, collision radar, and SHA-256 verification tokens. | Every untouched block stays byte-for-byte intact. |
| **3. Merge as you** | Acquires a per-issue KVS lock, re-checks base tokens, writes strictly via `asUser()`, and reads the issue back from Jira. | Jira permissions apply; Jira history credits the reviewer. |
| **4. Undo & Safety Net** | Replays reversible block patches in one click while keeping later non-overlapping edits intact. | Protected issues also catch edits that bypass Redline. |

---

## Feature Walkthrough

> All screenshots below are captured directly from the built Redline Custom UI (`app/static/panel` and `app/static/settings`) running in Brave.

### 1. Home Dashboard, Guided Walkthrough & Scenario Controls

Opening **Apps → Redline** automatically loads your first Jira project with four live workspace KPIs and a five-step guided walkthrough that checks itself off as you complete each action (`localStorage`-persisted dismissal). Right inside **Sample issues**, inline controls let you test every edge case in one click—propose again, simulate a non-overlapping colleague edit, or simulate a conflicting edit.

<p align="center">
  <img src="docs/images/home-dashboard.png" alt="Redline Home dashboard with KPIs, guided walkthrough, and sample issue controls" width="92%" />
</p>

---

### 2. Agent Scorecard & Rovo / MCP Surface

Below the review queue, the **Agent scorecard** aggregates proposals, merges, rejections, reverts, merge rate, and common rejection words per agent (computed over the latest 100 proposals). It only suggests enabling Low-risk auto-merge once an agent reaches **10+ merges with 0 reverts and 0 failures**—never silently flipping the policy.

Under **Connect an agent**, Redline exposes **five read/propose tools** with **zero merge or direct-write tools**, plus one-click buttons to copy the Rovo prompt, Claude CLI command, or MCP JSON config.

<p align="center">
  <img src="docs/images/agent-scorecard-mcp.png" alt="Agent scorecard table and Connect an agent card with 5 Rovo and MCP tools" width="92%" />
</p>

---

### 3. Naive Loss Proof Card & Inline Redline Diff

Every proposal opens with a structured review summary strip (change count, risk tier with reasons, preserved nodes, and proposer channel badge). Whenever a plain text rewrite would drop rich content, Redline shows the **Naive Loss Card** comparing its own AST-preserving patch against a naive Markdown text round trip:

> *"If this change were applied via our own naive text round trip, it would lose: **1 table, 1 mention, 1 image**. Redline keeps all of them."*

Below it, the **blast-radius proof bar** reports exactly how many blocks were modified versus kept byte-for-byte identical, followed by the inline redline diff with accessible text and color markers.

<p align="center">
  <img src="docs/images/naive-loss-diff.png" alt="Proposal detail view showing AST context bar, blast radius, naive loss card, and inline diff" width="92%" />
</p>

---

### 4. Word-Level Side-by-Side Diff, Checklist & SHA-256 Token Proof

Switch between **Inline** and **Side-by-side** views with word-level `<del>` / `<ins>` highlighting so a single typo fix stands out immediately. Navigate quickly using PR-style keyboard shortcuts (`j`/`k` blocks, `n` next proposal, `m` focus Merge, `u` Undo, `?` shortcuts modal).

A 4-point pre-merge safety checklist confirms preserved nodes, token freshness, sibling overlaps, and Undo availability. Expanding **Verification and token proof** reveals the exact SHA-256 base and result digests Redline checks before writing to Jira.

<p align="center">
  <img src="docs/images/split-diff-token-proof.png" alt="Side-by-side word-level split diff with token proof and safety checklist" width="92%" />
</p>

---

### 5. Verified Merge Protocol & Copyable Markdown Receipt

Clicking **Merge** runs Redline's guarded write protocol: acquire a per-issue KVS lock → record write intent → re-read Jira and verify SHA-256 base tokens → write only changed fields as the reviewing user (`asUser()`) → read back from Jira to detect formatting normalization or interleaved edits.

Once merged, Redline generates a one-click copyable **Markdown Merge Receipt** with reviewer attribution, risk tier, preserved nodes, and before/after hash digests—ready to paste into a pull request or Slack thread.

<p align="center">
  <img src="docs/images/merged-receipt.png" alt="Merged state showing verification confirmation and copyable Markdown receipt" width="92%" />
</p>

---

### 6. One-Click Undo with Live Diff Preview

Every merge stores compact reversible block patches. Clicking **Undo this merge** previews the exact restoration diff before touching Jira. If a colleague edited a different paragraph after the merge, Redline replays only the revert patch and keeps their non-overlapping edit intact.

<p align="center">
  <img src="docs/images/undo-preview.png" alt="Undo preview dialog showing exact revert diff before restoring" width="92%" />
</p>

---

### 7. Multi-Agent Collision Radar & Merge-Order Simulator

When multiple agents propose edits to the same Jira issue, Redline's **Collision Radar** detects sibling proposals touching the same field and runs a bounded dry-run simulation of **both merge orders** in memory (`This → Peer` vs `Peer → This`) using the real `planMerge` engine. It advises reviewers whether **either order**, **this first**, **peer first**, or **manual resolution** is required.

<p align="center">
  <img src="docs/images/collision-radar.png" alt="Multi-agent collision radar with merge-order dry-run simulator" width="92%" />
</p>

---

### 8. Partial Merge & Human–Agent Revision Loop

If a colleague changes the same sentence while you review, Redline refuses to guess or overwrite. Non-conflicting operations remain mergeable (**Merge the N changes that still apply**), while the conflicting operation is isolated with two fast recovery options:

- **Copy revision prompt** — packages your feedback and exact IDs to paste back to Rovo or an MCP client.
- **Revise in composer** — opens the AST composer pre-filled with the rationale so you can adjust and re-propose immediately.

<p align="center">
  <img src="docs/images/conflict-partial-merge.png" alt="Conflict banner with partial merge and revision loop actions" width="92%" />
</p>

---

### 9. Context-Aware AST Composer

Redline works on **any** Jira issue you can edit—not just the sample ticket. Opening **+ Propose edit** fetches the live ADF block outline from Jira and renders clickable **`blockRef` chips**. Selecting a chip anchors your edit to that exact block, eliminating ambiguity even when phrases repeat across a long specification. Supports five change modes: insert Markdown, replace text, delete block, edit summary, and manage labels.

<p align="center">
  <img src="docs/images/ast-composer.png" alt="Context-aware AST Proposal Composer with clickable blockRef chips" width="92%" />
</p>

---

### 10. Safety Net & Out-of-Band Recovery

Jira lets people, automation rules, and external apps edit issues outside Redline. For explicitly **protected issues**, the optional safety net keeps deduplicated content-addressed snapshots (up to 100 versions per issue) driven by `avi:jira:updated:issue` triggers plus an hourly backstop scan. If an outside edit deletes a table, image, mention, or large chunk of text, Redline flags the loss in the **History** tab and restores it with one click as an undoable changeset.

<p align="center">
  <img src="docs/images/safety-net-history.png" alt="Safety net History tab flagging out-of-band damage with restore action" width="92%" />
</p>

---

### 11. Project Settings, Audit Report & Live Diagnostics

Project admins control review policy (`Review all` vs `Low-risk auto-merge`), self-merge rules, safety-net monitoring, and retention purge (requiring explicit confirmation by typing `DELETE`).

- **Audit Report** exports a readable Markdown governance table (agent, proposer, approver, risk tier, undo state) with **zero raw issue snapshot text** by design.
- **Diagnostics** executes live health probes against Forge KVS storage, Jira read permissions, and policy state right inside Settings.

<p align="center">
  <img src="docs/images/settings-audit.png" alt="Project settings showing policy, audit report preview, and diagnostics" width="92%" />
</p>

---

## Setup and Testing

**Prerequisites:** A Jira Cloud site where you are a site admin (a free site works) with at least one software project. No external accounts, API keys, or payments are required.

### Installation

1. Open the [production install link](https://developer.atlassian.com/console/install/93f38277-cb71-47e2-9650-942ea78f5dc2?signature=AYABeBz%2B%2FX3hQfQXk03J%2Bw5UOpoAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBbQzG9DF%2F3Ya3AX7mdMYLAQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNidTCPqmDly%2FKf8QQIBEIA7A8HYzGWNo91AIL%2B6yNKQDmEn39e%2FM2L0OBOLfvjBq3eAK0RErNtusGMy%2BtkGfcOEavQ8yK2M8zw%2BU%2FcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGHaswS6aFuT9yX9AL%2BbFxjAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMJAJ%2FBH9UhwCGPf6bAgEQgDue9VNCLKZz0pMVSaGyMy4LCyejgbcY8tufPNSrm%2B0lAN6yIYImWrKMLePvJ60g1ykAiuywHwoFx4ZYFgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaCjmsJo3lc7rjMQXiwwTL4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyN5vgskpvQtGs8SrQCARCAO6GtNKRUo5MMuNGcSc720pbh0%2Bj1ANeb7w2e8XOIZ74vzscOI%2BXH%2F2xwYtCqblvLPmbCp96Mw9vc8E8UAgAAAAAMAAAQAAAAAAAAAAAAAAAAAGiHVyouePeBHbXzUCdaLV7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL9NBFr3%2F%2F4LzaRPAq%2FqyIPIN2rl1%2BpJ%2BJoNEbPTLXI2Juw8a%2Fb6c1%2FCInFzXYebj60x6Aj58HkoaDKGWnEHnqSsdg%3D&product=jira), select your site, and click **Get app**.
2. Accept the four minimal permissions: `read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`.
3. In Jira's top navigation bar, open **Apps → Redline**.

### Quick Verification Path

- **Test 1 — Core Loop (no agent needed):** Pick a project → **Create sample issue and proposal** → open the issue → inspect the **Redline** panel (Medium risk, `1 table`, `1 mention`, Naive Loss Card) → **Merge** → **Undo this merge**.
- **Test 2 — Any Existing Issue:** Open any Jira issue you can edit → **Redline** panel → **+ Propose edit** (or ask **Redline Assistant** in Rovo) → review Inline or Side-by-side diff → **Merge** → **Undo merge**.
- **Test 3 — Concurrent Edits & Conflicts:** On Redline Home → **Sample issues** → **Propose again** → **Simulate edit: no overlap** (auto-rebases cleanly on merge). Then undo, **Propose again** → **Simulate edit: overlap** (isolates the conflict and lets you merge only the clean changes).
- **Test 4 — Rovo Assistant *(optional)*:** Open Rovo chat → **Redline Assistant** → run the starter prompt on an issue. Confirm a proposal is saved and Jira remains unchanged until you merge.
- **Test 5 — Safety Net *(optional)*:** Enable in **Project settings → Redline** → open issue **History** tab → **Protect this issue** → delete a table in Jira's editor → click **Check now** → **Compare and restore**.
- **Test 6 — External MCP Client *(optional)*:** Connect an MCP client using the instructions in [Agents and MCP](#agents-and-mcp) below to verify all five read/propose tools.

---

## How It Works

### System Architecture

```mermaid
flowchart TD
    subgraph Doors["Front Doors (Propose & Review)"]
        UI["Custom UI (React)<br/>Panel · Home · Settings<br/>22 Forge resolvers"]
        Rovo["Redline Assistant (Rovo)<br/>rovo:agent · 5 actions<br/>Propose only"]
        MCP["External MCP Client<br/>rovo:mcp · 5 tools<br/>0 merge tools"]
    end

    subgraph Core["Pure TypeScript Core (app/src/core/ — Zero @forge imports · Zero LLM · Zero Egress)"]
        ADF["ADF Engine &amp; Diff<br/>Anchored blockRef ops"]
        Loss["Preserve &amp; Naive Loss<br/>Tables, mentions, images"]
        Merge["3-Way Merge &amp; Order Sim<br/>Collision radar"]
        Lock["Write Lock &amp; Undo<br/>SHA-256 token checks"]
        Safety["Safety Net Engine<br/>Damage detection &amp; restore"]
    end

    subgraph Ports["Ports &amp; Adapters"]
        JP["JiraPort → ForgeJira<br/>Jira Cloud REST v3<br/>asUser() for every write"]
        ST["Store → Forge KVS<br/>12 key families<br/>cs · q · snap · ver · prot · lock"]
    end

    UI --> Core
    Rovo --> Core
    MCP --> Core

    Core --> JP
    Core --> ST

    JP --> Jira[("Jira Cloud")]
    ST --> KVS[("Atlassian Forge Storage")]
```

### Guarded Merge & Undo Flow

```mermaid
sequenceDiagram
    participant A as Agent (Rovo / MCP) or Composer
    participant C as Redline Core
    participant K as Forge KVS
    participant J as Jira Cloud REST
    participant U as Reviewing Human

    A->>C: propose_changes (anchored ops + baseToken)
    C->>K: Save changeset (status: open)
    Note over A,J: Jira issue is untouched until a human approves

    U->>C: Open proposal & inspect redline diff
    C-->>U: Risk tier, Naive Loss proof, Collision Radar, SHA-256 digest

    U->>C: Click Merge
    C->>K: Acquire per-issue lock + write intent
    C->>J: Re-read current issue (asUser)
    C->>C: Verify SHA-256 base token & 3-way merge
    C->>J: Write only changed fields (asUser)
    C->>J: Read back to verify & detect interleaving
    C->>K: Store reversible block patches + release lock
    C-->>U: Verified Merge Receipt (history credits U)

    opt One-Click Undo
        U->>C: Undo this merge
        C->>K: Load reversible block patches
        C->>J: Replay revert keeping non-overlapping edits (asUser)
        C-->>U: Restored & verified
    end
```

Deep-dive docs: [docs/architecture.md](docs/architecture.md) · [docs/adf-engine.md](docs/adf-engine.md) · [docs/data-model.md](docs/data-model.md) · [docs/permissions.md](docs/permissions.md) · [docs/runbook.md](docs/runbook.md).

### Security Model

- **Agents propose; humans merge.** Neither Rovo actions nor MCP tools expose a merge or direct-write endpoint.
- **Strict `asUser()` writes.** Every Jira mutation in `app/src/adapters/forge-jira.ts` executes under the reviewing user's context, so Jira permissions and history attribution are always preserved.
- **Minimal surface.** Four Forge scopes, zero `permissions.external` entries, zero outbound network calls, and zero LLM calls in the core engine.
- **Scoped `asApp()` reads.** Confined to background safety-net trigger/scan workers for explicitly protected issues. User-facing resolvers and tools verify caller permissions from `context.accountId` in the same handler.
- **Governance & Privacy.** See [SECURITY.md](SECURITY.md), [PRIVACY.md](PRIVACY.md), [SUPPORT.md](SUPPORT.md), and [CHANGELOG.md](CHANGELOG.md).

---

## Production Readiness & Evidence

| Area | Evidence in Repository |
|---|---|
| **Correctness** | Golden (`14` fixtures), property (`P2`/`P4`/`P5` 1,000 runs each, `P3` 200 runs), interleaving (`520` schedules, `0` silent overwrites), and idempotency (`14` scenarios) |
| **Safety** | Per-issue write lock, intent + SHA-256 pre-write token check, read-back reconciliation, conflict attribution, one-click Undo, and safety-net restore (`40/40` damage corpus pairs) |
| **Security** | 4 Forge scopes, zero `permissions.external`, `asUser`-enforced writes, 5-identity authz matrix, hostile XSS/markup corpus ([SECURITY.md](SECURITY.md)) |
| **Privacy** | 90-day default retention, Markdown/JSON audit report excluding raw snapshots, project-admin purge controls ([PRIVACY.md](PRIVACY.md)) |
| **Observability** | Structured JSON logs with zero issue text, in-app **Settings → Diagnostics** probes, Forge Console alert targets ([docs/runbook.md](docs/runbook.md)) |
| **Release & CI** | Automated `typecheck`, `lint`, `--coverage` gates (`85/85/75`), zero unsafe DOM sinks, manifest scope-freeze check, `npm audit --omit=dev --audit-level=high`, Playwright + axe in [.github/workflows/ci.yml](.github/workflows/ci.yml) |
| **Accessibility** | Keyboard-only review path (`j`/`k`/`n`/`m`/`u`/`?` + Tab), light & dark themes, `0` axe violations across all UI suites |
| **Runs on Atlassian** | Zero `permissions.external` egress; `forge deploy -e production` (`[2.2.0]`) and `-e development` (`[2.7.0]`) confirmed eligible for the Runs on Atlassian program |

### Test Suite Totals

- **55** Vitest test files (**372** passing tests)
- **40** Chromium Playwright UI & `@axe-core/playwright` checks (**0** accessibility violations)
- **3,000+** property-based runs (`P2`, `P4`, `P5`, plus `P1`, `P3`, `P6`, `P9`)
- **520** injected interleaving schedules (**0** silent overwrites)
- **40 / 40** safety-net damage-detection pairs passed
- **30 / 30** offline benchmark golden documents preserved non-target rich-text nodes on Redline while the naive Markdown round-trip control dropped structured nodes (`FakeJira` harness; live site scripts available under `app/bench/`)

---

## What Redline Cannot Do

1. Redline reviews changes that come through it: from the Redline panel, Redline Assistant, or an MCP client.
2. It cannot block edits made elsewhere (Jira's editor, automation, other apps). For protected issues, it records versions and flags large losses after the fact so you can restore.
3. It reads and writes only an issue's description, summary, labels, and priority. Attachments, comments, links, and other fields are never touched.
4. A merge is written to Jira as you, and Jira's history shows you.
5. Proposals and protected-issue versions are stored in Atlassian's Forge storage on your site. Nothing leaves Atlassian.
6. If Jira events are delayed, the safety net can lag. **Check now** reads the issue immediately.
7. **Jira has no conditional update** (JRACLOUD-26005). Redline checks what you reviewed, acquires a per-issue lock, writes, and reads back. An edit landing in the few milliseconds between the final check and the write can still be overwritten; Redline flags the merge as interleaved and offers undo.
8. **The risk tier is structural, not semantic.** It counts blocks, removed text, and lost media, mentions, links, and tables. It cannot judge whether a rewritten sentence is factually wrong. The reviewing human is the check.
9. **Size and history caps.** Descriptions over 200 KB are refused (`FIELD_TOO_LARGE`). Redline retains up to 100 versions per protected issue and 90 days of history by default.
10. **Where it runs.** Jira Cloud new issue view. Visible to users with edit permission. Proposing requires Browse; merging, undoing, and restoring require Edit.
11. **MCP requires admin opt-in.** External clients can invoke Redline's five tools only after a site/org admin enables external access.
12. **Benchmark transparency.** Offline numbers come from 30 synthetic golden documents exercised against the production TypeScript core; the "control" is Redline's own naive text round trip.

### Limits and Budgets

| Budget / Limit | Value | Reference |
|---|---|---|
| Near-limit large doc (`E-B11`, ~1,900 blocks / >150 KB) | Read + resolve + apply + diff + token test (`940ms` total; `< 2s`/stage) | `app/test/adf/resolve.test.ts` |
| Max issue field size (`FIELD_MAX_BYTES`) | `200,000` bytes (`~200 KB`) | [docs/data-model.md](docs/data-model.md) |
| Max operations per proposal (`MAX_OPS`) | `50` | [docs/data-model.md](docs/data-model.md) |
| Safety-net scan batch / backfill cap | `40` issues/scan · `200` backfill cap | [docs/data-model.md](docs/data-model.md) |
| Version & default retention caps | `100` versions/issue · `90` days retention | [docs/data-model.md](docs/data-model.md) |
| Forge execution ceilings | `25 s` resolvers · `55 s` Rovo actions | [docs/runbook.md](docs/runbook.md) |

---

## Agents and MCP

Five read/propose tools are exposed over both Rovo (`rovo:agent`) and MCP (`rovo:mcp`). **There is no merge tool.**

| Tool | Purpose |
|---|---|
| `read_issue_for_edit` | Returns the issue's ADF block outline, `blockRef` anchors, and SHA-256 base token |
| `propose_changes` | Validates and stores a proposal without modifying Jira |
| `get_changeset` | Inspects proposal status, risk tier, diff summary, and conflict state |
| `list_changesets` | Lists proposals for an issue or project |
| `withdraw_changeset` | Lets the proposer withdraw an open proposal |

An agent skill definition lives at [app/skills/redline/SKILL.md](app/skills/redline/SKILL.md).

**Connect an external MCP client** (see [docs/agent-surface.md](docs/agent-surface.md)):

1. Install Redline on a Jira site with Rovo enabled and ask a site/org admin to enable external access under **Connected apps**.
2. Point the client to `https://mcp.atlassian.com/forge/93f38277-cb71-47e2-9650-942ea78f5dc2`:
   ```bash
   claude mcp add --transport http redline https://mcp.atlassian.com/forge/93f38277-cb71-47e2-9650-942ea78f5dc2
   ```
3. Copy [app/skills/redline/SKILL.md](app/skills/redline/SKILL.md) into the client's skills folder.

---

## Develop & Deploy

```bash
cd app
npm ci
npm run typecheck && npm run lint && npm test -- --coverage
npm run build && npm run test:ui
```

Environment setup and release checklists live in [docs/deployment.md](docs/deployment.md). Production deploys run through the guarded **Forge production deploy** GitHub Actions workflow after configuring `FORGE_EMAIL` and `FORGE_API_TOKEN` and typing `DEPLOY` at manual dispatch.

---

## Related Work

Redline complements approval and policy gates such as AgentGate and `agent-change-gate`. A policy gate decides *whether* an agent may act; Redline shows *exactly what* will change, merges it only if nothing changed underneath, and undoes it in one click.

---

## Roadmap

Planned future capabilities (not yet implemented in the current release):

- **Two-person rule for High-risk proposals** — require an independent second reviewer when structural risk is `High`.
- **Run-level undo** — group proposals by agent run to revert multi-issue batches together.
- **Per-agent auto-merge policies** — graduate trusted agents individually based on scorecard history.
- **Atlassian Marketplace listing & Teamwork Graph integration** — pending partner verification and Marketplace security review.
- **Confluence page support** — bring the same propose, review, merge, and undo workflow to Confluence pages.

---

## Licence

[MIT](LICENSE).
