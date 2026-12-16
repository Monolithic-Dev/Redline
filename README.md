# Redline

**Pull requests for Jira work items.** An agent or a person proposes an edit. You review it as a redline diff. Redline merges it only if nothing changed underneath, as you, and undoes it in one click.

Built for Codegeist 2026 (Apps for Software Teams). Atlassian Forge, Jira Cloud. No LLM in the core, no outbound network calls.

**Demo video:** Pending public YouTube upload · **Install:** Pending production Forge deploy · **Judge instructions:** below

## Why

Agents can now edit Jira issues, but Jira has no preview, no conflict check and no undo. Its REST API has no conditional update ([JRACLOUD-26005](https://jira.atlassian.com/browse/JRACLOUD-26005)), and a text-only rewrite can drop what it does not understand: images, mentions, tables.

## What it does

1. **Propose.** Anchored edits to a description, summary, labels or priority. Jira is not touched.
2. **Review.** A redline diff, a risk tier with reasons, and what is preserved.
3. **Merge as you.** Only if nothing changed underneath; a changed paragraph elsewhere is re-applied on top; a changed sentence is flagged and the rest merges.
4. **Undo.** One click; later edits that do not overlap are kept.
5. **Safety net.** For protected issues, versions are kept, large losses from edits that bypass Redline are flagged, and one click restores.

## Setup and testing

**You need:** a Jira Cloud site where you are a site admin (a free site works) with at least one software project. No accounts, keys or payments. Redline makes no outside network calls.

### Setup

1. Open the production install link once deployed. Choose your site and click **Get app**.
2. The consent screen lists four permissions (`read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`). Accept. Only a site admin can install; an app contributor on someone else's site cannot.
3. In Jira's top bar open **Apps** and choose **Redline**.

### Test 1. The main path (no agent, Rovo or MCP needed)

1. Pick a project and click **Create sample issue and proposal**, then open the new issue.
2. Find the **Redline** panel on the issue. Expect: 1 proposal waiting, risk **Medium**, and what it keeps (`1 table`, `1 mention`).
3. Read the redline diff. Deletions and insertions are marked with `[- -]` and `[+ +]` as well as colour. The issue itself has not changed yet.
4. Click **Merge**. Expect confirmation that the merge was read back from Jira. Jira's history shows your name.
5. Click **Undo this merge**, then **Undo merge**. Expect the description to return to its pre-merge state.

### Test 2. A colleague edits while you review

1. On the Redline page, in **Sample issues**, click **Propose again**, then **Simulate edit: no overlap** (a colleague edits another paragraph).
2. Open the issue. Redline re-applies the proposal to the current text with nothing overlapping. Click **Merge**; your changes land and the colleague's sentence is kept.
3. Click **Undo this merge**, **Propose again**, then **Simulate edit: overlap** (a colleague edits the same sentence).
4. Open the issue. One change is marked conflicting and two still apply. Click **Merge the 2 changes that still apply**. The skipped change is listed separately.

### Test 3. Rovo (optional, needs Rovo on your site)

Open Rovo chat, choose **Redline Assistant**, open the sample issue and use the first conversation starter ("Tighten the repro steps on this issue and add acceptance criteria"). Expect the assistant to save a proposal and state that nothing has changed in Jira yet. The proposal appears in the issue's Redline panel.

### Test 4. The safety net (optional)

1. In the project, open **Project settings**, choose **Redline**, turn on the safety net, and click **Save settings**.
2. On the sample issue open the panel's **History** tab and click **Protect this issue**.
3. In Jira's own editor delete the table from the description and save.
4. Back in the **History** tab click **Check now**. Expect a damage warning naming the lost table. Click **Compare and restore**, then **Restore this version**.

### Test 5. An outside agent over MCP (optional)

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

**Security model:** Agents can only propose; a person merges, and the write is made as that person, so Jira's own permissions apply and Jira's history shows them. Redline makes no outbound calls and has no secrets, and it stores proposals and the versions of protected issues in Atlassian's Forge storage on your site. Every stored record is returned only after Jira confirms the caller can see the issue. Redline cannot stop other tools from editing an issue; for issues you protect it detects losses afterwards and lets you restore.

## Evidence

Tested offline across deterministic unit, property, fuzz, and UI suites (`app/`):

- **14** golden ADF fixtures (`6` checks each plus container/atom preservation assertions)
- **3,000+** property runs (`P2`: 1,000 valid-ADF checks, `P4`: 1,000 merge/revert round-trips, `P5`: 1,000 concurrent non-overlapping revert survival checks, plus `P1`/`P3`/`P6`/`P9`)
- **520** injected interleaving schedules (`0` silent overwrites, `42` flagged after write)
- **14** idempotency scenarios and **40** safety-net damage-detection pairs (`40` passed)
- **52** Vitest files (`357` passing tests, `89.66%` lines / `96.7%` functions / `76.31%` branches on `src/core/**`) and **28** Chromium Playwright UI & `@axe-core/playwright` checks (`0` accessibility violations)
- **Offline benchmark corpus (`T-E06`):** across all **30** seeded golden specs on `FakeJira`, `0` of `30` Redline edits lost non-target rich-text nodes while our own naive Markdown round-trip control lost nodes on structured documents. Live Jira Cloud site runs (`bench:seed`, `bench:control`, `bench:redline -- --interleave 30`, `bench:report`) await site credentials in `app/.env`.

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

## Agents

Five tools: `read_issue_for_edit`, `propose_changes`, `get_changeset`, `list_changesets`, `withdraw_changeset`. There is no merge tool. An agent skill definition lives at [app/skills/redline/SKILL.md](app/skills/redline/SKILL.md).

To connect an outside MCP client (see [docs/agent-surface.md](docs/agent-surface.md)):
1. Install Redline on a Jira site where Rovo is active and ask a site/org admin to enable external access under **Connected apps**.
2. Point the client to `https://mcp.atlassian.com/forge/<appId>` (for Claude Code: `claude mcp add --transport http redline https://mcp.atlassian.com/forge/<appId>`).
3. Copy [app/skills/redline/SKILL.md](app/skills/redline/SKILL.md) into the client's skills folder.

## Licence

[MIT](LICENSE).
