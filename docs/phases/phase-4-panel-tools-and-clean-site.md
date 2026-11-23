# Phase 4 · Panel, first tools and clean-site M1

**File:** `phases/phase-4-panel-tools-and-clean-site.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Mon 23 Nov 2026 · **For:** Rk and the coding agent that executes this phase

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** This is a standalone runbook: you need the spec files (cited by name and section) but not the other phase files. **(agent)** marks work the coding agent does; **(Rk)** marks work only the person can do (browser, accounts, site admin, recording, judgement). Work the checklists top to bottom, one task per pull request (`project-structure.md`, section 7). If a spec is wrong or silent, write one line in `docs/CHANGES.md` and take the most conservative reading; never rename anything in `data-model.md`.

---

## 0. Header

| Item | Value |
|---|---|
| Phase | 4 of 9: Panel, first tools and clean-site M1 (slice C and milestone M1) |
| Goal (done means) | A judge on a clean site can install the production link, create the sample issue and proposal, see the redline, merge, undo, and simulate a colleague's edit, in 3 minutes or less to the first redline; Rovo chat can read an issue and propose through three tools; the Checkpoint (Sat 5 Dec) and M1 (Sun 6 Dec) pass |
| Dates and budget | Wed 2 – Sun 6 Dec. Task hours 16.5 Full / 15 Lite; no spike hours. Share of the time box: 18 % of task hours |
| Preconditions | Phase 3 is done (tag `phase-3-done`) and G2 (Tue 1 Dec) is recorded. The nine core resolvers work on the real site. The answers to W5 (consent wording, install by link on a second site) and W6 (Custom UI constraints, Atlaskit components) are in `spikes/results.md` |
| Specs implemented | `ux-flows.md` sections 1 to 6, 8, 9, 11 to 14; `agent-surface.md` sections 2 and 5 (first three tools); `api-spec.md` sections 3, 4, 8; `project-structure.md` sections 2, 5; `deployment.md` sections 3, 4, 7, 8; `edge-cases.md` groups I and J and E-E05, E-E10, E-E11; `testing.md` sections 11.1 and 12 |
| Roadmap tasks | T-C01 to T-C06, T-M01. Checkpoint Sat 5 Dec and R1 (the first clean-site rehearsal) are steps inside T-C05, T-C06 and T-M01 |
| Full or Lite | Same screens. In Lite the partial-merge button and the History tab are hidden by `features` returned from `getIssueState` (15 hours instead of 16.5) |

## Where this phase sits

- Previous: phase 3, service core and Forge adapters (Sat 28 Nov – Tue 1 Dec), ends with tag `phase-3-done` and gate G2.
- This phase: Wed 2 – Sun 6 Dec, ends with tags `checkpoint` (Sat 5 Dec), `m1` and `phase-4-done` (Sun 6 Dec).
- Next: phase 5, safety net (Mon 7 – Wed 9 Dec; skipped in Lite), starts with `T-E01`. In Lite go straight to phase 6.

### Preconditions, checked

| Must be true | Check |
|---|---|
| Phase 3 is tagged | `git tag --list phase-3-done` prints the tag |
| The core resolvers work | `cd app && npm test -- authz` passes; `grep -c "registeredNames" app/src/resolvers/index.ts` is above 0 |
| A development install exists | `forge install --list` (or the Developer Console) shows Redline on your dev site |
| W5 and W6 answered | `spikes/results.md` has both blocks, with the `asUser` consent wording (V5) and the Custom UI findings (V7, V11) |

---

## 1. Tasks

### T-C01 · Panel scaffold · **(agent)** · 1.5 h

*Source: `roadmap.md`, task T-C01. Roadmap proof: build. Roadmap done-when: `npm run build:panel` works; `npm run dev:panel` renders with `VITE_MOCK=1`; V11 is settled*

Rules: `project-structure.md`, section 5 (Vite), `ux-flows.md`, sections 1, 3 (load sequence), 11 (copy deck), 12 (accessibility), 13 (visual spec), and the W5 and W6 results. This replaces the minimal seed from `T-B06`.

**Files.**

- [ ] `app/static/panel/index.html`
- [ ] `app/static/panel/vite.config.ts`
- [ ] `app/static/panel/src/main.tsx`
- [ ] `app/static/panel/src/api.ts`
- [ ] `app/static/panel/src/strings.ts`
- [ ] `app/static/panel/src/a11y.ts`
- [ ] `app/static/panel/src/styles.css`
- [ ] `app/static/panel/src/mock/bridge.ts`
- [ ] `app/static/panel/src/mock/fixtures.ts`
- [ ] `app/playwright.config.ts`
- [ ] `app/test/ui/states.spec.ts`

**Steps.**

1. [ ] `vite.config.ts` exactly as `project-structure.md`, section 5: `root: 'static/panel'`, `base: './'`, `outDir: 'build'`, and with `VITE_MOCK=1` an alias of `@forge/bridge` to `src/mock/bridge.ts`. The settings page gets its own identical config in phase 6.
2. [ ] `main.tsx`: call `view.theme.enable()` first, then `view.getContext()` (issue key from `extension`; record the actual shape for V7), then render `IssuePanel` or `Home` by `moduleKey` (`redline-issue-panel`, `redline-home`). Do not set `viewportSize` so the iframe grows with its content.
3. [ ] `api.ts`: one typed wrapper per resolver name over `invoke` (names from `data-model.md`, section 1.6) returning `ApiResult`; a rejected `invoke` becomes the single generic 'something went wrong' banner, never a code.
4. [ ] `strings.ts`: the copy deck in `ux-flows.md`, section 11 as a typed `Record<ErrorCode, string>` (all 20 codes, so a missing code is a compile error), the 11 risk-reason sentences, button labels, empty states, timeline lines and the 'what Redline can and cannot do' text. The canonical button labels are in section 11.3; do not reword them.
5. [ ] `a11y.ts`: `announce(message, politeness)` writing to a live region, and `focusAfter(ref)` helpers used by every dialog. `styles.css`: CSS variables and the visual spec in section 13; dark and light follow `view.theme`.
6. [ ] `mock/bridge.ts` and `mock/fixtures.ts`: an in-memory `invoke` and `view` implementing every resolver the panel calls, with fixtures for: no proposals, one waiting proposal, one with a conflict, one merged, one failed, and a slow response; a `?scenario=` query switch for tests.
7. [ ] `playwright.config.ts` serves the mock build (`VITE_MOCK=1 npm run build:panel`, then `vite preview`) and loads `@axe-core/playwright`. `test/ui/states.spec.ts` starts with one test (expanded in `T-C03`).
8. [ ] V11: try one Atlaskit `Button`, `Lozenge` and `Tabs`; if they bundle and render in the Custom UI iframe use them, otherwise write small in-house components with the same props and record the answer in `spikes/results.md`.
9. [ ] Enable the CI steps left commented in phase 1: `npm run build`, `npx playwright install --with-deps chromium` and `npm run test:ui` (comments marked `# enable at T-C01`).

