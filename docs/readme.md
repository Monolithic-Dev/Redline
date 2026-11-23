# Redline · Build Specification Package: start here

**File:** `readme.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Mon 23 Nov 2026 · **For:** Rk and the coding agent that builds from this package

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** Sections 1 and 2 are the decision and the product in one page each. Section 3 is the map of the 16 files and three reading orders. Sections 4 and 5 are the frozen contract and the calendar. Section 6 lists what this package changes in the earlier files, so you do not follow an old instruction by mistake. Sections 7 to 9 are the assumptions I made, the one question I need answered and what I could not verify. Section 10 is a prompt you can paste to start the coding agent.

---

## 1. The decision

| Item | Decision |
|---|---|
| Hackathon | Codegeist 2026, an Atlassian Forge hackathon on Devpost. Theme "Build with context. Ship with confidence." |
| Category | **Apps for Software Teams** |
| Problem statement | **Redline: pull requests for Jira work items** ("Suggesting mode for Jira") |
| Backup | Airlock rungs 1 and 2 in Business Teams. Switch **only** on the written triggers in `codegeist-final-answer.md`, section 8 |
| Deadline | **Tue 22 Dec 2026, 12:00 pm PT = Wed 23 Dec, 01:30 IST** [S, re-read Sun 22 Nov; the rules say they may change, so re-read them every Sunday]. The plan submits on **Sat 19 Dec** |
| Honest odds | About 1 in 8 for a grand prize and about 1 in 4 for any prize **if the work is finished and polished**; far lower if it is not **[I]**. The ranking that picked Redline was close (7.38, then Redline-lite 7.10, then Airlock 6.98), so the lead is thin and the execution is what decides it |
| What you are building | A Forge app, about 91 owner hours in the full version and 72 in the reduced "Lite" version, plus about 13 hours of spikes (`roadmap.md`, section 3) |

Why this wins if it is finished: the five judging criteria carry 20% each (Technological Implementation, Design, Potential Impact, Innovation, Presentation) [S], and Redline puts something concrete under every one: a real document engine, a diff people can read, a problem that gets bigger as agents edit Jira, an idea that has no finished equivalent that I could find, and a three-minute demo that works for a judge on a clean site. `submission.md`, section 13, maps each criterion to the evidence.

---

## 2. What Redline is and how it works

**The problem.** AI agents and automations can now edit Jira issues. Jira gives them no preview, no conflict check and no undo. A text-only write can drop what it does not understand (images, mentions, tables), and a person's edit made a second earlier can be overwritten silently.

**The product.** Redline is *pull requests for Jira work items*.

1. **Propose.** An agent (the Rovo agent, or any outside MCP client) or a person sends a **changeset**: a short list of operations on the description, summary, labels or priority, each anchored to text in the issue ("replace this sentence", "insert a block after this paragraph"). Redline reads the live issue, resolves the anchors, applies the operations **in memory** and stores the result as a proposal. Nothing is written to the issue.
2. **Review.** The reviewer opens the issue panel and sees a **redline diff** (insertions and deletions inline), a risk tier with reasons, and a list of what was preserved untouched.
3. **Merge.** On **Merge**, Redline takes a per-issue lock, re-reads the issue and checks that nothing changed underneath. If it did, the proposal is marked stale; Redline rebases it when the operations still apply and otherwise shows a conflict, with **Merge the n changes that still apply** as a partial option. If the check passes, Redline writes through Jira's REST API **as the reviewing person**, reads the issue back, confirms the result and records it.
4. **Undo.** **Undo this merge** is a three-way revert: it undoes only what is still there and says what it could not undo.
5. **Safety net.** On issues a person protects, Redline keeps versions and watches update events and an hourly scan. When an edit that **bypassed** Redline loses images, mentions, tables or a large share of the text, it flags the damage and offers **Compare and restore**.

The core has **no LLM and no outbound network access**. It is deterministic, which is why it can be tested hard and why the claims in the demo are checkable.

```
 Outside agents (MCP)      Rovo agent (chat)        People (issue panel, home page, settings)
        |                        |                              |
   rovo:mcp, 5 tools     rovo:agent, same 5 actions     Custom UI + resolvers
        +------------------------+------------------------------+
                                 v
              Redline core (src/core, pure TypeScript, no Forge imports)
              service: propose, merge, reject, withdraw, revert, restore
              adf: blocks, resolve, apply, markdown, diff, preserve, risk, patches
              safety: versions, damage, scan
                       |  JiraPort                   |  Store
                       v                             v
            Jira REST as the user (writes)     Forge KVS: 12 key families
            Jira REST as the app (reads only)  (changesets, queue, versions, locks, ...)
