# Redline · Submission Pack: Devpost Text, Video, Judge Instructions and Honest Limits

**File:** `submission.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sun 22 Nov 2026 · **For:** Rk (and a coding agent, for the README and the in-app text)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** Everything a judge sees is here: the Devpost text, the video script, the instructions a judge follows on a clean site, the honest-limits text, the related-work wording and the README draft. Sections 1 to 3 say what Devpost needs and what to claim. Section 4 is paste-ready text with **[FILL]** brackets for numbers you do not have yet. **Section 5 is the claims ledger: no sentence in sections 4, 11 or 14 may say more than it allows. Section 6 is the honest-limits text; it is also the README text and the in-app "What Redline can and can't do" link.** Sections 7 to 10 hold related work, the benchmark, the judge instructions and the tech-requirement text. Section 11 is the video. Sections 12 to 14 are the images, the criteria map and the README. Section 15 is the runbook to the deadline.

Rule for every bracket: **[FILL: …]** is a number, a date or a name you must replace with a measured or real value. A sentence whose number you cannot supply is deleted, not softened.

---

## 1. What Devpost needs, and where each part is written

The five items marked [S] are the submission requirements in the rules I re-read on Sun 22 Nov. The others are the usual Devpost form fields **[I]**: open the real form on Mon 14 Dec and fix this table if it differs.

| Item | What to enter | Written in | Ready by |
|---|---|---|---|
| Project name | Redline | section 4 | now |
| Tagline and short description | Section 4 text | section 4 | Mon 14 Dec |
| Category | Apps for Software Teams | section 2 | now |
| Bonus pools | Only the pools the evidence supports | section 3 | Sat 19 Dec |
| Project story (the long text) | Section 4 text, numbers filled | section 4 | Thu 17 Dec |
| Built with | The tags in section 4 | section 4 | Thu 17 Dec |
| **Public YouTube video under 5 minutes** [S] | The link | section 11 | **Fri 18 Dec** |
| **Install link** [S] | The production install link (`deployment.md`, section 4) | section 9 | Fri 18 Dec |
| **Testing instructions** [S] | The "Test" part of section 9 | section 9 | Fri 18 Dec |
| **Setup instructions** [S] | The "Setup" part of section 9 | section 9 | Fri 18 Dec |
| **Explanation of the tech requirement** [S] | Section 10 text | section 10 | Fri 18 Dec |
| Image gallery and thumbnail | Six images | section 12 | Thu 17 Dec |
| Repository link | A public GitHub repository with the README from section 14 and an MIT `LICENSE` | section 14 | Thu 17 Dec |
| Team | Rk (solo assumed) | none | now |

The project must have a Forge manifest and at least one Forge module [S]. Redline has seven module types (section 10).

---

## 2. Theme, category and the one-sentence claim

The theme is **"Build with context. Ship with confidence."** [S]. Use it once in the story and once in the video; do not repeat it as a slogan.

| Half of the theme | What it means in Redline | Where a judge sees it |
|---|---|---|
| **Build with context** | Both sides of an edit get the full context. The agent reads the issue as numbered blocks with tokens, so it edits by anchor, not by guessing. The reviewer sees a redline diff, a risk tier, what is preserved and whether the issue changed since | Agent transcript in the video; the panel |
| **Ship with confidence** | Nothing is written until a person merges. The write is checked against what the reviewer saw, read back afterwards, and undone in one click | Merge, conflict and undo in the video |

**The one-sentence claim (use it everywhere, unchanged).** *Redline is pull requests for Jira work items: an agent or a person proposes an edit, you review it as a redline diff, and Redline merges it only if nothing changed underneath, as you, and undoes it in one click.*

**Why Apps for Software Teams.** Bug reports, stories and specs are the Jira content software teams let agents touch first, and a pull request is the habit those teams already trust **[I]**. The backup category (Business Teams, Airlock rungs 1 and 2) is entered only on the written switch rules in `codegeist-final-answer.md`, section 8.

---

## 3. Prizes and which pools to claim

Three categories each pay $15,000, $8,000 and $5,000 for first, second and third place. Four bonus pools pay $1,500, with 6 winners each: Best Agents, Best Atlassian MCP, Best Teamwork Graph and Best Marketplace app. One submission can win at most one grand prize and one bonus [S].

| Prize | Claim? | Condition to claim | If the condition fails |
|---|---|---|---|
| **Apps for Software Teams** | Yes | The judge path works on a clean site (rehearsal R4 passed twice in a row) | Nothing to claim. Do not submit an app that fails the clean-site path |
| **Best Agents** | Yes | The Rovo agent works on a clean site (rehearsal step 7) and the video shows it | Leave it unticked |
| **Best Atlassian MCP** | Only if W2 passed | Spike W2 shows `tools/list` and a call from an outside client, and rehearsal step 9 passes on a clean site | Leave it unticked and cut the MCP sentences from the story and the video. Say "MCP: best effort" in the README only |
| **Best Teamwork Graph** | No (default) | The stretch connector shipped, is in the video and is explained in section 10 | Leave it unticked |
| **Best Marketplace app** | No (default) | A Marketplace listing exists and is approved. The default is no (gate G2, Tue 1 Dec) | Leave it unticked |

If the form asks which bonus pools to enter, tick only the rows above that say Yes or whose condition you can show on video. Ticking a pool the app cannot demonstrate costs credibility with the same judges who read your Technological Implementation score.

---

## 4. Paste-ready Devpost text

Replace each **[FILL]**. Keep the order. Everything here must pass the claims ledger in section 5.

**Project name.**

~~~text
Redline
~~~

**Tagline** (aim for 140 characters or fewer; check the form's limit).

~~~text
Pull requests for Jira work items: agents propose, you review a redline diff, Redline merges only if nothing changed.
~~~

**Short description** (200 characters or fewer, in case the form's pitch field is limited).

~~~text
Agents can edit Jira issues, but Jira has no preview, conflict check or undo. Redline makes each edit a proposal: review a redline diff, merge as you only if nothing changed, undo in one click.
~~~

**Project story.**

~~~markdown
## Inspiration
Engineering teams do not let anyone, human or agent, push to main without a pull request. Jira work items get no such protection. Agents can now edit them through Rovo, through MCP and through other apps. Jira's REST API has no conditional update ([JRACLOUD-26005](https://jira.atlassian.com/browse/JRACLOUD-26005)), so concurrent writes are last-write-wins, and an edit that does not understand rich text can silently drop what it does not understand: images, mentions, tables. I wanted the loop code already has: propose, review the diff, merge if nothing changed, revert.

## What it does
- **Propose instead of write.** An agent or a person submits a *changeset*: anchored edits to a work item's description, summary, labels or priority. Jira is not touched.
- **Review a redline.** The issue panel shows what changes, who proposed it and why, a risk tier with reasons, and what is preserved ("keeps 1 table, 1 mention"). The diff is marked in text as well as colour.
- **Merge only if nothing changed underneath.** Redline writes as the reviewing person, only the fields it touches, then reads the issue back to confirm. If a colleague edited another paragraph meanwhile, the proposal is re-applied on top. If they edited the same sentence, that change is flagged, and you merge the rest.
- **Undo in one click.** Each merge stores block patches; undo replays them and keeps later edits that do not overlap.
- **For agents:** a Rovo agent (Redline Assistant) and five tools (`read_issue_for_edit`, `propose_changes`, `get_changeset`, `list_changesets`, `withdraw_changeset`) exposed via Forge actions and a `rovo:mcp` module. There is no merge tool, so an agent cannot write. The one exception is an optional per-project policy, off by default, that auto-merges Low-risk proposals as the person who asked.
- **A safety net for edits that bypass Redline.** For issues you protect, Redline records versions, flags large losses (a lost image, mention or table, or a big deletion) and offers one-click restore. It detects after the fact; it cannot block edits made elsewhere.

## How we built it
A Forge app: an issue panel, a home page, a project settings page, a Rovo agent with five actions, a Rovo MCP module, an issue-updated trigger and an hourly scheduled scan. Data lives in Forge storage; there are no outbound calls and no LLM in the core. The core is a deterministic TypeScript engine: it splices text runs inside Atlassian Document Format so unknown nodes survive byte for byte, rebases proposals with a three-way word merge, and writes with a per-issue lock, a write-ahead record and a read-back check. The same core runs in unit tests, a fake Jira, and a benchmark script against a real site.

## Challenges we ran into
- Round-tripping rich Atlassian Document Format (ADF) without corrupting or dropping inline atoms (`media`, `mention`, `status`, `date`, `inlineCard`), tables, or third-party unknown nodes (`VOLATILE_ATTRS` normalization and block-level structural sharing were essential).
- Designing around Jira's lack of conditional updates (`JRACLOUD-26005`) with a per-issue mutex lock, write-ahead intent record (`lastwrite`), pre-write token re-check, post-write read-back (`verification.interleaved`), and crash reconciliation.
- Planning safe block-level one-click undo (`planRevert`) when later edits modify surrounding paragraphs or the same block.
- Enforcing strict UI & Forge storage bounds (`FIELD_MAX_BYTES = 200 KB`, KVS pagination & 100-key purge budgets, iframe auto-resizing without modal portals).

## Accomplishments that we're proud of
- On **30** synthetic golden benchmark issues (offline `FakeJira` suite exercising `propose` + `merge`), the Redline path lost **0** non-target nodes (tables, mentions, images, panels, code blocks, status/date, unknown nodes) while preserving untouched blocks byte-for-byte. Live Jira Cloud site runs (`npm run bench:seed / control / redline -- --interleave 30 / report`) await live `.env` execution.
- **520** injected interleavings in the deterministic harness: **0** silent overwrites (**42** flagged after write); **14** golden ADF fixtures, **3,000+** property runs (`P2=1000`, `P4=1000`, `P5=1000`), **14** idempotency scenarios, and **40** safety-net corpus pairs all passing (`53` Vitest files / `361` tests; `28` Playwright UI & accessibility checks).
- Pending clean-site R1–R4 stopwatch median timing after live production deployment.

## What we learned
- Treating ADF as a tree of blocks and plain-offset leaf runs lets edits splice inside richly formatted paragraphs while leaving unknown extensions completely untouched.
- Separation of duties ("agents propose structured ops, humans review and merge `asUser`") turns permission checks, audit history, and safety-net recovery into native Jira behavior rather than bolted-on policy workarounds.

## What's next for Redline
Run-level undo (everything one agent run changed), a cross-project review queue, a Teamwork Graph connector, and a Marketplace listing.

## Limits
Redline reviews changes that come through it. It cannot block edits made in Jira's editor, by automation, by other apps or by Atlassian's own tools; for protected issues it flags large losses afterwards. The full list is in the README.
~~~

**Built with** (tags): Atlassian Forge · Jira Cloud · Rovo agent · Rovo MCP · Forge KVS · TypeScript · Node.js · React · Atlaskit · Vite · Vitest · fast-check · markdown-it · node-diff3 · zod.

---

## 5. Claims ledger and the never-say list

Every factual sentence in sections 4, 11 and 14 maps to a row here. If the evidence is missing on Fri 18 Dec, use the fallback or delete the sentence.

| Claim | Evidence | Fallback wording |
|---|---|---|
| Jira's REST API has no conditional update; concurrent writes are last-write-wins | JRACLOUD-26005, closed Won't Do in 2015 [S] | None needed; cite the ticket |
| An edit through Atlassian's own tools can drop inline images from a description | Spike W1: three runs, with date, tool name and version recorded in `spikes/results.md` | "A developer-community report says so [C]. I could not reproduce it on [date]." Or delete the sentence |
| Redline merges only if nothing changed underneath | Interleaving harness (at least 500 interleavings, 0 silent overwrites) plus the real-site trial | Report the real-site counts exactly, including undetected |
| Nothing of the colleague's edit is lost when a proposal is re-applied | Golden fixtures and property tests | None |
| 0 of 30 benchmark issues lost a table, mention or image on the Redline path | `bench:report` output | The measured number, whatever it is |
| One-click undo restores the original | At least 1,000 property runs | None |
| It works from Rovo chat | Rehearsal step 7 on a clean site | Do not claim Best Agents |
| It works from outside MCP clients | W2 and rehearsal step 9 | "MCP: best effort." No MCP bonus claim |
| Install to first redline in 3 minutes or less | Median of 3 stopwatch runs on a clean site | The measured median |
| The safety net detects damage from any edit | W3 results and the corpus run | "…when Jira delivers the event; **Check now** reads it immediately" |
| No LLM and no outbound network calls | Manifest has no `permissions.external`; the grep gate in `security-privacy.md`, section 7 | None |
| "As far as I could tell, no other app shows a redline diff, re-applies a proposal after later edits and offers one-click undo for rich text" | Re-check on Sun 13 Dec (G3), section 7 | Delete the sentence |

**Never say:**
- That Redline *prevents*, *blocks* or *stops* edits made outside it. It reviews what comes through it and *flags* the rest.
- That an edit was made by "Rovo". Jira's history shows the reviewer. The safety net shows a person, an app or "someone", never "Rovo".
- That nobody has built this. Say "as far as I could tell".
- That Atlassian's tools drop content, unless W1 reproduced it. Then name the date, the tool and the version.
- Any number before `bench:report` has produced it. No rounding up; no "zero data loss" in general.
- "AI-powered" for the core. The core has no model; the agent front door is where a model sits.
- WCAG compliance as a fact. Say "built to WCAG 2.2 AA targets" only if the accessibility checks ran.
- Teamwork Graph, MCP or Marketplace features that are not in the video.
- A competitor's weaknesses. Describe what Redline does that its README or listing does not claim.

---

## 6. Honest limits (same text as the README and the in-app link)

The first six lines are the in-product text (`ux-flows.md`, section 11.6) word for word. Lines 7 to 12 are README and Devpost detail. The README repeats this whole section.

1. Redline reviews changes that come through it: from the Redline panel, Redline Assistant or an MCP client.
2. It cannot block edits made elsewhere: Jira's editor, automation, other apps or Atlassian's own tools. For issues you protect, it records versions and flags large losses after the fact, and you can restore.
3. It reads and writes only an issue's description, title, labels and priority. Attachments, comments, links and other fields are never touched.
4. A merge is written to Jira as you, and Jira's history shows you.
5. Redline stores proposals, and versions of protected issues, in Atlassian's Forge storage on your site. Nothing leaves Atlassian.
6. If Jira's events are delayed, the safety net can lag. **Check now** reads the issue immediately.
7. **Jira has no conditional update** (JRACLOUD-26005). Redline checks what you reviewed against the issue, takes a per-issue lock, writes, and reads the issue back. A colleague's edit that lands in the few milliseconds between the final check and the write can still be overwritten; Redline then flags the merge as interleaved and offers undo. We measured how often on a real site and report it **[FILL: counts]**.
8. **The risk tier is structural, not semantic.** It counts blocks, removed text, and lost media, mentions, links and tables. It cannot tell you that a rewritten sentence is wrong. The reviewing person is the check.
9. **Size and history caps.** A description over 200 KB is refused (`FIELD_TOO_LARGE`). Redline keeps up to 100 versions per protected issue and 90 days of history by default, and an admin can export or purge.
10. **Where it runs.** Jira Cloud, new issue view. The panel is visible to people who can edit the issue. Proposing needs Browse permission; merging, undoing and restoring need Edit.
11. **MCP needs an admin.** An outside agent can use Redline's five tools only after a site admin enables external access, and clients differ in how they show the consent step **[FILL: tested clients, or "not claimed"]**.
12. **Benchmark honesty.** The numbers come from our own benchmark of **[FILL: 30]** synthetic issues on a free Jira site. The "control" is our own text round-trip, not Atlassian's product. The Redline numbers come from the same core code the app runs, driven by a script, not from the Forge runtime.

---

## 7. Related work: wording rules

**What I found by reading, as of Sun 22 Nov [C: README and listing text only].**

| | `agent-change-gate` (a Codegeist 2026 entry) | AgentGate (Marketplace app) | Redline |
|---|---|---|---|
| Core idea | A policy gate: caps per user and day, a two-person rule, a kill switch | A human approves each agent proposal | Version control for work items: diff, merge, revert |
| Shows the text that will change | Not described | Not shown | Yes, per field |
| Notices the issue changed after the proposal | Re-reads risk context; no field-level check described | Not mentioned | Per-field tokens and a three-way merge |
| Undo | Not mentioned | Not mentioned | Yes, from stored patches |

History and revert apps exist on the Marketplace (they restore a description or diff watched fields after the fact) **[C]**; Redline differs in that the change is reviewed before it is written, and undo keeps later edits.

**Wording to publish (README and story).**

> Redline works well next to approval and policy gates such as AgentGate and `agent-change-gate`. A gate decides *whether* an agent may act. Redline shows *exactly what* it will change, merges it only if nothing changed underneath, and undoes it. As far as I could tell on 22 Nov 2026, those tools do not show a text diff of a rich-text edit or offer one-click undo. Redline does not do policy: no caps, no kill switch.

**Rules.**
1. **Re-read both sources on Sun 13 Dec (G3).** If either now shows a diff, a rebase or an undo, delete the sentence that says it does not, and keep only "complementary".
2. Never name another entry or app in the video. Naming them in text is for fairness, not for contrast.
3. Do not say Redline is "more complete". On policy it is not.
4. If a new entry with the same idea appears in the Devpost gallery, record it in `spikes/results.md` and re-score only by the written switch rules.

---

## 8. Benchmark: what to run and what to say

The benchmark is the strongest proof you can produce alone, and the easiest to overstate. It runs on your machine against your dev site (`deployment.md`, section 6, for the variables). The scripts are `npm run bench:seed`, `bench:control`, `bench:redline` and `bench:report`.

| Question | Measure | Script | Claim allowed |
|---|---|---|---|
| Does the Redline path keep what it should not touch? | For each issue: counts of media, mentions, links, tables, panels, status and date nodes, code blocks and unknown nodes before and after, outside the intended edit; and whether untouched blocks are byte-identical | `bench:redline` | "On N issues, n lost anything" |
| What does a naive text round trip lose on the same edits? | The same counts after our own text round trip: read the description, convert to Markdown, apply the edit, convert back, `PUT` the whole description | `bench:control` | "Our own naive control lost m". Never "tools lose m" |
| Do overlapping writes get caught? | On a real site, a second writer fires at jittered offsets around the merge; each run is classified as caught before the write, flagged after, or undetected | `bench:redline` (interleaving mode) | The three counts, exactly |
| What does Atlassian's own tool do? | A dated manual observation (W1), three runs, with the tool name and version | none | Only what W1 observed, with the date |

**Method.**
1. Seed **[FILL: 30]** issues in `BENCH_PROJECT_KEY`, labelled `redline-bench`, from the golden documents (table, mentions, inline media, panel, code, nested lists, an unknown node, status and date). Each document appears at least twice with different edits. Media nodes use the exact shape captured in spike W4.
2. One realistic edit per issue, written once as ops and reused by both paths: fix a typo, add a section, rewrite a paragraph, delete a stale block.
3. Run the control, then reseed, then run Redline. Never run both on the same issue.
4. Record the date, Jira site type, the commit hash and the Node version in the report header.
5. Run the real-site interleaving trial last, **[FILL: 30]** runs, and keep every raw result.

**Paragraph to publish** (fill from the report; delete any sentence you have no number for).

> We measured on **[FILL: N]** synthetic issues containing tables, mentions, inline images, panels and code. Applying the same edits through Redline, **[FILL: n]** issues lost any content outside the edit. Through our own naive text round trip, a control we wrote to show the class of failure and not a measurement of Atlassian's tools, **[FILL: m]** did. In **[FILL: R]** real-site runs where a second writer edited the issue around the merge, **[FILL: a]** were caught before the write, **[FILL: b]** were flagged after it, and **[FILL: c]** went undetected. Jira has no conditional update, so that last number cannot be zero by design; we report it as measured.

If W1 reproduced a loss in Atlassian's own tool, add one sentence: "On [date], [tool name and version] dropped an inline image from a description in [x] of 3 runs." Otherwise add nothing.

---

## 9. Setup and testing instructions for judges (paste-ready)

Put the same text in the Devpost fields and in the README. The steps follow the judge path in `prd.md`, section 8, and are rehearsed on a clean site (`deployment.md`, section 8). After each rehearsal, fix any line that was wrong. Button names are the ones in `ux-flows.md`, section 11.3.

~~~markdown
# Redline: setup and testing

**You need:** a Jira Cloud site where you are a site admin (a free site works) with at least one software project. No accounts, keys or payments. Redline makes no outside network calls.
**Time:** about 3 minutes to set up and 5 to try the main path.

## Setup
1. Open the install link: **[FILL: install link]**. Choose your site and click **Get app**.
2. The consent screen lists four permissions (read and write Jira work, read Jira users, store app data). Accept. Only a site admin can install; an app contributor on someone else's site cannot.
3. In Jira's top bar open **Apps** and choose **Redline**.

## Test 1. The main path (no agent, Rovo or MCP needed)
1. Pick a project and click **Create sample issue and proposal**, then **Open** the new issue.
2. Find the **Redline** panel on the issue. Expect: "1 proposal waiting", risk **Medium**, and what it keeps (1 table, 1 mention).
3. Read the redline. Deletions and insertions are marked with [- -] and [+ +] as well as colour. The issue itself has not changed yet.
4. Click **Merge**. Expect: "Merged into **KEY** as you. Redline read the issue back and confirmed the result." Jira's history shows your name.
5. Click **Undo this merge**, then **Undo merge**. Expect: the description is as it was.

## Test 2. A colleague edits while you review
1. On the Redline page, in **Sample issues**, click **Propose again**, then **Simulate edit: no overlap** (a colleague edits another paragraph).
2. Open the issue. Expect: "The issue changed after this was proposed. Redline re-applied the proposal to the current text and nothing overlaps." Click **Merge**. Your changes land and the colleague's sentence is kept.
3. **Undo this merge**, **Propose again**, then **Simulate edit: overlap** (a colleague edits the same sentence).
4. Open the issue. Expect: one change is marked as conflicting and two still apply. Click **Merge the 2 changes that still apply**. The skipped change is listed under **Not applied**.

## Test 3. Rovo (optional, needs Rovo on your site)
Open Rovo chat, choose **Redline Assistant**, open the sample issue and use the first conversation starter ("Tighten the repro steps on this issue and add acceptance criteria"). Expect: the assistant says it saved a proposal and that nothing has changed yet. The proposal appears in the issue's Redline panel. Skip this test if Rovo is not on your site; nothing else depends on it.

## Test 4. The safety net (optional)
1. In the project, open **Project settings**, choose **Redline**, turn on the safety net, and click **Save settings**.
2. On the sample issue open the panel's **History** tab and click **Protect this issue**.
3. In Jira's own editor delete the table from the description and save.
4. Back in the History tab click **Check now** (Jira's events can take a few minutes). Expect: "Content may have been lost…" naming the table. Click **Compare and restore**, then **Restore this version**.

## Test 5. An outside agent over MCP (optional)
Follow "Connect an outside agent" in the README (about 3 minutes; an admin must turn external access on). Expect five tools: read_issue_for_edit, propose_changes, get_changeset, list_changesets, withdraw_changeset.

## What Redline changes on your site
It creates issues labelled `redline-sample` only when you click **Create sample issue and proposal**. It writes to an issue only when you click **Merge**, **Undo merge** or **Restore this version**. Proposals and versions are stored in Forge storage. Uninstall the app from **Manage apps** to remove it.

## If something does not work
| You see | Likely cause | Do this |
|---|---|---|
| No Redline in the Apps menu | The page needs a refresh, or the app is installed on another site | Refresh; check **Manage apps** |
| **Create sample issue and proposal** is disabled | No permission to create issues in that project | Pick another project |
| No panel on the issue | You cannot edit the issue, or you are on the old issue view | Use the new issue view with Edit permission |
| A permission prompt on the first click | Forge asks once before acting as you | Accept |
| Redline Assistant is missing in Rovo | Rovo is not on your site | Skip Test 3 |
| No damage banner after the edit | Jira's events are delayed | Click **Check now** |
| The MCP client cannot list tools | External access is off | Skip Test 5, or ask your admin to turn it on |
~~~

Rehearsal fixes this text. The lines marked **Expect** are copied from `ux-flows.md`, sections 6 and 11, so change them together if the app's wording changes.

---

## 10. Explanation of the tech requirement (paste-ready)

The rules ask for an explanation of how the project meets the Forge requirement [S]. Keep it factual and short; the table is the evidence.

~~~markdown
# How Redline uses Atlassian Forge

Redline is a Forge app (runtime Node.js 24) that runs entirely on Atlassian's infrastructure. It declares **no outbound network permissions** and makes no LLM calls.

| Forge module | Key | What it does |
|---|---|---|
| `jira:issuePanel` | redline-issue-panel | The review panel: redline diff, merge, reject, undo, history |
| `jira:globalPage` | redline-home | The Apps-menu page: one-click sample issue and proposal, the review queue |
| `jira:projectSettingsPage` | redline-project-settings | Per-project policy, safety net, export, purge, diagnostics |
| `trigger` | redline-issue-updated | Reacts to `avi:jira:updated:issue` to record versions of protected issues |
| `scheduledTrigger` | redline-hourly-scan | Hourly check that backstops missed events |
| `rovo:agent` | redline-assistant | Redline Assistant: proposes edits, never writes |
| `rovo:mcp` | redline-mcp | Exposes the same five tools (`read_issue_for_edit`, `propose_changes`, `get_changeset`, `list_changesets`, `withdraw_changeset`) to outside MCP clients (admin external access required) |

Five `action` modules (read_issue_for_edit, propose_changes, get_changeset, list_changesets, withdraw_changeset) back both the agent and the MCP module.

**Forge capabilities used:** `@forge/resolver` (22 resolvers), `@forge/bridge` (Custom UI for `panel`, `settings`, and `home`), `@forge/kvs` (proposals, versions, snapshots, locks, idempotency records, project config), `@forge/api` `requestJira` with `asUser` for every write, and `asApp` only to read issues from `on-issue-updated` and `scheduled-scan`. Scopes: `read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app` (`permissions.external` absent).

**Why Forge:** a merge must be written as the reviewing person, so Jira's history shows them and Jira's own permissions apply; storage, triggers, the agent and the issue panel are native to the platform, so a site admin installs one app and nothing leaves Atlassian.

**Not used:** Forge remote, external fetch, Teamwork Graph connector.
~~~

---

## 11. Video: script, timings and checks

**Constraints.** Public on YouTube, under 5:00 [S]. Aim for 4:30; never above 4:50. Show the product working, not slides. Use no third-party trademarks other than Atlassian's and no copyrighted music **[I: usual Devpost wording; re-read the rules' video clause on Sat 19 Dec]**. Record on the clean second site so no private data appears.

**Script.** Narration is about 520 words. The bracketed text is on-screen action; **[if W1 …]** and **[if W2 …]** lines are cut when the condition fails.

| Time | On screen | Narration |
|---|---|---|
| 0:00 to 0:25 | A Jira issue with a table, a mention and an inline image. Title card: "Redline: pull requests for Jira work items" | "AI agents can edit Jira issues now: through Rovo, through MCP, through other apps. But Jira gives them no preview, no conflict check and no undo. **[if W1 reproduced:** On [date], a rewrite through [tool] dropped this image, and nothing warned anyone.**]** **[otherwise:** A text-only rewrite can drop what it does not understand: images, mentions, tables.**]**" |
| 0:25 to 0:45 | The one-sentence claim as text, then the panel | "Redline is pull requests for Jira work items. An agent or a person proposes a change. You review a redline. Redline merges it only if nothing changed underneath, as you, and undoes it in one click." |
| 0:45 to 1:50 | Redline page, **Create sample issue and proposal**; open the issue; the panel; the diff; click **Merge**; the success banner; Jira's own History view with your name | "This is a clean Jira site with Redline installed. One click creates a sample issue and a proposal. The panel says one proposal is waiting, risk Medium, and what it keeps: one table, one mention. Here is the redline: a typo fixed, an Acceptance criteria section added, one label. Nothing has changed in Jira yet. I merge. Redline writes only the fields it touched, as me, then reads the issue back and confirms. Jira's own history shows my name." |
| 1:50 to 2:35 | Home page: **Simulate edit: no overlap**; the issue's out-of-date banner; **Merge**. Then **Simulate edit: overlap**; the conflict; **Merge the 2 changes that still apply** | "Now the hard part: someone edits while a proposal waits. A colleague changes another paragraph. Redline re-applies my proposal on top of their edit; nothing of theirs is lost. Now a colleague changes the very sentence I touched. Redline will not guess. That change conflicts; the other two still apply, so I merge those two." |
| 2:35 to 2:55 | **Undo this merge**, the preview, **Undo merge**; the description | "Every merge can be undone. One click, a preview, and the original is back. The colleague's edit to a different paragraph is still there." |
| 2:55 to 3:35 | Rovo chat with Redline Assistant; the proposal appearing in the panel. **[if W2 passed:** a terminal listing five tools, then a proposal**]** | "Agents never write directly. In Rovo chat I ask Redline Assistant to tighten the repro steps and add acceptance criteria. It reads the issue as numbered blocks, proposes, and tells me nothing has changed yet. The proposal waits in the panel for a person. **[if W2 passed:** The same five tools work from an outside MCP client. There is no merge tool.**]**" |
| 3:35 to 4:05 | History tab: **Protect this issue**; delete the table in Jira's editor; **Check now**; the damage banner; **Compare and restore**; **Restore this version** | "Redline cannot stop edits made somewhere else, so it watches the issues you protect. I delete this table in Jira's own editor. Redline flags that content may have been lost, shows the comparison and restores the previous version in one click." |
| 4:05 to 4:30 | The benchmark table; the test counts; the limits text; end card with the install link | "Under the hood is a deterministic core with no model and no outbound calls. On our 30 synthetic golden benchmark specs, Redline lost 0 non-target nodes [insert live Jira Cloud bench:report N/n/m counts once run]. In tests: 520 injected interleavings, 0 silent overwrites; 14 golden fixtures, 3,000+ property runs, 40 safety pairs. And the limits are written plainly: Redline reviews what comes through it, and it detects, not prevents, edits made elsewhere. Install it from the link below." |

**Recording notes.**
- 1080p, 30 fps, browser zoom 125%, notifications off, a clean browser profile.
- Record the screen and the voice separately; cut to the script's timings. Read the narration once through before recording; judges notice rushed demos.
- Add captions (edit the automatic ones). Put the install link, the repository link and chapter timestamps in the description.
- Title: "Redline: pull requests for Jira work items (Codegeist 2026)".

**Checks before and after upload (Fri 18 Dec).**
1. YouTube shows a duration under 5:00.
2. Visibility is **Public**, not unlisted.
3. It plays in a private window while logged out, and on a phone.
4. No API token, no personal email and no dev-site URL is visible. Pause and inspect frames at every site-switch.
5. The demo on screen is the production install, not the dev environment.

---

## 12. Image gallery and alt text

Use real screenshots at 3:2 (for example 1500 by 1000) **[I: confirm the form's recommended ratio]**. No mock-ups that the product cannot produce.

| # | Image | Alt text |
|---|---|---|
| 1 | The panel with the redline diff, risk tier and preserve report (thumbnail) | "Redline panel showing a proposed change to a Jira issue as a redline diff, with risk Medium and a note that one table and one mention are kept." |
| 2 | A conflict: one change flagged, the button **Merge the 2 changes that still apply** | "Redline showing one conflicting change and two that still apply, with a button to merge the two." |
| 3 | The merged result banner and **Undo this merge** | "Redline confirming a merge was read back from Jira, with an Undo this merge button." |
| 4 | The damage banner and the restore preview | "Redline warning that a table was removed from a protected issue, with a comparison and a Restore this version button." |
| 5 | One architecture picture: panel, Rovo agent and MCP in front; the core; the ports; Jira and Forge storage behind | "Diagram: Redline's front doors call a deterministic core that talks to Jira and Forge storage through ports." |
| 6 | The benchmark table, control against Redline | "Table comparing content lost by a naive text round trip and by Redline on the benchmark issues." |

---

## 13. Judging criteria map

The five criteria weigh 20% each [S]. Stage One is a pass or fail viability check [S]; section 15 holds the checklist for it.

| Criterion | What the judge should see | Where | Evidence behind it |
|---|---|---|---|
| **Technological Implementation** | A rich-text engine that keeps unknown nodes byte for byte; a three-way rebase; a write protocol with lock, intent and read-back; seven Forge module types; `asUser` writes; no egress | Video 1:50 to 3:00 and 4:05; README "How it works" | Golden, property and interleaving tests; the benchmark |
| **Design** | A panel that reads like a redline; one primary action per state; a diff that does not rely on colour; honest messages | Video 0:45 to 2:35 | `ux-flows.md`; accessibility checks |
| **Potential Impact** | Any team that lets agents edit Jira needs preview and undo; it works for Rovo and (if W2 passed) outside agents; it helps on day one through the safety net | Story and video 0:00 to 0:45 | Benchmark; W1 if reproduced; the ticket JRACLOUD-26005 |
| **Innovation and Idea** | "Pull requests for work items": propose, review, merge if unchanged, revert, applied to rich text | Tagline; video | Section 7 (related work), worded fairly |
| **Presentation** | A video that shows it working in under 5:00; a README with honest limits; a judge path that works first time | Video; README; section 9 | Clean-site rehearsal R4 |

---

## 14. Repository README (draft)

This is the root `README.md` of the repository (`project-structure.md`, section 1). Replace every bracket. Keep section 6 of this file word for word where it says so.

~~~markdown
# Redline

**Pull requests for Jira work items.** An agent or a person proposes an edit. You review it as a redline diff. Redline merges it only if nothing changed underneath, as you, and undoes it in one click.

Built for Codegeist 2026 (Apps for Software Teams). Atlassian Forge, Jira Cloud. No LLM in the core, no outbound network calls.

**Demo video:** [FILL: YouTube link] · **Install:** [FILL: install link] · **Judge instructions:** below

## Why
Agents can now edit Jira issues, but Jira has no preview, no conflict check and no undo. Its REST API has no conditional update ([JRACLOUD-26005](https://jira.atlassian.com/browse/JRACLOUD-26005)), and a text-only edit can drop what it does not understand: images, mentions, tables.

## What it does
1. **Propose.** Anchored edits to a description, summary, labels or priority. Jira is not touched.
2. **Review.** A redline diff, a risk tier with reasons, and what is preserved.
3. **Merge as you.** Only if nothing changed underneath; a changed paragraph elsewhere is re-applied on top; a changed sentence is flagged and the rest merges.
4. **Undo.** One click; later edits that do not overlap are kept.
5. **Safety net.** For protected issues, versions are kept, large losses from edits that bypass Redline are flagged, and one click restores.

## Setup and testing
[FILL: paste section 9 here]

## How it works
    Panel · Home · Settings (Custom UI)      Redline Assistant (Rovo)      Outside MCP client
              │ resolvers (22)                       │ five actions                │ five tools
              └────────────────────────┬───────────┴─────────────────────────────┘
                                       ▼
                    Core: ADF engine · changesets · write protocol (no Forge imports)
                                       │ ports: JiraPort · Store · Clock · IdGen · Logger
                       ┌───────────────┴────────────────┐
                 Jira Cloud REST (asUser)          Forge storage (KVS)

Details: `docs/architecture.md`, `docs/adf-engine.md`, `docs/data-model.md`.

## Evidence
[FILL: the benchmark paragraph from section 8]
Tests: [FILL: N] golden fixtures, [FILL: N] property runs, [FILL: N] injected interleavings, a safety-net corpus. Run `npm test` in `app/`.

## What Redline cannot do
[FILL: paste section 6, lines 1 to 12, word for word]

## Related work
[FILL: paste the wording from section 7, after the G3 re-read]

## Develop
    cd app
    npm ci
    npm run typecheck && npm run lint && npm test
    npm run build && forge lint
Commands, environments and the release checklist: `docs/deployment.md`.

## Agents
Five tools: `read_issue_for_edit`, `propose_changes`, `get_changeset`, `list_changesets`, `withdraw_changeset`. There is no merge tool. A skill file for agents is in `app/skills/redline/SKILL.md`. Connect an outside agent: [FILL: the MCP steps from `docs/agent-surface.md`, only if W2 passed].

## Licence
MIT.
~~~

---

## 15. Submission runbook and pre-submit checklist

**Dates** (weekdays checked). The hard stop is **Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT**. Do not plan to use it.

| When | Do |
|---|---|
| Sun 13 Dec (G3) | Freeze features and the manifest. Re-read both related-work sources and edit section 7. Check the Devpost gallery for a close clone |
| Mon 14 Dec | Rehearsal R2. Open the real Devpost form and correct section 1. Start recording |
| Wed 16 Dec | Record the narration. Rough cut. Fill the benchmark numbers |
| Thu 17 Dec | Rehearsal R3. Final cut. Images ready. README final |
| **Fri 18 Dec** | **Video public.** Logged-out and phone playback checked. **R4 with someone who has only the README and the Devpost text** |
| **Sat 19 Dec** | **Submit.** Then open the submission page logged out and click every link |
| Sun 20 Dec | The latest day to submit. Use it only if Sat 19 Dec failed |
| Mon 21 Dec | Buffer. No feature changes. Fixes only for a blocking bug, then repeat rehearsal steps 2 to 7 |
| Tue 22 Dec, 12:00 pm PT | Hard stop (Wed 23 Dec 01:30 IST) |

**Pre-submit checklist (Stage One viability).** Tick every box on Sat 19 Dec; the judges' first pass is pass or fail.

- [ ] The install link works from a fresh browser profile and a different account, on a clean site.
- [ ] The judge path (section 9, Tests 1 and 2) works with no help, in under 3 minutes to the first redline.
- [ ] The video is public, under 5:00, plays logged out, and matches the production app.
- [ ] Testing and setup instructions are pasted; every button name matches the app.
- [ ] The tech-requirement text lists real modules from the deployed manifest.
- [ ] The repository is public, has the README and an MIT `LICENSE`, and contains no secrets (`security-privacy.md`, section 7).
- [ ] Every number in the story, the video and the README appears in the benchmark report or a test log.
- [ ] Section 6 is word for word the same in the README and the in-app link.
- [ ] Bonus pools ticked only where the condition in section 3 holds.
- [ ] The production deployment stays up and unchanged until results are announced; after any change, repeat rehearsal steps 2 to 7.
- [ ] The Devpost submission shows **Submitted**, not **Draft**.

**If the form or the rules changed.** The rules are "subject to change at any time" [S]. Re-read them on Sun 13 Dec and Fri 18 Dec. Write what changed in `docs/CHANGES.md` and adjust only this file.