**Named tests (not tied to an edge case).**

- [ ] `ui states: the panel shows a loading skeleton with aria-busy and then the empty state in mock mode`
- [ ] `strings: every one of the 20 error codes has a message` (type-level, plus a runtime check that none is empty)

**Done when.** `npm run build:panel` and `npm run dev:panel` (with `VITE_MOCK=1`) render the panel; `npm run test:ui` passes; CI builds the panel; V11 is answered.

### T-C02 · Diff and cards · **(agent)** · 2.5 h

*Source: `roadmap.md`, task T-C02. Roadmap proof: `ui`; E-I02, E-I07. Roadmap done-when: Markers `[- -]` and `[+ +]` as well as colour; risk reasons shown as the sentences in the copy deck*

Rules: `ux-flows.md`, sections 3 (`ProposalCard`), 4 (preserve pill), 4.1 (`DiffView`), 12 and 13. The diff is the hero of the video: it must read like a redline.

**Files.**

- [ ] `app/static/panel/src/components/DiffView.tsx`
- [ ] `app/static/panel/src/components/PreservePill.tsx`
- [ ] `app/static/panel/src/components/RiskLozenge.tsx`
- [ ] `app/static/panel/src/components/ProposalCard.tsx`
- [ ] `app/test/ui/theme.spec.ts`
- [ ] `app/test/ui/xss.spec.ts`

**Steps.**

1. [ ] `DiffView` renders `view.diff` (block-level lines, word-level marks inside changed blocks). Deleted text is `<del>` with strikethrough, inserted text is `<ins>` with underline; each is also marked with printed `[-` `-]` and `[+` `+]` markers that are `aria-hidden`, plus a visually hidden 'deleted:' or 'inserted:' prefix. The diff is a `section` with an accessible name ('Changes to the description'). Colour is never the only signal (works in grayscale and dark).
2. [ ] Render every piece of proposal text (rationale, agent name, diff text, display names) as a text node. No `dangerouslySetInnerHTML`, no Markdown or HTML rendering anywhere in `static/`. Add an ESLint `no-restricted-syntax` rule for `dangerouslySetInnerHTML` in `static/**`.
3. [ ] `RiskLozenge`: the text 'Low risk', 'Medium risk' or 'High risk' is always shown (appearance: success, moved, removed). `PreservePill`: 'Nothing removed: keeps 1 mention, 1 table, 0 images and 0 links. Text removed: 4.5%.' and the danger variant 'Removes: ...' when `preserve.lost` is non-empty.
4. [ ] `ProposalCard` in the order of section 3: capitalised `summaryLine`; 'who and how' ('{displayName} via {viaLabel}' plus ' · {agentName}' and a `<time>` with the absolute time in `title`); status and risk lozenges plus 'Out of date', 'Conflict' or 'Changed during merge'; the first two lines of the rationale; **Review** for `proposed` and `failed`, **View** for the rest. The card carries `data-testid="proposal-card"`, `data-status` and `data-risk`.