```

The one rule behind the design: **Redline reviews what comes through Redline.** Forge cannot intercept the native editor or Atlassian's own tools [S]; the safety net is the answer for those, and the honest-limits text (`submission.md`, section 6) says so in the demo, the README and the app.

---

## 3. The package

| File | What it answers | Read it | Words |
|---|---|---|---|
| `readme.md` | Start here: the decision, the plan, the file map, the assumptions | First | about 3,700 |
| `prd.md` | What Redline is, for whom, the scope, Lite versus Full, requirements, the judge path | Before any code | about 4,600 |
| `architecture.md` | Layers, ports, sequences, the write protocol, platform facts with sources | Before any code | about 4,400 |
| `project-structure.md` | Repository tree, manifest, package files, CI, one entry per source file | T-A01, and whenever you add a file | about 3,400 |
| `adf-engine.md` | The document engine: canonical form, anchors, apply, diff, risk, three-way merge | Slice A (T-A03 to T-A08) | about 4,700 |
| `data-model.md` | **The frozen contract**: statuses, error codes, risk reasons, operations, limits, storage keys, types | Always; it wins any conflict | about 6,000 |
| `api-spec.md` | Resolvers, handlers, write protocol, locking, idempotency, events | Slices B and C | about 6,100 |
| `agent-surface.md` | The five tools, the Rovo agent, MCP, the skill file | Slice C and E2 | about 4,000 |
| `ux-flows.md` | Screens S1 to S8, states, the copy deck, accessibility | Slices C and E3 | about 5,600 |
| `security-privacy.md` | Threat model, permissions, data handling, supply chain | Before the scope freeze and before release | about 2,800 |
| `deployment.md` | Dev site, tunnel, environments, release checklist, clean-site rehearsal | Slice B and F | about 2,500 |
| `submission.md` | Devpost fields, claims ledger, honest limits, video script, judge instructions | Skim now; use in F | about 7,400 |
| `edge-cases.md` | 135 edge cases in groups A to K, with priorities and a coverage gate | With every task | about 5,800 |
| `spikes.md` | Six experiments (W1 to W6) and the V-list that settle the open platform questions | First week | about 4,300 |
| `roadmap.md` | Calendar, the capacity rule and Lite, the numbered tasks, cut order, risks | Before you start; every Sunday | about 4,400 |
| `testing.md` | Test layers, golden fixtures, properties, the benchmark, manual rehearsals | From slice A | about 3,800 |

**The nine phase runbooks** (folder `phases/`, one standalone file per phase, written from the files above). Each has a header, a task checklist with exact files, functions and named tests, the engineering concerns, a checkable definition of done, risks, a time budget with a cut-first list, a handoff with a git tag, and the assumptions and spec issues it found. Phase 1 holds the nine-row plan at a glance.

| Phase | File | Dates (IST) | Task hours Full / Lite | Ends with |
|---|---|---|---|---|
| 1 | `phases/phase-1-env-spikes-scaffold.md` | Mon 23 – Tue 24 Nov | 3 / 3 | `phase-1-done`, G1 |
| 2 | `phases/phase-2-document-engine.md` | Tue 24 – Fri 27 Nov | 12 / 12 | `phase-2-done` |
| 3 | `phases/phase-3-service-and-forge-adapters.md` | Sat 28 Nov – Tue 1 Dec | 15.5 / 14.5 | `phase-3-done`, G2 |
| 4 | `phases/phase-4-panel-tools-and-clean-site.md` | Wed 2 – Sun 6 Dec | 16.5 / 15 | `checkpoint`, `m1`, `phase-4-done` |
| 5 | `phases/phase-5-safety-net.md` | Mon 7 – Wed 9 Dec | 7 / 0 | `phase-5-done` |
| 6 | `phases/phase-6-assistant-policy-settings.md` | Wed 9 – Fri 11 Dec | 8 / 4 | `phase-6-done` |
| 7 | `phases/phase-7-benchmark-corpora-freeze.md` | Fri 11 – Sun 13 Dec | 9 / 5 | `phase-7-done`, `g3-freeze`, G3 |
| 8 | `phases/phase-8-hardening-and-release.md` | Mon 14 – Thu 17 Dec | 7 / 6 | `phase-8-done` (v1.0.0) |
| 9 | `phases/phase-9-video-devpost-submit.md` | Thu 17 – Sat 19 Dec | 13 / 12 | `submitted` |

Task hours total 91 (Full) and 71.5 (Lite); spike hours are listed separately in phases 1 to 3.

Plus `redline-build-spec.zip` (all of the above in one file).

**Three reading orders.**

- **Rk, 30 minutes:** `prd.md` sections 1 to 5, then `submission.md` sections 2 to 4 (what you will claim), then `roadmap.md` section 3 (the capacity rule), then `spikes.md` section 2 onwards.
- **Coding agent, every task:** the phase file you are executing, then the task row in `roadmap.md` section 4, the files it names, `data-model.md` (always) and the edge-case group it lists.
- **Judge-facing text, when it is time:** `submission.md` in order, then the clean-site rehearsal in `deployment.md`, section 8.

**Rules that apply to every file.**

- Each file stands alone and repeats the context block above, so you can hand one file to an agent.
- `data-model.md` wins any conflict. Never rename a status, error code, risk reason, tool, resolver or storage key.
- If a file is wrong or silent, the agent writes a line in `docs/CHANGES.md` and takes the most conservative reading. It does not guess a new name.
- The tag **[S]** means I confirmed it on a documentation page; **[I]** is my inference; **[C]** is a claim I could not verify; **⚠ V#** is a platform question that a spike settles.

---

## 4. The frozen contract in one screen

`data-model.md` and its machine-readable twin in the code (`src/core/types.ts`, `errors.ts`, `limits.ts`, `keys.ts`) are the source of truth. Version 1.0.0, records carry `schema: 1`.

| Part | Count and members |
|---|---|
| Statuses (7) | `proposed` · `merged` · `rejected` · `withdrawn` · `superseded` · `reverted` · `failed` |
| Error codes (20) | `ANCHOR_NOT_FOUND`, `ANCHOR_AMBIGUOUS`, `SPANS_INLINE_NODE`, `UNSUPPORTED_MARKDOWN`, `UNSUPPORTED_FIELD`, `FIELD_TOO_LARGE`, `BLOCK_CHANGED`, `STALE_VIEW`, `CONFLICT`, `PRESERVE_VIOLATION`, `NOT_PROPOSED`, `PERMISSION_DENIED`, `ISSUE_NOT_FOUND`, `REQUEST_ID_REUSED`, `INVALID_INPUT`, `JIRA_WRITE_FAILED`, `INTERLEAVED`, `ALREADY_APPLIED`, `SELF_MERGE_BLOCKED`, `RATE_LIMITED` |
| Tools (5) | `read_issue_for_edit`, `propose_changes`, `get_changeset`, `list_changesets`, `withdraw_changeset`. There is **no merge tool**: an agent cannot merge, a person does |
| Resolvers | 22, listed in `api-spec.md` |
| Storage key families | 12, listed in `data-model.md` |
| Risk reasons (11) | `LOST_MEDIA`, `LOST_MENTIONS`, `LOST_LINKS`, `LOST_TABLES`, `LOST_UNKNOWN`, `REMOVED_30PCT`, `DELETE_BLOCK`, `SUMMARY_CHANGED`, `MANY_BLOCKS`, `INSERTED_BLOCK`, `REMOVED_10PCT` |
| Scopes | `read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`; no `permissions.external` |

**Change policy.** Before G1 (Mon 23 Nov) the contract can change if a spike proves it wrong; the change goes into `data-model.md` first and then the files that name it. After G1 it changes only with a line in `docs/CHANGES.md`, a version bump and a pass of the consistency check. The scope block of the manifest is frozen at G1, because a later scope change forces admin re-consent and a major version [S].

---

## 5. The plan

| Slice | Dates (IST, weekdays checked) | Definition of done |
|---|---|---|
| **Spikes** | Mon 23 Nov (blockers) to Sun 29 Nov (last), dates in `spikes.md`, section 11 | W1 to W6 and the V-checks recorded in `spikes.md`, about 13 net owner hours. **G1: Mon 23 Nov**, decided with the results in hand. Slice A starts the same day |
| **A. Core** | Mon 23 – Fri 27 Nov | The ADF engine passes 10 golden fixtures captured from your site. Unknown nodes survive. No Forge code |
| **B. Engine** | Sat 28 Nov – Tue 1 Dec | Propose, merge, reject, revert, stale and rebase pass on `MemoryStore` and `FakeJira`. Forge adapters work on one issue through `forge tunnel`. Idempotency and interleaving tests pass. **G2: Tue 1 Dec** |
| **C. Panel and first tools** | Wed 2 – Sat 5 Dec | Panel (diff, merge, reject, revert, history), the sample flow, `read_issue_for_edit`, `propose_changes`, `get_changeset`. **Checkpoint: Sat 5 Dec** |
| **M1** | Sun 6 Dec | Installed from the link on a clean second site by a non-contributor site admin. The loop runs from the panel and from the Rovo agent. If W2 passed, also from an outside MCP client |
| **E. Depth** | Mon 7 – Sun 13 Dec | E1 safety net, E2 assistant polish and `SKILL.md`, E3 policy, settings and empty states, E4 benchmark and corpus. Stretch only if M1 was on time. **G3: Sun 13 Dec** |
| **F. Hardening** | Mon 14 – Sat 19 Dec | Clean-site rehearsals, setup and test instructions, video public by Fri 18 Dec, Devpost draft complete |
| **Submit** | Sat 19 – Sun 20 Dec, buffer Mon 21 Dec | Submit target Sat 19 Dec, latest Sun 20 Dec. **Hard stop: Wed 23 Dec 01:30 IST** (Tue 22 Dec 12:00 pm PT) |

| Gate | Date | What happens |
|---|---|---|
| **G1** | Mon 23 Nov | Confirm Redline using the switch rules (`codegeist-final-answer.md`, section 8) and the W1 to W6 results. Also: a 30-minute look at the Devpost gallery and the `agent-change-gate` commits |
| **G2** | Tue 1 Dec | The engine works end to end on a real issue. Marketplace go or no-go (default no). Repeat the gallery and repository check |
| **Checkpoint** | Sat 5 Dec | Merge and revert work from the panel. If not, stop and ship **Redline-lite** |
| **M1** | Sun 6 Dec | Clean-site loop from the panel and the Rovo agent |
| **G3** | Sun 13 Dec | Feature and manifest freeze. Repeat the gallery and repository check |
| **Video** | Fri 18 Dec | Public on YouTube and tested logged out |
| **Submit** | Sat 19 Dec (latest Sun 20 Dec) | Final Devpost submission. Mon 21 Dec is the buffer |
| **Hard stop** | Wed 23 Dec 01:30 IST | Tue 22 Dec 12:00 pm PT. No changes after the period ends |

**Your first day (Mon 23 Nov).**

1. Read the 30-minute path above, then answer the question in section 8.
2. Do the set-up in `spikes.md`, section 2 (about 45 minutes).
3. Run W4, V1 and V2. They block slice A.
4. Give the coding agent task T-A01 with the prompt in section 10.
5. If your answer to section 8 puts you under about 26 hours a week, select Lite today (`roadmap.md`, section 3). Doing it later costs more.

---

## 6. Where this package overrides the earlier files

The earlier files (`codegeist-final-answer.md`, `codegeist-redline-v2-end-to-end.md`, `codegeist-redline-solution-spec.md`) are still right about the decision and the evidence. For anything to build, **this package wins**. These are the places where an earlier file says something different:

| Topic | Earlier files | This package |
|---|---|---|
| UI technology | UI Kit as the default for the panel, with Custom UI only if the diff fails the W6 test (`codegeist-redline-v2-end-to-end.md`) | **Custom UI** is the default, because the redline diff is the hero of the video (`architecture.md`, section 13) |
| Scopes | Three; `read:jira-user` "only if display names need it" | **Four**; `read:jira-user` is in, so the panel can show names (`security-privacy.md`) |
| Lite | **Direct-write mode** (`codegeist-final-answer.md`, section 8; `codegeist-redline-solution-spec.md`) | **A reduced build** of the same code with feature flags off. No direct-write mode exists |
| A trusted agent's direct write | "A changeset proposed and merged in one step" | There is no merge tool. The one exception is `auto_merge_low`: a **Low**-risk proposal merges as the caller, only if the caller can Edit and `allowSelfMerge` is on |
| Tool names | The Airlock backup uses `undo_change` and `get_issue_fenced` (`codegeist-software-teams-ps-ranking.md`) | Redline has exactly the five tools in section 4. Undo is a person's action in the panel, not a tool |
| Base hashes and anchors | "Base hashes per field" and "anchored operations", without exact definitions | Defined exactly: a token is the first 32 hex characters of `sha256` over the canonical JSON of a field, and a proposal is stale only when a field it touches differs. Anchors are `find`, `afterText`, `blockText` or `blockRef` (`b{index}-{fp8}`) (`adf-engine.md`, sections 3 and 5) |

**Specified here, silent in the earlier files:** partial merge (**Merge the n changes that still apply**, with a **Not applied** list); the per-issue **Protect this issue** button for the safety net; flat Rovo action inputs, where `changesJson` is a JSON string; the install path (a site admin installs, then people consent as themselves); `MAX_VERSIONS_PER_ISSUE`; an `against` parameter on `getVersionDiff`; `scanNow` modes (`project`, `issue`, `backfill`); the rule that a claimed request record older than 90 seconds is taken over; a lock on every status change; the exact sample-button labels (`ux-flows.md`, section 11); the P0, P1 and P2 priority of each edge case and when each must pass; and the answer to V10 (Atlassian's own tool is `editJiraIssue`, at `https://mcp.atlassian.com/v2/mcp`, with its description format still unknown).

