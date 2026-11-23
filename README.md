# Redline

**Pull requests for Jira work items.** An agent or a person proposes an edit. You review it as a redline diff. Redline merges it only if nothing changed underneath, as you, and undoes it in one click.

Built for Codegeist 2026 (Apps for Software Teams). Atlassian Forge, Jira Cloud. No LLM in the core, no outbound network calls.

## Why
Agents can now edit Jira issues, but Jira has no preview, no conflict check and no undo. Its REST API has no conditional update ([JRACLOUD-26005](https://jira.atlassian.com/browse/JRACLOUD-26005)), and a text-only edit can drop what it does not understand: images, mentions, tables.

## What it does
1. **Propose.** Anchored edits to a description, summary, labels or priority. Jira is not touched.
2. **Review.** A redline diff, a risk tier with reasons, and what is preserved.
3. **Merge as you.** Only if nothing changed underneath; a changed paragraph elsewhere is re-applied on top; a changed sentence is flagged and the rest merges.
4. **Undo.** One click; later edits that do not overlap are kept.
5. **Safety net.** For protected issues, versions are kept, large losses from edits that bypass Redline are flagged, and one click restores.

## How it works
```
Panel · Home · Settings (Custom UI)      Redline Assistant (Rovo)      Outside MCP client
          │ resolvers (22)                       │ five actions                │ five tools
          └────────────────────────┬───────────┴─────────────────────────────┘
                                   ▼
                Core: ADF engine · changesets · write protocol (no Forge imports)
                                   │ ports: JiraPort · Store · Clock · IdGen · Logger
                   ┌───────────────┴────────────────┐
             Jira Cloud REST (asUser)          Forge storage (KVS)
```

Details: `docs/general/architecture.md`, `docs/general/adf-engine.md`, `docs/general/data-model.md`.

## What Redline cannot do
1. Redline reviews changes that come through it: from the Redline panel, Redline Assistant or an MCP client.
2. It cannot block edits made elsewhere: Jira's editor, automation, other apps or Atlassian's own tools. For issues you protect, it records versions and flags large losses after the fact, and you can restore.
3. It reads and writes only an issue's description, title, labels and priority. Attachments, comments, links and other fields are never touched.
4. A merge is written to Jira as you, and Jira's history shows you.
5. Redline stores proposals, and versions of protected issues, in Atlassian's Forge storage on your site. Nothing leaves Atlassian.
6. If Jira's events are delayed, the safety net can lag. **Check now** reads the issue immediately.
7. **Jira has no conditional update** (JRACLOUD-26005). Redline checks what you reviewed against the issue, takes a per-issue lock, writes, and reads the issue back.
8. **The risk tier is structural, not semantic.** It counts blocks, removed text, and lost media, mentions, links and tables.
9. **Size and history caps.** A description over 200 KB is refused (`FIELD_TOO_LARGE`). Redline keeps up to 100 versions per protected issue and 90 days of history by default.
10. **Where it runs.** Jira Cloud, new issue view. Proposing needs Browse permission; merging, undoing and restoring need Edit.
11. **MCP needs an admin.** An outside agent can use Redline's five tools only after a site admin enables external access.

## Related work
Redline works well next to approval and policy gates such as AgentGate and `agent-change-gate`. A gate decides *whether* an agent may act. Redline shows *exactly what* it will change, merges it only if nothing changed underneath, and undoes it.

## Develop
```bash
cd app
npm ci
npm run typecheck && npm run lint && npm test
npm run build && forge lint
```

Full release checklist and commands: `docs/general/deployment.md`.

## Agents
Five tools: `read_issue_for_edit`, `propose_changes`, `get_changeset`, `list_changesets`, `withdraw_changeset`. There is no merge tool. A skill file for outside agents is located at `app/skills/redline/SKILL.md`.

## Licence
MIT.