**Named tests (not tied to an edge case).**

- [ ] `ui theme: diff markers are visible in light and dark without colour`
- [ ] `ui xss: the XSS corpus renders as text and no script runs` (corpus in `test/fixtures/xss.json`, created here with at least 10 strings: script tags, event-handler attributes, `javascript:` links, SVG, template syntax, very long names)
- [ ] `ui diff: deleted and inserted words carry the hidden prefixes and aria-hidden markers`
- [ ] `ui card: a card shows Review for proposed and failed and View for the rest`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-I02 Dark mode and light mode` | `view.theme.enable()` runs first. Colours come from tokens. Contrast is at least 4.5:1 in both. The text markers `[- -]` and `[+ +]` stay legible | ui | P1 |
| `E-I07 Hostile text in an issue, rationale or agent name (<script>, javascript: links, long unbroken …` | Rendered as text by React. No `dangerouslySetInnerHTML`. Links are limited to http, https and mailto. Nothing breaks the layout | ui | P0 |

**Done when.** The diff reads like a redline and passes `theme.spec.ts` and `xss.spec.ts`; the preserve pill shows counts; the risk lozenge always has text.

### T-C03 · Issue panel states · **(agent)** · 3 h

*Source: `roadmap.md`, task T-C03. Roadmap proof: `ui`; E-I04 to E-I06. Roadmap done-when: Screens S1 to S4 in `ux-flows.md` work, including out of date, conflict and the partial-merge button (Lite hides that button); S5 (history) comes in slice E*

Rules: `ux-flows.md`, sections 2 (navigation state), 3 (S1), 4 (S2), 5 (S3). Navigation is a small state object `{ tab, changesetId?, versionId? }`, not a router; the browser back button is not used.

**Files.**

- [ ] `app/static/panel/src/routes/IssuePanel.tsx`
- [ ] `app/static/panel/src/components/ConflictList.tsx`
- [ ] `app/static/panel/src/components/ErrorBanner.tsx`
- [ ] `app/static/panel/src/components/EmptyState.tsx`
- [ ] `app/test/ui/states.spec.ts`
- [ ] `app/test/ui/merge-flow.spec.ts`
- [ ] `app/test/ui/conflict.spec.ts`

**Steps.**

1. [ ] S1 list: loading skeleton (`aria-busy`), error (`ErrorBanner` with the message for the code and **Try again**), empty (`EmptyState`; on an issue labelled `redline-sample` also the three scenario buttons), list ('Waiting for review' cards, then 'Earlier' with **Show more** calling `listChangesets` 20 at a time). Header: 'Redline', a count lozenge, a 'Protected' lozenge when `protection.protected`, a refresh button. Tabs: 'Proposals' always, 'History' only when `features.safetyNet` is on.
2. [ ] S2 detail: Back link, title, who and how, lozenges, reasons (one sentence per reason code), the rationale as plain text labelled 'Why', banners (out of date without conflict `info`; conflict `warning`; failed `error`), `PreservePill`, `DiffView`, collapsed 'What this does' and `Timeline` (the timeline itself comes in `T-C04`), and the sticky action bar.
3. [ ] Action bar: **Merge** calls `mergeChangeset` with the tokens the reviewer saw and shows 'Applies these changes to the issue as you ({displayName}).' while running the label is 'Merging…', every button is disabled and `aria-busy` is set. **Reject** opens an inline form (required comment of 1 to `MAX_COMMENT_CHARS`, live counter, `Ctrl+Enter` sends, **Send rejection**, **Cancel**). **Withdraw** confirms inline then calls `withdrawChangeset`. A disabled button shows its reason from `actions.blockers` next to it, never only in a tooltip.
4. [ ] Error handling after **Merge**: `STALE_VIEW` reloads the view automatically, shows 'The issue changed while you were reviewing. Nothing was written. The diff has been updated.' and never retries by itself; `INTERLEAVED` and `RATE_LIMITED` show the message with **Try again** (one retry; for `RATE_LIMITED` it re-enables after `retryAfterSec`); any other code shows the `ErrorBanner` for that code.
5. [ ] S3: `ConflictList` with one row per op (label, state chip *Ready*, *Already in the text* or *Conflict*, and the sentence for the error code plus `detail`). When `flags.conflict` and `actions.canPartialMerge`, **Merge** is replaced by **Merge the N changes that still apply** (primary) with the text 'The other {k} stay unapplied. Ask the agent to propose them again, or reject this proposal.'; it calls `mergeChangeset` with `partial: true`. In Lite `canPartialMerge` is false and the conflict banner offers only **Reject**.

**Named tests (not tied to an edge case).**

- [ ] `ui states: empty, list, detail, out of date, conflict, failed and the error banner with Try again`
- [ ] `ui merge-flow: Merge shows Merging…, disables every button and then the result banner`
- [ ] `ui merge-flow: STALE_VIEW reloads the diff, shows the warning and does not retry`
- [ ] `ui merge-flow: Reject needs a comment of at least one character and Ctrl+Enter sends it`
- [ ] `ui conflict: one conflicting change offers Merge the 2 changes that still apply`
- [ ] `ui conflict: a disabled button shows its blocker text beside it`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-I04 A tab opened before a deploy` | A strict schema turns the mismatch into "Reload the page". `STALE_VIEW` reloads the diff | ui | P1 |
| `E-I05 Double click on Merge or Create sample issue and proposal` | The button disables while it runs. Server idempotency and the lock hold anyway | ui | P0 |
| `E-I06 A resolver error or a slow network` | An error banner with the message, the hint and **Try again** when the error is retryable | ui | P0 |

**Done when.** Screens S1, S2 and S3 match the spec in mock mode; every error code shows its message; the conflict state offers the partial merge.

### T-C04 · Undo and timeline · **(agent)** · 1.5 h

*Source: `roadmap.md`, task T-C04. Roadmap proof: `ui`; E-I01, E-I03. Roadmap done-when: The inline undo dialog moves focus correctly and closes with `Esc`; the timeline lists proposal, merge, undo*

Rules: `ux-flows.md`, section 6 (S4), 11.5 (timeline lines) and 12 (focus, live regions). The dialog is rendered inline under the result, not as a modal, because the iframe height follows content (V7).

**Files.**

- [ ] `app/static/panel/src/components/RevertDialog.tsx`
- [ ] `app/static/panel/src/components/Timeline.tsx`
- [ ] `app/test/ui/merge-flow.spec.ts`
- [ ] `app/test/ui/keyboard.spec.ts`

**Steps.**

1. [ ] Result banner (`role="status"`) variants from `merge.verification`: ok 'Merged into {issueKey} as you. Redline read the issue back and confirmed the result.'; `normalizedByJira` 'Merged. Jira re-saved the description in its own format; the text is the same.'; not ok (warning) 'Merged, but Redline could not confirm the issue matches what you reviewed. Check the issue, or undo this merge.'; `interleaved` (warning) 'Merged, but someone else edited this issue at the same time. Their edit may be affected. Check the issue, or undo this merge.'; plus the added lines for `merge.partial` ('{k} of {m} changes were applied. See Not applied below.' and the **Not applied** list) and `merge.recovered`.
2. [ ] `RevertDialog`: `role="dialog"` with `aria-labelledby`; focus moves to its heading when opened; heading 'Undo this merge?'; the preview from `view.revertPreview.diff` with a state per patch (*Clean*, *Approximate*, *Already undone*, *Conflict*); for each conflict a radio group named by the block caption with **Keep the current text** (default, `keep-current`) and **Put the old text back anyway** (`force-revert`), sent as `resolutions`; buttons **Undo merge** (danger) and **Cancel**; `Esc` closes it and returns focus to **Undo this merge**. Calls `revertChangeset` with the tokens from the preview; `STALE_VIEW` reloads the preview.
3. [ ] After the revert, a `role="status"` message 'Undone. {issueKey} is back to how it was before this merge.' or, when some patches were skipped, '{k} of {m} parts were undone. The others were left as they are because the text changed since.'
4. [ ] `Timeline`: one line per event using the line templates in section 11.5, collapsed by default.

**Named tests (not tied to an edge case).**

- [ ] `ui merge-flow: Undo this merge opens the inline dialog, focus moves to its heading and Esc returns focus to the button`
- [ ] `ui merge-flow: a conflicting patch shows the radio group and sends keep-current by default`
- [ ] `ui merge-flow: the result banner for an interleaved merge is a warning and offers Undo`
- [ ] `ui keyboard: Tab order reaches every control and focus returns after dialogs`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-I01 The panel iframe follows its content height` | The undo dialog is inline, not a modal (V7). A long diff collapses unchanged runs ("… 4 unchanged blocks") with **Show more** | ui | P0 |
| `E-I03 Keyboard only` | Every action is reachable by Tab. Focus moves to a dialog's heading and back. `Esc` closes inline dialogs. Result messages use `role="status"` | ui | P0 |

**Done when.** The revert preview shows each patch's state; the result banner is correct for ok, normalized, not verified, interleaved, partial and recovered.

### T-C05 · Sample flow and home · **(agent)** · 2.5 h

*Source: `roadmap.md`, task T-C05. Roadmap proof: `service/sample`; E-J02 to E-J04. Roadmap done-when: On a real site: create the sample, merge, undo, **Propose again**, both simulate buttons*

Rules: `ux-flows.md`, sections 8 (S6) and 9 (the sample content, the exact basic proposal and the scenarios). The sample is the judge path, the video and fixture `F01`. Also adds the `createSample` resolver (the tenth of the 22).

**Files.**

- [ ] `app/src/core/service/sample.ts`: Sample issue content and the three scenarios. Exports: `createSample`. Test: `test/service/sample.test.ts`.
- [ ] `app/src/resolvers/home.ts`
- [ ] `app/static/panel/src/routes/Home.tsx`
- [ ] `app/test/service/sample.test.ts`
- [ ] `app/test/ui/home.spec.ts`

**Steps.**

1. [ ] `sample.ts`: `createSample(deps, actor, { projectKey })` creates the issue as the user with `createIssue` (summary 'Checkout fails on Safari (Redline sample)', label `redline-sample`, priority Medium, the eight-block description with a mention of the clicking user) and then proposes the basic proposal through `propose` (`agentName` 'Sample agent', rationale 'Fix the typo in step 3 and add acceptance criteria'). Expected result: Medium risk, reasons `MANY_BLOCKS` and `INSERTED_BLOCK`, text removed 4.5 %, summary line 'edit text; insert 2 blocks; add label needs-qa'. Return `{ issueKey, changesetId }` and the list of up to five sample issues.
2. [ ] Scenarios on an existing sample issue: `rebase` (`replace_text` on 'Workaround: use Chrome until this is fixed.' giving '... use Chrome 120 until this is fixed (QA-77).', so the open proposal is out of date without a conflict), `conflict` (`replace_text` on 'Click on the clck button, checkout hangs' giving 'Click Pay, then wait 5 s for the hang', so op 0 gives `ANCHOR_NOT_FOUND` and two ops remain ready) and `basic` (the proposal again, for after an undo). The simulated edit is written as the user who clicked and recorded as a changeset with `agentName` 'Simulated colleague'.
3. [ ] Validation: `createSample` needs the permission to create issues in the project (`needCreate` via `getProjectPermissions`, `PERMISSION_DENIED` otherwise); the scenarios need Edit on the issue and refuse an issue without the `redline-sample` label with `INVALID_INPUT`.
4. [ ] `Home.tsx`: title and tagline, 'Try it in 60 seconds' card with a project `<select>` (from `projects`) and **Create sample issue and proposal**, then the sample rows with **Simulate edit: no overlap**, **Simulate edit: overlap** and **Propose again** (with the help sentence under each), the 'Waiting for review' table only when `features.reviewQueue`, and the collapsed 'Connect an agent' text. A user who cannot create issues sees the button disabled with 'You need permission to create issues in this project.'
5. [ ] Register `createSample` through `guard` in `resolvers/home.ts` and add it to the authorization matrix in `authz.test.ts`.
6. [ ] **Checkpoint (Sat 5 Dec), Rk:** on the dev site run create sample, merge, undo three times in a row, then each simulated edit. If any run fails stop adding features and select Lite (`roadmap.md`, section 3).

**Named tests (not tied to an edge case).**

- [ ] `sample: the basic proposal has Medium risk, MANY_BLOCKS and INSERTED_BLOCK, 4.5 percent removed and the expected summary line`
- [ ] `sample: after the basic proposal is merged the description has ten blocks and the labels are redline-sample and needs-qa`
- [ ] `sample: the rebase scenario makes the open proposal stale without a conflict and Merge works`
- [ ] `sample: the conflict scenario gives ANCHOR_NOT_FOUND for op 0 and two ready ops`
- [ ] `sample: a scenario on an issue without the redline-sample label gives INVALID_INPUT`
- [ ] `sample: createSample without create permission gives PERMISSION_DENIED`
- [ ] `ui home: the sample row, the three scenario buttons and the disabled create button`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-J02 An empty site with no project` | The home page says how to create a project. **Create sample issue and proposal** is disabled | ui | P0 |
| `E-J03 A user who cannot create issues in the chosen project` | The sample button is disabled with "You need permission to create issues in this project." | ui | P0 |
| `E-J04 Creating the sample fails (required custom fields, a missing issue type, a closed workflow)` | `JIRA_WRITE_FAILED` with Jira's message and a line saying to pick another project. No half-made state: if the issue exists but the proposal failed, **Propose again** repairs it | service | P0 |

**Done when.** From the Home page: create sample, merge, undo, simulate a colleague, partial merge work three times in a row.

### T-C06 · First tools · **(agent)** · 2.5 h

*Source: `roadmap.md`, task T-C06. Roadmap proof: `service/tools`; E-E05, E-E10, E-E11. Roadmap done-when: The three tools work from Rovo chat on the dev site*

Rules: `agent-surface.md`, sections 2 (descriptions, inputs), 5 (the MCP module) and 6 (errors an agent sees); `api-spec.md`, section 8. This task wires `read_issue_for_edit`, `propose_changes` and `get_changeset`; the other two tools and the assistant come in phase 6.

**Files.**

- [ ] `app/src/rovo/tools.ts`: `readIssueForEdit`, `proposeChanges`, `getChangesetTool`, `listChangesetsTool`, `withdrawChangesetTool`: parse `(payload, context)`, apply the issue-key rule, call the core, return a plain JSON object.
- [ ] `app/manifest.yml (the three action entries)`
- [ ] `app/src/index.ts (handlers readIssueForEdit, proposeChanges, getChangesetTool)`
- [ ] `app/test/service/tools.test.ts`

**Steps.**

1. [ ] `tools.ts` exports `readIssueForEdit`, `proposeChanges` and `getChangesetTool` (the handler names in `manifest.yml`), replacing the stubs from `T-A01`. Each reads its payload and context, validates with zod, builds `Deps`, and returns a plain JSON object with a `nextStep` sentence (so a model that reads only that sentence does the right thing). Errors are returned as agent-readable objects with `code`, `message`, `hint` and `retryable`, never thrown.
2. [ ] Issue key rule: the platform-supplied `context.issueKey` wins over an `issueKey` in the input; an input key for a different issue than the context is refused with `INVALID_INPUT`. Identity is always `context.accountId` (never trusted from the model).
3. [ ] `read_issue_for_edit`: returns the summary, labels, priority and the description as numbered blocks with `ref` (`b{index}-{fp8}`), text and per-field tokens, bounded by `READ_TEXT_BUDGET_CHARS` (40,000) with a truncation notice. `propose_changes`: accepts `changesJson` and `baseTokensJson` as strings, and also when a client sends them as arrays or objects (`api-spec.md`, section 8.1); `via` is set by the adapter (`rovo` or `mcp`; `rovo` when the context does not distinguish, V3). `get_changeset`: the proposal's status, the reviewer's comment when rejected, and the `nextStep`.
4. [ ] The `action` entries in `manifest.yml` use the exact `key`, `name`, `description` text and input descriptions in `agent-surface.md`, sections 2.1 and 2.2 (the description text is what the model reads; do not paraphrase).
5. [ ] Put a minimal prompt in `agent/prompts/redline-agent.txt` ('Call read_issue_for_edit, then propose_changes; never claim an issue changed; say a person must merge') so the three tools can be tried now. `T-E04` replaces it.
6. [ ] (Rk) `npm run build`, `npm run forge:deploy`, `forge install --upgrade` (new actions), then in Rovo chat pick Redline Assistant on the sample issue and ask it to improve the description. A proposal must appear in the panel and the assistant must say nothing has changed yet.

**Named tests (not tied to an edge case).**

- [ ] `tools: read_issue_for_edit returns numbered blocks with refs and per-field tokens`
- [ ] `tools: read_issue_for_edit stops at READ_TEXT_BUDGET_CHARS with a truncation notice`
- [ ] `tools: propose_changes accepts changesJson as a string and as an array`
- [ ] `tools: the platform context.issueKey wins and a different input issueKey gives INVALID_INPUT`
- [ ] `tools: every response carries a nextStep sentence`
- [ ] `tools: an error is returned with code, message, hint and retryable and is not thrown`
- [ ] `tools: get_changeset after a rejection returns the reviewer's comment`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-E05 changesJson is not valid JSON, not an array, or has non-object items` | `INVALID_INPUT`. The hint tells the model to send a string that contains a JSON array | service | P0 |
| `E-E10 A malformed id, a well-formed id with no record, an id for an issue the caller cannot browse` | `INVALID_INPUT`, `INVALID_INPUT`, `ISSUE_NOT_FOUND`. A hidden issue looks the same as a missing one | service | P0 |
| `E-E11 A huge issue` | `read_issue_for_edit` sets `truncated: true`. The agent works only on the blocks it saw | service | P1 |

**Done when.** The three tools work from Rovo chat on the dev site; an agent that sends `changesJson` as an array is accepted.

### T-M01 · Clean-site install and the first rehearsal R1 (Sun 6 Dec) · **(Rk)** · 3 h

*Source: `roadmap.md`, task T-M01. Roadmap proof: rehearsal R1; E-J01, E-J05 to E-J07, E-J09. Roadmap done-when: Installed from the link on the second site by a site admin who is not a contributor; sample, merge and undo from the panel; a proposal from Rovo chat; if W2 passed, one from an outside client. Fix what failed*

Rules: `deployment.md`, sections 4 (production and the install link), 7 (release checklist) and 8 (the clean-site rehearsal, steps 1 to 7 and 9; steps 8 and 10 wait for phases 5 and 6). R1 is timed. The agent fixes what the rehearsal finds.

**Steps.**

1. [ ] Run the release checklist (`deployment.md`, section 7): `npm run typecheck && npm run lint && npm test && npm run build`, `forge lint`, no secrets in `git ls-files`, four scopes and no `permissions.external` in `manifest.yml`.
2. [ ] `forge deploy -e production` from `app/`; in the Developer Console open your app, Distribution, Edit, Sharing and copy the install link. Tag the commit `m1-candidate` first so the release is reproducible.
3. [ ] Create a new free Jira site with a new account (not your developer account), invite a second user as a normal member, confirm Rovo is active.
4. [ ] Start the stopwatch at the install link. As the clean-site admin install the app (the consent screen must list the four scopes), open Redline from the apps menu, pick the project, **Create sample issue and proposal**, open the issue. Stop at the first redline on screen. Target: 3 minutes or less.
5. [ ] Then the rest of the rehearsal table: Merge, read the banner, **Undo this merge**; **Simulate edit: no overlap**, merge, undo; **Simulate edit: overlap**, **Merge the N changes that still apply**; as the member (not admin) open the sample issue, merge works; in Rovo chat run the first conversation starter on the sample issue; if W2 passed, enable external access under Connected apps, connect a client, list tools and propose. Skip steps 8 and 10 (safety net and diagnostics) until phases 5 and 6; in Lite they stay skipped.
6. [ ] Record in `spikes/results.md` (rehearsal section): date, who, minutes to the first redline, every friction point, what you changed. File each failure as a task for the agent; a failure in steps 2 to 7 blocks the tag `m1` until it passes twice in a row.

**Rehearsal checks these edge cases cover** (proof is the rehearsal, not a unit test; write the observed result next to each in `spikes/results.md`).

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-J01 The installer is not a site admin` | Forge refuses. The instructions say "site admin" | rehearsal | P0 |
| `E-J05 Team-managed against company-managed projects` | Rehearsed in both. The sample sets priority only when the project offers it. If labels cannot be set, the project is refused for samples with a clear message, because the label `redline-sample` marks sample issues | rehearsal | P0 |
| `E-J06 The first use of asUser shows a permission prompt` | The flow continues after **Accept**. If the person declines, the panel shows a short message and a retry | rehearsal | P0 |
| `E-J07 Rovo is not on the site` | Redline Assistant is missing. Everything else works. The test instructions say to skip Test 3 | rehearsal | P0 |
| `E-J09 A second user who is a normal member` | The panel is visible and merge works. A user with view-only access sees no panel [S] | rehearsal | P0 |

**Done when.** R1 passes: the clean site shows the first redline in 3 minutes or less, merge, undo, the two simulated edits and the partial merge all work, and the member step passes. `m1` is tagged.

---

## 2. Real-world engineering concerns

| Concern | Mechanism | Proof |
|---|---|---|
| Untrusted text in the UI | Text nodes only; ESLint bans `dangerouslySetInnerHTML` in `static/`; CSP of Custom UI | `xss.spec.ts` and the lint rule |
| Accessibility | WCAG 2.2 AA: keyboard, focus return, live regions, no colour-only signals, 24-px targets, 200 % zoom (`ux-flows.md`, section 12) | `keyboard.spec.ts`, `theme.spec.ts`, `@axe-core/playwright` on every screen in mock mode |
| Double clicks and retries | Every button is disabled while a call runs; the server serializes with the issue lock; the panel never auto-retries a merge | `merge-flow.spec.ts` plus idempotency tests 8 and 9 from phase 3 |
| Stale views | The panel sends the tokens it displayed; `STALE_VIEW` reloads the diff and writes nothing | `ui merge-flow: STALE_VIEW ...` test |
| Prompt injection through issue text | The tools never merge; identity from `context.accountId`; the model's `issueKey` is never trusted for authorization | `tools: the platform context.issueKey wins ...`; `agent-surface.md`, section 8 |
| Graceful degradation | Rejected `invoke` becomes one generic banner; a user without access sees an empty state, not a stack | `ui states` error test; `authz` tests |
| Judge path under time pressure | 3-minute target; one button creates the sample; scenario buttons need no second user | R1 stopwatch |

---

## 3. Definition of done

- [ ] `cd app && npm run typecheck && npm run lint && npm test && npm run build && npm run test:ui` all pass; CI is green and runs the build and UI tests.
- [ ] `npm run test:ui` runs `states`, `merge-flow`, `conflict`, `home`, `keyboard`, `theme` and `xss` specs with no axe violations.
- [ ] The sample proposal on a fresh issue shows Medium risk, `MANY_BLOCKS` and `INSERTED_BLOCK`, 4.5 % removed.
- [ ] Create sample, merge, undo, **Simulate edit: no overlap**, **Simulate edit: overlap** and the partial merge pass three times in a row on the dev site (tag `checkpoint`, Sat 5 Dec).
- [ ] Rovo chat reads an issue and creates a proposal through the three tools; the assistant says nothing has changed yet.
- [ ] R1 on the clean site: first redline in 3 minutes or less; steps 2 to 7 pass; the log is in `spikes/results.md`.
- [ ] Every P0 and P1 edge-case ID in groups I and J (and E-E05, E-E10, E-E11) appears in a test title or in the R1 log.
- [ ] Tags `checkpoint`, `m1` and `phase-4-done` exist; `docs/CHANGES.md` has the M1 line.

---

## 4. Risks and blockers

| Risk | Likelihood and sign | Mitigation | Fallback |
|---|---|---|---|
| The Atlaskit components do not bundle or render in the Custom UI iframe (V11) | Moderate | Use the in-house components; keep the same prop names | None needed |
| `view.getContext()` returns the issue key in a different place (V7) | Moderate | Record the real shape in `spikes/results.md`; adapt `main.tsx` only | Read the key from the URL as a last resort |
| The consent flow (`asUser`) blocks a first-time user on the clean site (V5) | Moderate; shows at R1 step 3 | Show the consent wording recorded by W5 in the empty state and in the README | Add a one-line 'Grant access' help text; do not remove `asUser` |
| The clean site takes longer than 3 minutes to the first redline | Moderate | Time each step; remove clicks; make the sample button the first control | Report the real number; do not claim 3 minutes unless R1 shows it |
| A Rovo tool call arrives with an input shape the handler rejects | Moderate | Accept arrays and objects for `changesJson` and `baseTokensJson`; log only keys | Fix the action `description` text so the model sends a string |
| Slice C takes more than 1.3 times its 13.5 hours (Checkpoint Sat 5 Dec) | Watch at the Checkpoint | Select Lite at once; hide the History tab and partial merge | Cut `Timeline` detail and the Home queue table first |

---

## 5. Time budget

- **Hours:** 16.5 Full / 15 Lite (slice C 13.5 / 12, M1 3). No spike hours. **Days:** Wed 2 – Sun 6 Dec. **Share of the time box:** 18 % of task hours.
- **If it runs long (1.5 rule):** cut first the Home 'Waiting for review' table, then `Timeline` detail beyond three lines, then the Home 'Connect an agent' text. In Lite the partial-merge button and the History tab are already off.
- **Never cut:** the sample-issue button, the redline `DiffView`, the Undo flow, `xss.spec.ts`, the clean-site rehearsal R1, the honest-limits link (`LimitsLink`).
- **Checkpoint (Sat 5 Dec):** if the three-times-in-a-row run fails or slice C ran over 1.3 times its estimate, select Lite and stop adding features.

---

## 6. Handoff

**The next phase can assume:**

- The panel (S1 to S4) and Home (S6) work in mock mode and on a real site; the sample flow is the judge path.
- Three tools work from Rovo chat; the production install link works on a clean site and `m1` is tagged.
- `strings.ts` holds the whole copy deck; `test/ui` runs in CI; `mock/bridge.ts` supports the History tab and settings fixtures for later phases.
- Phase 5 can add the safety net (History tab, damage banner) behind `features.safetyNet`; phase 6 can add the remaining two tools, the assistant prompt and the settings page.

**Commit message pattern:** `type(scope): T-xxx short text` (for example `feat(panel): T-C03 issue panel states`).

**Tag this phase when the definition of done is true:**

```bash
git tag checkpoint   # Sat 5 Dec, when the three-in-a-row run passes
git tag m1
git tag phase-4-done
git push origin main --tags
```

**`docs/CHANGES.md` line to write:** `Sun 6 Dec: M1. R1 minutes to first redline: <n>. Slice C actual <h> h (est. 13.5). Atlaskit: <yes|no>. Lite or Full: <choice>.`

---

## 7. Assumptions logged

1. R1 skips steps 8 and 10 of the rehearsal table because the safety net and diagnostics are built later; they are added to R2 and R3.
2. `createSample` is registered in this phase (the tenth resolver); the remaining twelve arrive in phases 5 and 6.
3. The simulated colleague edits are written as the clicking user (one real user on the judge's site) and labelled 'Simulated colleague' in the timeline.
4. A minimal assistant prompt is used until `T-E04`; the three tool descriptions are final now.
5. The Atlaskit decision (V11) is made once at `T-C01` and not revisited.

---

## 8. Spec issues found

- `roadmap.md` lists T-C05 files as `service/sample.ts`, `resolvers/home.ts` and `Home.tsx` but not the `createSample` resolver name; `data-model.md`, section 1.6 names it, so it is registered here.