**Two facts to keep straight.** Jira's history shows the **reviewing person** for a merge, never "Rovo" or an agent name; Redline's own record keeps who proposed it and `via` (`panel`, `rovo`, `mcp`, `safety-net`). If any text you have read says otherwise, it is wrong. And each of the four $1,500 bonus pools has 6 winners, while one submission wins at most one grand prize and one bonus [S].

---

## 7. Assumptions I made instead of asking

You can change any of these; the files say where each one matters.

1. **You are solo.** With a partner, split the core (you) and the panel and design (them).
2. **Your hours per week are unknown.** The capacity rule in `roadmap.md`, section 3, decides Lite or Full from your answer. My hour estimates are guesses **[I]** and slice A replaces them with measured numbers.
3. **Jira Cloud only.** No Data Center, no Confluence surface, no Compass.
4. **Custom UI**, not UI Kit, with the diff rendered by a small in-house component.
5. **No Marketplace listing** by default; the go or no-go is at G2 (Tue 1 Dec), and the default is no.
6. **MIT licence** and a public GitHub repository.
7. **A coding agent writes the first drafts** of the code; you review, run and fix.
8. **A free developer site** and a second free site for the clean-install rehearsal.
9. **English only.**
10. **No LLM in the core and no egress.** The only intelligence is the calling agent.
11. **The Devpost form** has the fields I list in `submission.md`, section 1; five of them are confirmed [S] and the rest are the usual ones **[I]**. Check the real form on Mon 14 Dec.

