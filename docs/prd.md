# Redline · Product Requirements (PRD)

**File:** `prd.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sat 21 Nov 2026 · **For:** Rk and a coding agent

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** Sections 1–5 say what Redline is and is not. Section 6 holds the user stories with acceptance criteria. Section 7 turns them into numbered requirements (FR, NFR) that the other files implement and `testing.md` verifies. A coding agent should treat every `FR-nn` as a contract and every `US-nn` acceptance block as a test to write.

---

## 1. Summary

| Item | Decision |
|---|---|
| Hackathon | Codegeist 2026, Atlassian Forge, on Devpost. Theme "Build with context. Ship with confidence." |
| Category | **Apps for Software Teams** |
| Problem statement | **Redline: pull requests for Jira work items** ("Suggesting mode for Jira") |
| One-line pitch | AI agents can now edit your Jira issues, but Jira gives them no preview, no conflict check and no undo. Redline turns an edit into a proposal you review as a redline diff, merges it only if nothing changed underneath, as you, and reverts it in one click |
| Backup (switch only on the written triggers) | Airlock rungs 1–2 in Business Teams. The triggers live in `codegeist-final-answer.md`, section 8 |
| Team | Solo assumed. Hours per week not yet known (see section 11) |
| Hard deadline | Wed 23 Dec 01:30 IST (Tue 22 Dec 12:00 pm PT). Submit by Sat 19 Dec |
| Prize target | One category prize, plus the **Best Agents** bonus pool if the Rovo agent qualifies. A submission can win at most one grand prize and one bonus [S] |
| Judging | Five criteria at 20% each: Technological Implementation, Design, Potential Impact, Innovation/Idea, Presentation [S] |

**Three layers.**

| Layer | What it does | Needs the agent to cooperate? |
|---|---|---|
| **1. Changesets (the core)** | Propose, diff, merge, revert, with conflict handling | Yes. The agent calls Redline's tools |
| **2. Safety net** | Keeps versions of protected issues, flags damage (lost images, mentions, tables, big deletions) from *any* edit, and restores the last good version | **No.** It works from update events and scans |
| **3. Front doors** | Issue panel and home page for people, a Rovo agent, MCP tools for outside agents, a `SKILL.md` | n/a |

**Why layer 2 exists.** Forge cannot intercept the native editor or Atlassian's own MCP tools [S], so layer 1 only protects writers that use Redline. Layer 2 gives value on day one without anyone changing behaviour, and it makes "for people and agents" true.

---

## 2. Problem and evidence

Redline's pitch must never claim more than this table supports.

| Claim | Evidence | Tag |
|---|---|---|
| Jira's REST API has no conditional update, so concurrent writes are last-write-wins | JRACLOUD-26005, closed Won't Do in 2015 | [S] |
| An edit through Atlassian's own tools can drop inline images (ADF media nodes) from a description | A developer-community report titled "Rovo MCP server: no attachment upload tool and description drops ADF media nodes on edit", and ECO-1688 (Won't Fix, 6 Oct, 0 votes, 2 watchers) | **[C]** the reporter's claim. Spike W1 reproduces it, or the pitch says exactly what was observed and when |
| There is no per-tool switch for Atlassian's MCP server. An org with Atlassian Guard can block the whole server, for OAuth clients only | ROVO-1143; the Guard support page | [S] |
| People care about controlling MCP use | ECO-1922 has 47 votes, about *who may use MCP*, not about previews or undo | [S]. Do not stretch it |
| Approval gates for agents exist | A Marketplace app (AgentGate) and a public Codegeist entry (`agent-change-gate`) decide *whether* an agent may act | **[C]** README and listing text, re-check before naming them |
| History and revert apps exist | Marketplace apps that revert a description or diff watched fields | **[C]** re-check before naming them |
| No neighbour is propose-first | My reading of the lane map | [I]. Say "as far as I could tell" |

The honest framing for judges: *the damage tickets have almost no votes; the argument is the mechanism, the measurement and the working product, not popularity.*

---

## 3. Users and jobs

| Persona | Who | Job to be done | What Redline gives them |
|---|---|---|---|
| **Requester** | A team member who asks an agent (Rovo chat or an outside client) to change an issue | "Let the agent draft the edit; I do not want my issue rewritten behind my back" | The agent can only propose. Jira is unchanged until a person merges |
| **Reviewer** | A team lead, or the requester themself | "Show me exactly what will change, and let me undo it" | A redline diff, a risk tier, a "keeps 2 mentions, 1 image" report, merge as me, revert in one click |
| **Admin** | A Jira or project admin | "Control how much autonomy agents get, and see damage when it happens" | Per-project policy, a safety net with Restore, export, purge, diagnostics |
| **Agent** | Rovo Assistant, or any MCP client | "Edit precisely, learn from rejections" | Five tools, anchored ops, readable errors with hints, a `SKILL.md` |
| **Judge** | A Codegeist reviewer on a clean site | "See it work end to end in two minutes" | An empty-site path: one button creates a sample issue and a sample proposal. No agent, Rovo or MCP needed |

---

## 4. Principles

1. **Never write without a human merge.** The agent surface has no merge tool. Merging is only ever a person's click (the only exception is the explicit `auto_merge_low` project policy, which merges as the proposing user and records it).
2. **What you see is what you merge.** The panel sends the tokens of what the reviewer saw. If anything differs, nothing is written (`STALE_VIEW`).
3. **Preserve what you do not understand.** Unknown nodes, marks and attributes pass through untouched. Blocks that no op targets stay byte-identical (the *untouched-block invariant*).
4. **Every change is undoable.** Merge records block patches; revert replays them.
5. **Deterministic core.** No LLM, no egress, no clock or randomness inside `core/`. Everything is testable with plain Node.
6. **Fail safe and say why.** Errors name the problem and the next step in words a model can act on.
7. **Honest limits in the product and the README.** Redline cannot stop a writer that bypasses it; the safety net detects after the fact.

---

## 5. Scope

**In scope (v1 contract).**
- Changesets with ops `replace_text`, `insert_block_after`, `delete_block`, `set`, `add`, `remove` on four fields: `description`, `summary`, `labels`, `priority`.
- Review in the issue panel: redline diff, risk tier, preserve report, merge (full or partial), reject with comment, withdraw, revert.
- Rebase on merge, conflict display, WYSIWYG merge, idempotent tools, per-issue write lock, write-ahead intent, read-back verification.
- Five tools shared by the Rovo agent and the MCP module: `read_issue_for_edit`, `propose_changes`, `get_changeset`, `list_changesets`, `withdraw_changeset`.
- Safety net: "Protect this issue", project backfill, update-event handler, hourly scan, "Scan now", damage flag, restore.
- Home page (Apps menu) with the empty-site sample flow; project settings page (policy, safety net, export, purge, diagnostics).
- Benchmark, golden fixtures, property and interleaving tests, an honest README.

**Stretch, in cut order (cut first to last).** Teamwork Graph connector; run revert (undo everything one agent run did); `log_finding`; cross-project review queue; lost-update heuristic; auto-merge; settings polish.

**Never cut.** The sample-issue button, the benchmark, the clean-site rehearsal, the video, the basic Rovo agent, the honest-limits section.

**Out of scope (non-goals).**
- Whole-description writes. No op and no tool accepts a full document.
- Confluence, Bitbucket, Jira Service Management specifics, Data Center.
- Custom fields, comments, attachments, issue links, workflow transitions, bulk operations.
- Preventing edits made through the native editor or Atlassian's own MCP tools.
- Any LLM call, any outbound network call (no egress in v1).
- Restoring a deleted attachment.
- Seeing proposals without Edit permission on the issue (the panel is visible to editors only [S]).

---

## 6. User stories and acceptance criteria

Format: *Given / When / Then*. "Tokens equal" means the per-field tokens of the issue are unchanged.

**US-01 · Propose instead of write.** *As an agent,* Given issue `SW-12` with a table, two mentions and an inline image, When I call `propose_changes` with three valid ops, Then a changeset with status `proposed` exists, the issue's tokens are equal to before, and the response has `changesetId`, `riskTier`, `summary` and `nextStep`. Calling again with the same `requestId` and payload returns the same `changesetId` with `idempotent: true`.

**US-02 · Read before editing.** *As an agent,* When I call `read_issue_for_edit`, Then I get the description as numbered blocks (each with `ref`, `type`, `lines`), per-field tokens, and the list of open proposals. Reading never changes anything.

**US-03 · Review a redline diff.** *As a reviewer,* Given a proposal, When I open the panel, Then I see who proposed it (person, agent label, front door), the rationale, the risk tier with reasons, what is preserved, and a diff where deletions and insertions are marked in text (`[-` `-]`, `[+` `+]`) as well as styled.

**US-04 · Merge as me.** *As a reviewer,* When I click **Merge**, Then Redline writes only the touched fields, as me, reads them back and verifies. Jira's history shows my name. The changeset becomes `merged` with a timeline entry "merged by <me>".

**US-05 · Reject with a comment.** *As a reviewer,* When I click **Reject with comment** and enter text, Then the status is `rejected`, and `get_changeset` returns my comment to the agent.

**US-06 · Conflicts and rebase.** *As a reviewer,* Given a colleague edited a *different* block since the proposal, Then the panel says "The issue changed after this was proposed. Redline re-applied the proposal to the current text and nothing overlaps." and merge applies on top, with nothing of the colleague's edit lost. Given the colleague edited the *same* text, Then the op shows as a conflict with theirs against proposed, and I can **Merge the {n} changes that still apply** (`partial: true`).

**US-07 · Revert in one click.** *As a reviewer,* Given a merged changeset, When I click **Revert** and confirm the preview, Then the patches are replayed, later edits to other blocks are kept, and the status is `reverted`. If someone edited the same block, I choose per block: keep theirs or revert anyway.

**US-08 · Withdraw and supersede.** *As a requester,* When I (or the agent) withdraw an open proposal, Then it becomes `withdrawn`. When the same agent proposes again for the same targets, Then the older one becomes `superseded`.

**US-09 · Risk and preserve report.** *As a reviewer,* Then every proposal shows a deterministic risk tier (`low`, `medium`, `high`) with reason codes, and counts of media, mentions, links, tables and unknown nodes before and after. A `delete_block` is always `high`.

**US-10 · Judge path.** *As a judge on an empty site,* When I open **Apps → Redline** and click **Create sample issue and proposal**, Then within one minute I can see the diff, merge, and revert, with no agent, Rovo or MCP. On the home page, the sample row's buttons **Simulate edit: no overlap** (a colleague edits another paragraph) and **Simulate edit: overlap** (a colleague edits the same sentence) show rebase and conflict.

**US-11 · Rovo Assistant.** *As a requester,* When I ask Redline Assistant in Rovo chat to "tighten the repro steps and add acceptance criteria", Then it reads the issue, proposes, reports the changeset id and risk, and tells me to review in the panel. It never claims a change is made until `get_changeset` says `merged`.

**US-12 · Outside MCP client.** *As an outside agent (only if spike W2 passes),* When an admin enables external exposure and I connect, Then `tools/list` shows the five tools and `tools/call` works as the invoking user.

**US-13 · Safety net.** *As an admin,* When I protect an issue (or run a backfill) and an edit that bypasses Redline removes an image, a mention, a table or at least `damageRemovedPct` of the text, Then the History tab shows **Damage detected** with the diff and **Restore previous version**. Restore runs as me and is recorded as a revertible changeset. The actor is shown as a person, an app or unknown, never as "Rovo".

**US-14 · Policy.** *As an admin,* I can set per project: `reviewMode` (`review_all` or `auto_merge_low`), `allowSelfMerge`, `safetyNetEnabled`, `damageRemovedPct`, `retentionDays`.

**US-15 · Export and purge.** *As an admin,* I can export a project's Redline history as JSON and purge expired or all Redline data with a typed confirmation.

**US-16 · Safe retries.** *As an agent,* Retrying a call with the same `requestId` never creates a second changeset. Two concurrent merges of the same changeset never both write.

**US-17 · Diagnostics.** *As an admin,* **Diagnostics** shows app and contract versions, today's counters, last event and last scan times, and self-checks (storage, Jira read, permissions).

**US-18 · Accessible review.** *As a keyboard or screen-reader user,* I can review, merge, reject and revert without a mouse; the diff never relies on colour alone.

**US-19 · Limits visible.** *As anyone,* A "What Redline cannot do" link in the panel and in settings shows the honest limits. The text is in `submission.md`, section 6, and is the same text as the README.

---

## 7. Requirements

### 7.1 Functional

| ID | Requirement | Story | Verified by |
|---|---|---|---|
| FR-01 | A changeset is one record that moves through `proposed → merged → reverted` (and the other statuses in `data-model.md`) | US-01, 04, 07 | golden, property |
| FR-02 | `propose_changes` validates input, resolves every op against the current content in memory, stores the changeset and writes nothing to Jira | US-01 | golden, idempotency |
| FR-03 | Ops are anchored to text that exists. `replace_text.find` must match exactly once inside one text block | US-01 | golden |
| FR-04 | Ops apply sequentially; each resolves against the content left by the previous op | US-01 | golden |
| FR-05 | `insert_block_after` converts a Markdown subset to ADF; anything else fails with `UNSUPPORTED_MARKDOWN` | US-01 | golden |
| FR-06 | `delete_block` is always `high` risk and never auto-merges | US-09 | golden |
| FR-07 | Per-field tokens: `sha256hex(canonicalJson(value)).slice(0, 32)`; description is normalized first | US-04 | property |
| FR-08 | The panel shows a diff computed from the same re-resolution the merge will use | US-03 | ui smoke |
| FR-09 | Merge sends `expectedCurrentTokens` and `expectedResultTokens`; any mismatch returns `STALE_VIEW` and writes nothing | US-04 | interleaving |
| FR-10 | Merge runs as the reviewing user (`asUser`), writes only the touched fields, reads back and verifies | US-04 | e2e |
| FR-11 | Merge takes a per-issue lock (90 s TTL), records a write-ahead intent, does a pre-write `updated` check and a post-write changelog-window check | US-16 | interleaving |
| FR-12 | Ops that cannot apply are reported per op (`ready`, `already-applied`, `conflict`); `partial: true` merges the ready ones | US-06 | golden |
| FR-13 | Revert replays block patches matched by fingerprint, falling back to a word-level 3-way merge for text-only blocks, else reports a conflict per block | US-07 | property |
| FR-14 | Reject requires a comment of 1 to 500 characters | US-05 | golden |
| FR-15 | A newer proposal from the same agent and person covering the same targets supersedes the older open one | US-08 | golden |
| FR-16 | Risk tier is computed by the rules in `adf-engine.md`; never by a model | US-09 | golden |
| FR-17 | `requestId` makes `propose_changes` idempotent through a `FAIL_IF_EXISTS` claim; reuse with another payload returns `REQUEST_ID_REUSED` | US-16 | idempotency |
| FR-18 | `read_issue_for_edit` returns blocks with `ref`, `type`, `lines` (and `rows` for tables), tokens and open proposals, truncated at 40,000 characters of text | US-02 | golden |
| FR-19 | The Rovo agent and the MCP module share the five action modules. No tool merges | US-11, 12 | e2e |
| FR-20 | Identity of the proposer is the authenticated invoking user. `via` is set by the adapter. `agentName` is self-declared and display-only | US-03 | e2e |
| FR-21 | `auto_merge_low` merges a `low` proposal as the proposing user, only if `allowSelfMerge` is true and the user can edit; recorded as `auto: true` | US-14 | golden |
| FR-22 | Project policy: `reviewMode`, `allowSelfMerge` (default true), `safetyNetEnabled` (default false), `damageRemovedPct` (default 30), `retentionDays` (default 90) | US-14 | ui smoke |
| FR-23 | Protecting an issue stores a baseline version; the update-event handler and the hourly scan record new versions when tokens change | US-13 | safety-net corpus |
| FR-24 | Damage = lost media, mentions, tables or unknown nodes, or removed text at or above the project threshold. Links are excluded to avoid noise | US-13 | safety-net corpus |
| FR-25 | Events caused by Redline itself are skipped (`selfGenerated`, `lastwrite`, `lock`) | US-13 | safety-net corpus |
| FR-26 | Restore runs as the user, records a changeset with `via: 'safety-net'`, and can itself be reverted | US-13 | e2e |
| FR-27 | The actor of a version is shown as person, app or unknown | US-13 | ui smoke |
| FR-28 | The home page lists projects the user can create issues in and creates the sample issue and proposal | US-10 | e2e |
| FR-29 | `createSample` supports scenarios `basic`, `rebase` and `conflict` | US-10 | e2e |
| FR-30 | Export returns JSON capped at 2 MB; purge needs the typed word `DELETE` | US-15 | e2e |
| FR-31 | Diagnostics returns versions, counters, last event and scan times, self-checks | US-17 | ui smoke |
| FR-32 | Every API result is `{ ok: true, data }` or `{ ok: false, error }` with a code from the error table, a message, a hint and `retryable` | all | golden |
| FR-33 | Features that can be cut are behind flags in `core/features.ts` so Lite is a configuration, not a rewrite | n/a | ui smoke |
| FR-34 | Storage keys, caps and TTLs are exactly those in `data-model.md` | n/a | golden |

### 7.2 Non-functional

| ID | Requirement | Target (my estimate, measured in the benchmark) |
|---|---|---|
| NFR-01 | Propose on a 50 KB description | p95 under 3 s |
| NFR-02 | Panel first content | p95 under 2 s |
| NFR-03 | Merge, including read-back | p95 under 6 s |
| NFR-04 | Every handler finishes inside the platform default of 25 s (actions 55 s) [S] | no timeouts in the benchmark |
| NFR-05 | Silent overwrites in the interleaving harness | 0 in at least 500 injected interleavings |
| NFR-06 | Untouched-block invariant | 100% of golden and property runs |
| NFR-07 | Revert returns the original for every block the change did not touch | 100% of at least 1,000 property runs |
| NFR-08 | Accessibility | WCAG 2.2 AA for contrast, keyboard operation, focus, labels; diff never colour-only |
| NFR-09 | Privacy | Redline data stays in Forge storage; no egress; no content in logs; retention default 90 days |
| NFR-10 | Compatibility | Jira Cloud, new issue view only [S] |
| NFR-11 | Logging | At most one structured line per request; under the 100 lines per runtime-minute limit [S] |
| NFR-12 | Quotas | Stay inside KVS limits: 240 KiB per value, 4,000 reads and 4,000 writes per minute per installation, counted in 10 KB units [S] |

---

## 8. The judge path (acceptance for the hackathon)

1. Admin installs from the link on a clean site (site admin, not an app contributor).
2. **Apps → Redline** → pick a project → **Create sample issue and proposal**. (If no project exists, the page says how to create one.)
3. The sample issue opens with the panel: *1 proposal waiting*, risk **Medium**, "Keeps 1 table, 1 mention".
4. Review the redline diff → **Merge** → Jira shows the change under the judge's name.
5. **Revert** → the original is back.
6. Home page, sample row: **Propose again**, then **Simulate edit: no overlap**; open the issue: the banner says Redline re-applied the proposal; **Merge**. **Undo this merge**, **Propose again**, **Simulate edit: overlap** → conflict → **Merge the 2 changes that still apply**.
7. Optional: ask Redline Assistant in Rovo chat on any issue; optional: outside MCP client; optional: protect an issue and edit it badly to see **Damage detected**.

Every admin or consent step on this path is written into the test instructions (`submission.md`).

---

## 9. Success metrics (targets, not results)

| Metric | Target | How measured |
|---|---|---|
| Untouched-block invariant | 100% | golden fixtures plus property tests |
| Silent overwrites | 0 in at least 500 injected interleavings (fake Jira), plus a real-Jira trial reported as caught-before-write, flagged-after-write, undetected | interleaving harness, `bench/` |
| Revert correctness | 100% in at least 1,000 property runs | property tests |
| Lost media, mentions, tables or attachments on the Redline path | 0 of 30 benchmark issues | `bench/run-redline.ts` |
| Same measure on the control path and on the native tool | Reported exactly as observed, with date and version | `bench/run-control.ts`, W1 notes |
| Install to first redline on a clean site | 3 minutes or less, median of 3 stopwatch runs | rehearsal |
| Safety-net recall and precision on the corpus | At least 90% each (stretch) | `test/safety-net` |
| Video | Under 4:50, public, tested logged out | upload check |

---

## 10. Dependencies and constraints

- Forge platform limits [S, `codegeist-final-answer.md`]: 25 s default timeout, 55 s for actions, 900 s async; 5 MB payload; 100 egress requests and 100 log lines per runtime-minute; manifest 200 KB. A scope or egress change after release forces a major version and admin re-consent. Freeze scopes at G1.
- `rovo:mcp` is Preview: external exposure is off by default, an admin enables it per installation, one module per app, at most 50 actions, tools run as the invoking user [S].
- Rovo must be active on the test site for the agent and MCP tools to appear [S].
- Install links do not work for apps with a license or submitted for Marketplace listing [S]. Marketplace default: no.

---

## 11. Assumptions and open questions

| # | Assumption or question | Why it matters | Resolved by |
|---|---|---|---|
| 1 | You are solo | Capacity drives scope; with a partner, split Core (you) and Panel/Design (them) | Your answer |
| 2 | Hours per week you can give Redline | Under about 26 hours a week, start in **Lite** from day one; under about 13, even Lite will not fit (`roadmap.md`, section 3) | Your answer |
| 3 | Native damage reproduces (W1) | Strengthens the Impact story; the pick stands either way | W1, by Sun 29 Nov |
| 4 | Outside MCP client works (W2) | The MCP bonus claim; Rovo-first demo otherwise | W2 |
| 5 | Update events are reliable (W3) | Decides whether the safety net is a headline feature or a "Scan now" feature | W3 |
| 6 | A description-only `PUT` preserves attachments and inline media (W4) | Blocks the write path if false | W4 |
| 7 | A clean second-site install works for a non-contributor site admin (W5) | The judge path | W5 |
| 8 | The panel can render a diff that reads like a redline (W6) | The hero of the video | W6 |

---

## 12. Risks (short; full list in `roadmap.md`)

| Risk | Signal | Response |
|---|---|---|
| A close clone appears | Gallery and repo checks on Mon 23 Nov, Tue 1 Dec, Sun 13 Dec | Compete on depth: ADF-aware rebase, revert, the benchmark. Switch only per the written rules |
| Atlassian ships a native diff and per-change approval | Weekly read of ECO-1689, the changelog and the guardrails guide | Switch to Airlock |
| Review layer grows | Slice C not done by Sat 5 Dec | Ship Lite |
| ADF edge cases | Fewer than 6 of 10 fixtures pass by Fri 27 Nov | Restrict to paragraphs, headings and lists, and fail safely on everything else |
| Judge path fails (admin toggle, empty site, first-use consent) | A clean-site rehearsal fails | The sample button carries the whole story with no agent |
| Update events unreliable | W3 fails | "Scan now" plus hourly scan; keep the safety net out of the video |

---

## 13. Glossary

| Term | Meaning |
|---|---|
| **ADF** | Atlassian Document Format, the JSON Jira Cloud uses for rich text |
| **Block** | A top-level ADF node of a description (paragraph, heading, list, table, panel, code block, media group, rule, expand, or an unknown type) |
| **Changeset** | The single record for a preview, proposal, merge and revert |
| **Token** | A 32-hex per-field hash that identifies the exact content a reviewer saw |
| **`blockRef`** | `b{index}-{fp8}`: a block's index plus the first 8 hex of its fingerprint |
| **Preserve-check** | Counts of media, mentions, links, tables and unknown nodes before and after, plus the share of text removed |
| **Rebase** | Re-resolving a proposal's ops against the current content instead of the content it was written against |
| **Partial merge** | Merging only the ops that still apply |
| **Safety net** | Version chain plus damage detection plus restore for protected issues |
| **Lite** | The reduced build: propose, preview, merge, revert, sample flow and the Rovo agent, with the safety net, settings page, auto-merge, review queue and partial merge switched off |
| **Front door** | A way in: panel, Rovo agent, MCP tools |
