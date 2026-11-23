# Redline · UX Flows, Copy and Sample Content

**File:** `ux-flows.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sat 21 Nov 2026 · **For:** a coding agent (and Rk)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** It specifies every screen, state, string and test id of the Custom UI (`static/panel`, `static/settings`), and the sample issue that the judge path and the video depend on. Section 9 (sample content) is also the source for the golden fixture `F01` and every example in the package. Strings live in `strings.ts`; nothing in a component hard-codes copy.

---

## 1. Principles

1. **The diff is the hero.** A reviewer must see exactly what will change in under five seconds. Redline is a Custom UI app (decision D1) so that deletions and insertions can be drawn properly.
2. **Never colour alone.** Deletions print as `[-text-]` with a strikethrough, insertions as `[+text+]` with an underline. Risk and status are lozenges with words.
3. **Say what has and has not happened.** A proposal says "Nothing has changed in Jira yet". A merge says it was read back and confirmed, or says it could not confirm.
4. **One primary action per state.** Merge when it is clean; "Merge the changes that still apply" when it is not; Undo after a merge.
5. **Plain words.** No ADF, no "changeset", no token or hash is ever shown. The user sees *proposal*, *change*, *merge*, *undo*.
6. **The panel is only shown to people who can edit the issue [S].** People who can only browse see results in Rovo, or through `get_changeset`. Still, every button obeys `view.actions` in case permissions changed.
7. **Fast and quiet.** Skeleton loading, no spinners over content, no polling. Refresh on demand and when the tab becomes visible again (at most once every 5 seconds).
8. **Nothing is stored in the browser that matters.** `localStorage` may remember the chosen project on the home page, inside `try/catch`, and the UI works without it.

---

## 2. Screens and flows

| Id | Screen | Module and component | Resolvers it calls |
|---|---|---|---|
| S1 | Issue panel, **Proposals** tab (list) | `jira:issuePanel` → `IssuePanel` | `getIssueState`, `listChangesets` |
| S2 | Proposal detail (waiting for review) | `IssuePanel` (inline) | `getChangeset`, `mergeChangeset`, `rejectChangeset`, `withdrawChangeset` |
| S3 | Conflicts and partial merge | `IssuePanel` + `ConflictList` | `getChangeset`, `mergeChangeset` with `partial: true` |
| S4 | Merged result and Undo | `IssuePanel` + `RevertDialog` | `getChangeset`, `revertChangeset` |
| S5 | **History** tab, damage banner, restore | `HistoryTab`, `DamageBanner` | `listVersions`, `getVersionDiff`, `restoreVersion`, `protectIssue`, `unprotectIssue`, `dismissDamage`, `scanNow` |
| S6 | Home page | `jira:globalPage` → `Home` | `getHomeState`, `createSample` |
| S7 | Project settings | `jira:projectSettingsPage` → `SettingsPage` | `getSettings`, `saveSettings`, `scanNow`, `exportHistory`, `purgeData` |
| S8 | Diagnostics (a section of S7) | `Diagnostics` | `getDiagnostics` |

**Navigation inside the panel** is a small state object, not a router: `{ tab: 'proposals' | 'history', changesetId?: string, versionId?: string }`. Opening a proposal replaces the list with its detail and a **Back** link; the browser's back button is not involved (the panel is an iframe).

**Flows (the judge path is F1, F6, F3, F4).**

| Flow | Steps |
|---|---|
| F1 Review and merge | Panel shows a waiting proposal → **Review** → read the diff, risk, preserve line → **Merge** → result banner with "confirmed" → **Undo this merge** is offered |
| F2 Reject | **Reject** → a comment box opens (required, up to `MAX_COMMENT_CHARS`) → **Send rejection** → the card shows "Rejected" and the comment. The agent reads it with `get_changeset` |
| F3 Conflict | A colleague edited the same text. The banner says some changes no longer fit; each failing change says why; **Merge the changes that still apply** is the primary action |
| F4 Undo | **Undo this merge** → inline preview of what will be put back → **Undo merge** → "Undone" |
| F5 Safety net | **Protect this issue** → someone edits elsewhere and removes content → damage banner → **Compare and restore** → preview → **Restore this version** |
| F6 Sample tour | Home → pick project → **Create sample issue and proposal** → open it → F1 → F4 → **Simulate a colleague edit** (rebase, then conflict) |
| F7 Settings | Admin changes review mode, safety net or retention → **Save** |

---

## 3. Issue panel: Proposals tab (S1)

**Load sequence** (`main.tsx` then `IssuePanel`): `view.theme.enable()` → `view.getContext()` (issue key from `extension`, ⚠ V7) → `getIssueState({ issueKey })`. Show the skeleton until it resolves.

**Header row:** the word "Redline"; a count lozenge ("2 waiting for review") when `open.length > 0`; a "Protected" lozenge when `protection.protected`; a refresh icon button (`aria-label` "Refresh"). **Tabs** (Atlaskit `Tabs`): "Proposals" always; "History" only when `features.versionsUi` and the project's `settings.safetyNetEnabled`.

**States**

| State | Condition | What is shown |
|---|---|---|
| Loading | request in flight | three skeleton rows, `aria-busy="true"` |
| Error | the call failed | `ErrorBanner` with the message for the code (section 11) and **Try again** |
| Empty | no `open`, no `recent` | `EmptyState` (copy in section 11.4). On an issue labelled `redline-sample`, also the three scenario buttons |
| List | otherwise | "Waiting for review" heading with `open` cards; "Earlier" heading with `recent` cards and **Show more** (`listChangesets`, 20 per page) |

**`ProposalCard`** (props: `ChangesetSummary`, `flags?`, `onOpen`). One card, in this order:

1. **Title:** `summaryLine` with the first letter capitalised ("Edit text; insert 2 blocks; add label needs-qa").
2. **Who and how:** "{displayName} via {viaLabel}" plus " · {agentName}" when present, then " · " and the relative time (`<time>` with the absolute time in `title`). `viaLabel`: `panel` "Redline panel", `rovo` "Rovo", `mcp` "MCP client", `safety-net` "Safety net". Unknown names read "A colleague".
3. **Lozenges:** the status (map below) and the risk ("Low risk", "Medium risk", "High risk"). Flags add "Out of date" (stale), "Conflict" or "Changed during merge" (`interleaved`) lozenges.
4. **Rationale:** the first two lines, plain text (never Markdown or HTML).
5. **Button:** **Review** for `proposed` and `failed`; **View** for the rest.

| Status | Label | Lozenge appearance |
|---|---|---|
| `proposed` | Waiting for review | `inprogress` |
| `merged` | Merged | `success` |
| `rejected` | Rejected | `removed` |
| `withdrawn` | Withdrawn | `default` |
| `superseded` | Replaced | `default` |
| `reverted` | Undone | `moved` |
| `failed` | Merge failed | `removed` |

Risk appearance: low `success`, medium `moved`, high `removed`. The text is always present.

---

## 4. Proposal detail (S2)

Loads with `getChangeset({ changesetId })` and shows, top to bottom:

1. **Back** link, then the title (`summaryLine`) and the "who and how" line.
2. **Status and risk lozenges**, then the **reasons** (one sentence per `risk.reasons`, section 11.2). Low risk with no reasons says "Small change. Nothing removed."
3. **Rationale** in full, as plain text, in a quote style, labelled "Why".
4. **Banners** (at most one of each):
   - *Out of date, no conflict* (`flags.stale && !flags.conflict`, `info`): "The issue changed after this was proposed. Redline re-applied the proposal to the current text and nothing overlaps. Review the diff below."
   - *Conflict* (`flags.conflict`, `warning`): see section 5.
   - *Failed* (`status: 'failed'`, `error`): "The last merge did not go through: {failure.message}. Nothing was lost. You can try again."
5. **PreservePill**: "Nothing removed: keeps 1 mention, 1 table, 0 images and 0 links. Text removed: 4.5%." When `lost` is non-empty, danger text: "Removes: 1 image, 1 table. Text removed: 41.5%." The counts come from `view.preserve`.
6. **DiffView** (section 4.1).
7. **"What this does"** (collapsed by default, `<details>`): the `opLabels`, each with a chip: *Ready*, *Already in the text* or *Conflict* with the reason sentence.
8. **Timeline** (collapsed): the `events`, one line each (section 11.5).
9. **Action bar**, sticky at the bottom of the panel:

| Button | Shown when | Behaviour |
|---|---|---|
| **Merge** (primary) | `actions.canMerge` | Calls `mergeChangeset` with the tokens the reviewer saw. Helper text under it: "Applies these changes to the issue as you ({displayName})." While running: label "Merging…", every button disabled, `aria-busy` |
| **Merge the N changes that still apply** (primary) | `flags.conflict && actions.canPartialMerge` | Same call with `partial: true`; replaces **Merge** |
| **Reject** | `actions.canReject` | Opens an inline form: a required comment (1 to 500 characters, live counter, `Ctrl+Enter` sends), **Send rejection**, **Cancel** |
| **Withdraw** | `actions.canWithdraw` | Confirm inline ("Withdraw this proposal? Nothing in Jira changes."), then `withdrawChangeset` |
| **Undo this merge** | `actions.canRevert` (status `merged`) | Opens the `RevertDialog` (section 6) |

When a button is disabled, the reason from `actions.blockers` is shown next to it, never hidden in a tooltip alone.

**After clicking Merge.**
- Success: the detail switches to the **merged result** (section 6). Focus moves to the result banner.
- `STALE_VIEW`: reload the view automatically, show a `warning` banner "The issue changed while you were reviewing. Nothing was written. The diff has been updated." and keep the user on the detail. Never retry a merge by itself.
- `INTERLEAVED`, `RATE_LIMITED`: show the message with **Try again** (one retry offered; for `RATE_LIMITED` the button re-enables after `retryAfterSec`).
- Any other code: `ErrorBanner` with the message and, where the table says so, a call to action.

### 4.1 `DiffView`

Input: `FieldDiff[]`. One section per field with an `h3`: **Description**, **Title**, **Labels**, **Priority**.

- **Description.** For each `DiffBlock`:
  - `unchanged`: one muted row, "{count} unchanged block(s): {preview}…".
  - `changed`, `inserted`, `deleted`: a framed block with a caption from `blockType` (for example "Numbered list", "Heading 2", "Paragraph", "Table", "Code block", "Panel") and, for inserted and deleted blocks, the word "New" or "Removed" after it. Its `lines` follow.
  - Line `eq`: normal text. An `eq` line with a `note` ("… 3 unchanged lines") is muted.
  - Line `mod`: the `segments` inline. `eq` plain; `del` as `<del>` with `[-` and `-]` markers (the markers are `aria-hidden`; the element carries the strikethrough and a visually hidden "deleted:" prefix); `ins` as `<ins>` with `[+` and `+]` and an underline plus the hidden prefix "inserted:". A `note` ("Formatting or attributes changed") appears as a muted suffix.
  - Line `del` or `ins` with no `segments`: the whole line is wrapped the same way.
  - Table blocks show one line per row; the frame scrolls horizontally on narrow widths.
- **Title:** the `segments` inline, in a single line.
- **Labels:** removed labels as `[-label-]` chips, added as `[+label+]` chips.
- **Priority:** "Medium → High" with the same markers on each value.

---

## 5. Conflicts and partial merge (S3)

Shown when `view.flags.conflict` is true (some `opStates[i].state === 'conflict'`).

**Banner (`warning`):** "Some changes no longer fit the current text. {n} of {m} can still be applied."

**`ConflictList`**, one row per op, in op order:

| Part | Content |
|---|---|
| Label | the op's `opLabel` |
| State chip | *Ready*, *Already in the text* (neutral) or *Conflict* (danger) |
| Reason | for a conflict, the sentence for its error code (section 11.1) followed by `detail` when present |

**Actions.** **Merge** is replaced by **Merge the N changes that still apply**, with text under it: "The other {k} stay unapplied. Ask the agent to propose them again, or reject this proposal." **Reject** stays available. If no op is `ready`, the primary button is absent and the banner says "Nothing in this proposal can be applied." (an `already-applied` set gets the `ALREADY_APPLIED` message instead).

**After a partial merge**, the result view (section 6) lists the skipped changes under "Not applied" with their reasons.

---

## 6. Merged result and Undo (S4)

**Result banner** (`role="status"`), chosen from `merge.verification`:

| Condition | Appearance | Text |
|---|---|---|
| `ok`, not normalized, not interleaved | success | "Merged into {issueKey} as you. Redline read the issue back and confirmed the result." |
| `ok`, `normalizedByJira` | success | "Merged. Jira re-saved the description in its own format; the text is the same." |
| `ok: false` | warning | "Merged, but Redline could not confirm the issue matches what you reviewed. Check the issue, or undo this merge." |
| `interleaved` | warning | "Merged, but someone else edited this issue at the same time. Their edit may be affected. Check the issue, or undo this merge." |
| `merge.partial` | info (added line) | "{k} of {m} changes were applied. See Not applied below." |
| `merge.recovered` | info (added line) | "This merge was interrupted and has been confirmed." |

Below the banner: the diff of what was merged (from stored patches), "Merged by {name} {time}", the risk lozenge, the **Timeline**, and **Undo this merge**.

**`RevertDialog`.** It is rendered **inline** under the result, not as a modal: the iframe's height follows its content, so a fixed overlay would be clipped (⚠ V7). It is still `role="dialog"` with `aria-labelledby`; focus moves to its heading when it opens and returns to **Undo this merge** when it closes; `Esc` closes it.

1. Heading "Undo this merge?"; text "Redline will put back what was there before this merge. Changes made since then are kept where they do not overlap."
2. The preview: `view.revertPreview.diff`, with a line per patch showing its state: *Clean* (nothing shown), *Approximate* ("Redline will put this block back near where it was"), *Already undone*, *Conflict*.
3. For each conflict: a radio group named "{block caption}": **Keep the current text** (default) / **Put the old text back anyway**. These become `resolutions` (`keep-current`, `force-revert`).
4. Buttons: **Undo merge** (danger appearance) and **Cancel**. The call is `revertChangeset` with the tokens from the preview.
5. Result (`role="status"`): "Undone. {issueKey} is back to how it was before this merge." With skipped patches: "{k} of {m} parts were undone. The others were left as they are because the text changed since."

Errors in this flow use the same messages as section 4: `STALE_VIEW` reloads the preview; `CONFLICT` cannot occur once every conflict has a resolution.

---

## 7. History tab, damage and restore (S5)

Visible only with the safety net on (`features.safetyNet`, `settings.safetyNetEnabled`).

**Protection card** (top of the History tab):
- Not protected: "Protect this issue. Redline records each version and flags edits that remove content. It cannot block edits made elsewhere." **Protect this issue** (`protectIssue`).
- Protected: "Protected since {date}. Last checked {time}." **Check now** (`scanNow` with the issue key) and **Stop protecting** (`unprotectIssue`, with an inline confirm: "History is kept until it expires.").

**`DamageBanner`** (shown above the tabs on every tab while `issue state.damage` is open): "Content may have been lost. {actor} edited the description {time} and removed {lostSummary}." where `lostSummary` is built from `damage.lost` and `damage.removedPct` ("1 image, 1 table and 41.5% of the text"). Buttons: **Compare and restore** (opens that version's restore preview) and **Dismiss** (`dismissDamage`). The banner never says an edit was "blocked".

**Version list** (`listVersions`, newest first, `Timeline`-style): each row shows the time, the actor ("{name}" or "someone"), the source in words (`baseline` "Protection started", `event` "Edited in Jira", `scan` "Found by a check", `redline-merge` "Redline merge", `redline-revert` "Redline undo", `restore` "Restore"), the changed fields, a "Content lost" lozenge when `damage` is set, and a "Current" lozenge on the latest. Buttons: **Show changes** (`getVersionDiff`, `against: 'previous'`) and **Compare with current** (`against: 'current'`).

**Restore preview.** The diff from `against: 'current'` is labelled "If you restore this version, these changes are made". A field checkbox list (default: every field that differs) maps to `fields`. **Restore this version** (primary, `restoreVersion` with `expectedCurrentTokens` from the response) and **Cancel**. When `restorable` is false the button is disabled with "This version's snapshot was deleted after the retention period."

**After a restore:** "Restored. {issueKey} now has the content from {time}. This restore can be undone from the Proposals tab." The restore appears there as a merged item (`via: 'safety-net'`) with **Undo this merge**.

**Footer:** `LimitsLink` ("What Redline can and can't do", text in section 11.6).

---

## 8. Home page (S6)

Route chosen by `moduleKey === 'redline-home'`. One column, maximum width 960 px.

1. **Title** "Redline" and the tagline "Pull requests for Jira work items." Under it, `LimitsLink`.
2. **Try it in 60 seconds** (card; always first). Numbered steps: "1. Create a sample issue with a proposal. 2. Open it and review the redline. 3. Merge it. 4. Undo it. 5. Simulate a colleague's edit and see what happens." A project `<select>` (from `projects`; remembered in `localStorage`, optional) and the primary **Create sample issue and proposal** (`createSample { projectKey }`). While running, the button says "Creating…". Result (`role="status"`): "Created {issueKey} with a proposal from Sample agent." and a link **Open {issueKey}** (`{siteUrl}/browse/{issueKey}`, same tab).
3. **Sample issues** (up to 5, `sampleIssues`): key link, summary, and per row **Simulate edit: no overlap**, **Simulate edit: overlap**, **Propose again** (the scenarios `rebase`, `conflict`, `basic`), each with a sentence of help: "A colleague edits another paragraph" and "A colleague edits the same sentence".
4. **Waiting for review** (`open`, when `features.reviewQueue`): a table: issue key (link), summary line, risk lozenge, "who via", age. Empty: "Nothing is waiting for review in {project}."
5. **Connect an agent** (collapsed): "In Rovo chat, choose Redline Assistant and ask it to improve an issue. To use an outside agent (MCP), follow the README: an admin must turn it on." 

Errors appear in an `ErrorBanner` at the top. A user who cannot create issues sees the sample button disabled with "You need permission to create issues in this project."

---

## 9. Sample content

The sample issue is the judge path, the video, the fixture `F01` and every example in this package. It is built by `service/sample.ts` from these constants.

**Issue fields.** Summary "Checkout fails on Safari (Redline sample)"; label `redline-sample`; priority Medium. In the examples the key is `SW-12` and its id is `10012`. The mention is of the user who clicked **Create sample issue**; its `attrs.id` is that user's account id and `attrs.text` is `@` plus their display name (`@Rk` below).

**Description (ADF, eight top-level blocks).**

```json
{"type":"doc","version":1,"content":[
  {"type":"paragraph","content":[{"type":"text","text":"Customers on Safari cannot complete checkout."}]},
  {"type":"panel","attrs":{"panelType":"info"},"content":[{"type":"paragraph","content":[{"type":"text","text":"Reported by "},{"type":"mention","attrs":{"id":"<accountId>","text":"@Rk","accessLevel":""}},{"type":"text","text":". Also seen on iOS."}]}]},
  {"type":"table","attrs":{"isNumberColumnEnabled":false,"layout":"default"},"content":[{"type":"tableRow","content":[{"type":"tableHeader","attrs":{},"content":[{"type":"paragraph","content":[{"type":"text","text":"Browser"}]}]},{"type":"tableHeader","attrs":{},"content":[{"type":"paragraph","content":[{"type":"text","text":"Result"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","attrs":{},"content":[{"type":"paragraph","content":[{"type":"text","text":"Safari 17"}]}]},{"type":"tableCell","attrs":{},"content":[{"type":"paragraph","content":[{"type":"text","text":"Hangs after 5 s"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","attrs":{},"content":[{"type":"paragraph","content":[{"type":"text","text":"Chrome 120"}]}]},{"type":"tableCell","attrs":{},"content":[{"type":"paragraph","content":[{"type":"text","text":"Works"}]}]}]}]},
  {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Steps to reproduce"}]},
  {"type":"orderedList","attrs":{"order":1},"content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Open the store in Safari 17"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Add any item to the cart"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Click on the clck button, checkout hangs"}]}]}]},
  {"type":"codeBlock","attrs":{"language":"text"},"content":[{"type":"text","text":"TypeError: undefined is not an object (evaluating 'payment.token')"}]},
  {"type":"heading","attrs":{"level":3},"content":[{"type":"text","text":"Notes"}]},
  {"type":"paragraph","content":[{"type":"text","text":"Workaround: use Chrome until this is fixed."}]}
]}
```

| Block | Type | Plain text |
|---|---|---|
| b0 | paragraph | Customers on Safari cannot complete checkout. |
| b1 | panel (info) | Reported by @Rk. Also seen on iOS. (the mention is an inline node) |
| b2 | table, 3 rows | Browser, Result; Safari 17, Hangs after 5 s; Chrome 120, Works |
| b3 | heading 2 | Steps to reproduce |
| b4 | orderedList | Open the store in Safari 17; Add any item to the cart; Click on the clck button, checkout hangs |
| b5 | codeBlock | TypeError: undefined is not an object (evaluating 'payment.token') |
| b6 | heading 3 | Notes |
| b7 | paragraph | Workaround: use Chrome until this is fixed. |

The description has 354 characters of text, one mention and one table, no images and no links.

**Basic proposal** (`agentName` "Sample agent", rationale "Fix the typo in step 3 and add acceptance criteria"):

```json
[
  { "field": "description", "op": "replace_text", "find": "Click on the clck button, checkout hangs", "replace": "Click the Pay button. Checkout hangs after 5 s" },
  { "field": "description", "op": "insert_block_after", "position": "end", "markdown": "## Acceptance criteria\n- Pay completes in under 5 s\n- No console errors on Safari 17\n- Works on Chrome 120" },
  { "field": "labels", "op": "add", "value": "needs-qa" }
]
```

**Expected result of the basic proposal.** Risk **Medium**, reasons `MANY_BLOCKS` (one block replaced, two inserted) and `INSERTED_BLOCK`. Preserve: nothing lost (1 mention, 1 table kept); text removed 4.5% (16 of 354 characters). Summary line "edit text; insert 2 blocks; add label needs-qa". The diff the reviewer sees:

```
Description
  … 4 unchanged blocks: Customers on Safari cannot complete checkout.
  Numbered list
    1. Open the store in Safari 17
    2. Add any item to the cart
    3. Click [-on-] the [-clck-][+Pay+] button[-,-][+.+] [-checkout-][+Checkout+] hangs[+ after 5 s+]
  … 3 unchanged blocks: TypeError: undefined is not an object (evaluating 'pay…
  Heading 2 · New        [+## Acceptance criteria+]
  Bullet list · New      [+- Pay completes in under 5 s+]
                         [+- No console errors on Safari 17+]
                         [+- Works on Chrome 120+]
Labels   [+needs-qa+]
```

**Scenarios** (all recorded as changesets, `agentName` "Simulated colleague", written **as the user who clicked**, and labelled so in the panel):

| Scenario | The simulated edit | Effect on the open basic proposal |
|---|---|---|
| `rebase` | `replace_text` on description: find "Workaround: use Chrome until this is fixed." replace "Workaround: use Chrome 120 until this is fixed (QA-77)." | Out of date, no conflict. The banner says Redline re-applied it. **Merge** works |
| `conflict` | `replace_text` on description: find "Click on the clck button, checkout hangs" replace "Click Pay, then wait 5 s for the hang" | Op 0 conflicts (`ANCHOR_NOT_FOUND`). Ops 1 and 2 are ready. **Merge the 2 changes that still apply** works |
| `basic` | the basic proposal again | Useful after an undo. `ANCHOR_NOT_FOUND` if the typo text is gone |

After the basic proposal is merged, the description has ten blocks (b0 to b7 with b4's third item fixed, then a heading and a bullet list) and the labels are `redline-sample` and `needs-qa`.

---

## 10. Project settings page (S7, S8)

`SettingsPage` loads `getSettings({ projectKey })` (project key from `view.getContext()`, ⚠ V7). Non-admins see every control disabled and the notice "Only project admins can change these settings."

| Section | Controls | Resolver |
|---|---|---|
| Review | **Review mode** (radio): "Review every proposal" (`review_all`) and "Merge low-risk proposals automatically" (`auto_merge_low`, with help "Only low-risk changes by people who can edit the issue. Never changes that remove content or touch the title."). **Allow people to merge their own proposals** (toggle, default on, help "Turn off to require a second person") | `saveSettings` |
| Safety net | **Turn on the safety net** (toggle, default off). **Flag when this much text is removed** (number, 5 to 100, default 30). **Protect existing issues** (button, `scanNow` with `mode: 'backfill'`, repeated while `more`; progress "Protected {n} of up to 200"). **Check protected issues now** (`mode: 'scan'`). "Last check: {time}" | `saveSettings`, `scanNow` |
| Data | **Keep history for** (number of days, 7 to 365, default 90). **Export history** (downloads JSON from `exportHistory`). **Delete expired data** (`purgeData` `scope: 'expired'`). **Delete all Redline data for this project** (type `DELETE` to enable; `scope: 'all'`; repeated while `done: false`) | `saveSettings`, `exportHistory`, `purgeData` |
| Diagnostics | **Run checks** → a list with the three checks (✓ or ✗, milliseconds), the app and contract versions, today's counters, last event and last scan times | `getDiagnostics` |

A single **Save settings** button at the end of the first two sections saves them together. Validation errors (`INVALID_INPUT`) are shown next to the field named in `details.issues[].path`.

---

## 11. Copy deck (`strings.ts`)

### 11.1 Error messages (all 20 codes)

The panel shows the **message**; the **action** is the call to action next to it. `{…}` values come from `error.details`.

| Code | Message | Action |
|---|---|---|
| `ANCHOR_NOT_FOUND` | This text is no longer in the issue. | none (shown on the conflicting change) |
| `ANCHOR_AMBIGUOUS` | This text now appears more than once, so Redline cannot tell where to edit. | none |
| `SPANS_INLINE_NODE` | This change would cut across a mention, link, status or other inline item. | none |
| `UNSUPPORTED_MARKDOWN` | The new text uses formatting Redline cannot add ({construct}). Use headings, lists, quotes, code, bold, italic or links. | none |
| `UNSUPPORTED_FIELD` | Redline cannot change that field. | none |
| `FIELD_TOO_LARGE` | This is too large for Redline to handle safely. Split the change into smaller proposals. | none |
| `BLOCK_CHANGED` | The block this change points to has changed since it was proposed. | none |
| `STALE_VIEW` | The issue changed while you were reviewing. Nothing was written. The diff has been updated. | Review again |
| `CONFLICT` | Some changes no longer fit the current text. | Merge the changes that still apply |
| `PRESERVE_VIOLATION` | Redline stopped because the result would have changed content it should not touch. Nothing was written. This is a bug. | Copy details |
| `NOT_PROPOSED` | This proposal is no longer waiting for review (it is {status}). | Refresh |
| `PERMISSION_DENIED` | You do not have permission to do this. (For settings: Only project admins can do this.) | none |
| `ISSUE_NOT_FOUND` | This issue does not exist, or you cannot see it. | none |
| `REQUEST_ID_REUSED` | This request was already used with different content. | none |
| `INVALID_INPUT` | Something in the request is not valid: {issues}. | Fix the field |
| `JIRA_WRITE_FAILED` | Jira refused the change ({status}): {messages}. Nothing was lost. | Try again |
| `INTERLEAVED` | The issue changed while Redline was preparing to write. Nothing was written. | Try again |
| `ALREADY_APPLIED` | Everything in this proposal is already in the issue. There is nothing to merge. | Reject |
| `SELF_MERGE_BLOCKED` | This project does not allow merging your own proposal. Ask a colleague to review it. | none (admins: a link to settings) |
| `RATE_LIMITED` | Redline is busy with another change on this issue. Try again in {retryAfterSec} seconds. (When the cap was reached: This issue has too many open proposals. Review or withdraw some first.) | Try again |

Two messages have no code: a rejected `invoke` shows "Something went wrong. Nothing was changed. Try again, and if it keeps happening open Diagnostics in the project settings." A `401` from Jira shows "Redline needs your approval to act as you. Approve access, then try again." (⚠ V5).

### 11.2 Risk reasons (one sentence each)

| Reason code | Sentence |
|---|---|
| `LOST_MEDIA` | Removes an image or file from the description. |
| `LOST_MENTIONS` | Removes a mention of a person. |
| `LOST_LINKS` | Removes a link. |
| `LOST_TABLES` | Removes a table. |
| `LOST_UNKNOWN` | Removes content Redline does not recognise, such as a macro. |
| `REMOVED_30PCT` | Removes 30% or more of the description's text. |
| `DELETE_BLOCK` | Deletes a whole block. |
| `SUMMARY_CHANGED` | Changes the issue title. |
| `MANY_BLOCKS` | Changes three or more blocks. |
| `INSERTED_BLOCK` | Adds new blocks. |
| `REMOVED_10PCT` | Removes 10% or more of the description's text. |

### 11.3 Buttons and labels

Merge · Merge the {n} changes that still apply · Reject · Send rejection · Cancel · Withdraw · Review · View · Back · Refresh · Try again · Show more · Undo this merge · Undo merge · Protect this issue · Stop protecting · Check now · Show changes · Compare with current · Restore this version · Dismiss · Create sample issue and proposal · Save settings.

### 11.4 Empty states

| Where | Text |
|---|---|
| Panel, no proposals | **No proposals yet.** Ask Redline Assistant in Rovo to improve this issue, or connect an agent. Proposals appear here for you to review. Nothing changes in Jira until you merge. |
| Panel, sample issue | **This is a sample issue.** Use the buttons to propose a change, or simulate a colleague's edit. |
| History, none | **No history yet.** Protect this issue to start recording versions. |
| Home queue | **Nothing is waiting for review in {project}.** |
| No sample issues | **No sample issues yet.** Create one above. |

### 11.5 Timeline lines

Proposed by {name} via {viaLabel} · Updated to match the current text (rebased) · Merged by {name} · Rejected by {name}: "{comment}" · Withdrawn by {name} · Replaced by a newer proposal · Undone by {name} · Merge failed: {message} · Flagged: another edit landed while this was merging · Confirmed after an interruption.

### 11.6 What Redline can and cannot do (`LimitsLink`)

- Redline reviews changes that come through it: from the Redline panel, Redline Assistant or an MCP client.
- It cannot block edits made elsewhere: Jira's editor, automation, other apps or Atlassian's own tools. For issues you protect, it records versions and flags large losses after the fact, and you can restore.
- It reads and writes only an issue's description, title, labels and priority. Attachments, comments, links and other fields are never touched.
- A merge is written to Jira as you, and Jira's history shows you.
- Redline stores proposals, and versions of protected issues, in Atlassian's Forge storage on your site. Nothing leaves Atlassian.
- If Jira's events are delayed, the safety net can lag. **Check now** reads the issue immediately.

---

## 12. Accessibility

Target: **WCAG 2.2 AA**, checked with `@axe-core/playwright` on every screen in `test/ui` using the mock bridge (`VITE_MOCK=1`), plus a manual keyboard and screen-reader pass before submission.

- **Keyboard.** Everything works with `Tab`, `Shift+Tab`, `Enter`, `Space`, `Esc`. Tabs follow the ARIA tabs pattern (arrow keys). `Ctrl+Enter` sends a rejection.
- **Focus.** After merge, undo or restore, focus moves to the result banner. After an error, to the error banner. When the reject form opens, to its textarea; when the undo preview opens, to its heading. Closing returns focus to the button that opened it. Focus is always visible (`--ds-border-focused`, 2 px).
- **Live regions.** Success and info banners use `role="status"`; errors use `role="alert"`. Loading regions set `aria-busy`.
- **Diff.** `<del>` and `<ins>` elements, a visually hidden "deleted:" or "inserted:" prefix, markers marked `aria-hidden`. The whole diff is a `section` with an accessible name ("Changes to the description").
- **Not colour alone.** Strikethrough, underline, printed markers and words on every lozenge.
- **Targets and zoom.** Interactive targets are at least 24 by 24 CSS pixels. The layout works at 320 px width and at 200% zoom without horizontal page scroll (tables and code scroll inside their frame).
- **Motion.** No animation except a 150 ms fade, disabled under `prefers-reduced-motion`.
- **Language.** Plain, short sentences; the page language follows `view.getContext()` locale when present.

---

## 13. Visual spec

- **Theme.** Call `view.theme.enable()` before rendering [S]. Use Atlassian design tokens as CSS variables with fallbacks, for example `var(--ds-text, #172B4D)`. Dark mode then follows the product theme. ⚠ V11: confirm the variable names below against the installed Atlaskit; if one is missing, its fallback applies.

| Use | Variable (fallback) |
|---|---|
| Text, subtle text | `--ds-text` (#172B4D), `--ds-text-subtle` (#44546F) |
| Surface, raised surface | `--ds-surface` (#FFFFFF), `--ds-surface-raised` (#FFFFFF) |
| Borders, focus | `--ds-border` (#091E4224), `--ds-border-focused` (#388BFF) |
| Deleted text background | `--ds-background-accent-red-subtler` (#FFD5D2) |
| Inserted text background | `--ds-background-accent-green-subtler` (#BAF3DB) |
| Danger and success text | `--ds-text-danger` (#AE2E24), `--ds-text-success` (#216E4E) |

- **Components.** Atlaskit `Button`, `Lozenge`, `Tabs`, `SectionMessage`, `Spinner`, `Textarea`, `Toggle` (already in `project-structure.md`). Native `<select>`, radio buttons, checkboxes, `<table>` and `<details>`: no extra package. If Atlaskit does not build under Vite in the iframe (V11), replace these seven with thin in-house components that keep the same props; nothing else changes.
- **Type and spacing.** Inherit the product font. Body 14 px, small 12 px, headings 16 and 20 px. 8 px grid (4, 8, 12, 16, 24). Cards 12 px padding, 4 px radius, 1 px border.
- **Diff.** Monospace for the code block caption only; text lines use the body font. Deleted: background `accent-red-subtler`, `line-through`. Inserted: background `accent-green-subtler`, `underline`. Markers in `--ds-text-subtle`. Left border 3 px on changed blocks (neutral), inserted (green) and deleted (red).
- **Width.** The panel adapts from 320 px to the issue column width; the home page caps at 960 px.

---

## 14. Test ids (`data-testid`)

Playwright (`test/ui`) and the end-to-end script use only these ids.

| Area | Ids |
|---|---|
| Panel shell | `panel-root`, `panel-tab-proposals`, `panel-tab-history`, `panel-refresh`, `panel-loading`, `panel-empty`, `error-banner`, `limits-link`, `limits-content` |
| List | `proposal-card` (carries `data-status` and `data-risk`), `proposal-open`, `proposal-show-more` |
| Detail | `detail-root`, `detail-risk`, `detail-reasons`, `detail-rationale`, `detail-preserve`, `detail-diff`, `detail-ops`, `detail-timeline`, `banner-stale`, `banner-conflict`, `banner-failed` |
| Actions | `btn-merge`, `btn-merge-partial`, `btn-reject`, `reject-comment`, `reject-submit`, `reject-cancel`, `btn-withdraw`, `withdraw-confirm`, `btn-back` |
| Result and undo | `merge-result`, `merge-result-verified`, `btn-undo`, `revert-dialog`, `revert-resolution-{n}`, `btn-revert-confirm`, `btn-revert-cancel`, `revert-result` |
| Safety net | `btn-protect`, `btn-unprotect`, `btn-scan-now`, `damage-banner`, `btn-damage-compare`, `btn-damage-dismiss`, `history-list`, `version-row`, `btn-version-changes`, `btn-version-compare`, `restore-preview`, `btn-restore-confirm`, `restore-result` |
| Home | `home-root`, `home-project-select`, `btn-create-sample`, `sample-result`, `sample-row`, `btn-scenario-basic`, `btn-scenario-rebase`, `btn-scenario-conflict`, `home-queue`, `home-queue-row`, `home-connect` |
| Settings | `settings-root`, `settings-review-mode`, `settings-allow-self-merge`, `settings-safety-net`, `settings-damage-pct`, `settings-retention`, `btn-settings-save`, `btn-backfill`, `btn-scan-project`, `btn-export`, `btn-purge-expired`, `purge-confirm`, `btn-purge-all`, `diagnostics-run`, `diagnostics-result` |