---

## 8. The one open question

**Are you solo, and how many hours per week can you give Redline between now and Sat 19 Dec?** Everything else I decided. The answer picks Lite or Full, and the capacity table is blunt: under about 13 hours a week even Lite will not fit.

---

## 9. What I could not verify

- **The V-list** in `spikes.md` (eleven platform facts such as the Forge runtime name, the `asUser` consent flow and Rovo's MCP behaviour). Each has a best-known shape, a way to check it and a latest date.
- **Whether native tools damage rich text (W1).** The evidence is a community report and a Won't Fix ticket **[C]**. Say only what you saw yourself.
- **The Devpost gallery.** It was not public when I last looked on Sun 22 Nov. Look again at G1, G2 and G3.
- **The `agent-change-gate` repository's commits.** I could not read them from my environment; that check is yours (`spikes.md`, section 10).
- **The final Devpost form fields** (section 7, item 11).
- **Anything about scoring.** I have the criteria and weights [S], not how judges apply them.

---

## 10. Kickoff prompt for the coding agent

Paste this once, with the repository open, the 16 files in `docs/` and the nine phase files in `docs/phases/`.

```text
You are building Redline, an Atlassian Forge app for Jira Cloud, for the Codegeist 2026 hackathon.
The specification is the 16 markdown files in docs/. The nine phase runbooks are in docs/phases/.
Read docs/readme.md, then docs/prd.md, then docs/data-model.md, then the phase file you are told to execute.

Rules:
1. data-model.md is the contract. Never rename a status, error code, risk reason, tool, resolver or
   storage key. If a file is wrong or silent, add a line to docs/CHANGES.md and use the most
   conservative reading. Do not invent a new name.
2. Work through the phase file you are given one task at a time (the tasks are the rows of roadmap.md
   section 4, starting with T-A01). One task per pull request.
   Read the files the task names. Write the tests first and name each test with its edge-case ID.
3. src/core is pure TypeScript with no Forge imports (architecture.md, section 6).
4. Stop when the task's "Done when" line is true and typecheck, lint and test pass. Do not start the next task.
5. Do not invent Forge or Jira behaviour. Anything marked V# is unverified: follow its best-known shape
   and record what you assumed in docs/CHANGES.md.
6. Do not claim a feature that is not built. The claims live in submission.md section 5.
7. Tell me the hours the task took when you finish.
```

---

## 11. How consistency was checked

Two small scripts produced and checked the package. The first builds every file from one source of facts (the statuses, error codes, risk reasons, tools, resolvers, storage keys, limits and dates) and refuses to finish if a placeholder is left. The second reads all 16 files and checks that every error code, tool, resolver, key family, field, operation and status named anywhere matches the contract; that every file, section and edge-case reference points at something that exists; that every date has the right weekday; and that no file uses a name the contract does not define. The last run reported no findings. A script cannot tell whether the design is right: that is what the spikes, the tests and your review are for.

**Package version:** 1.0.0, contract 1.0.0, prepared Mon 23 Nov 2026 after the research on Sat 21 and Sun 22 Nov.
