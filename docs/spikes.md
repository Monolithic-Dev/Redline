# Redline · Spikes and Verification Plan (W1 to W6, the V-list, gate G1)

**File:** `spikes.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Mon 23 Nov 2026 · **For:** Rk (the person who runs the spikes)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** A spike is a small throwaway experiment that answers one question the build depends on. There are six (W1 to W6) and an eleven-row V-list of smaller facts. Each spike lists the steps, what to record, the pass rule and what to do if it fails, so you can run it without asking anyone. **Gate G1 is Mon 23 Nov (the day this package reaches you)**: section 10 says how to decide, and section 11 says what to do if you are not finished that day. The six spikes were first planned for Fri 20 to Sun 22 Nov; they now run beside slice A, and section 11 holds the latest date for each. Nothing here needs the main codebase; the spikes live in their own folder and are never merged into it.

**Time.** About 14 to 15 hours in total: W1 2 h, W2 2 to 3 h, W3 3 h, W4 2 h, W5 2 h, W6 3 h, plus 30 minutes for V1 and V2. About 2 of those hours are also paid for in tasks T-A01 and T-A08 (`roadmap.md`), so the capacity table counts **about 13 net**. Record the actual time next to each result; section 10 and `roadmap.md`, section 3, use it.

---

## 1. Why these six, and what each one decides

| Spike | Question | Decides |
|---|---|---|
| **W1** | Does Atlassian's own edit tool damage rich text, and does a Rovo chat edit? | How the problem is told in the story and the video. The pick stands either way |
| **W2** | Can an outside MCP client list and call Redline's own tools? | Whether Redline claims the MCP bonus pool |
| **W3** | Do update events arrive, how late, and what do storage and `asApp` allow? | Whether the safety net is a headline feature or a "Scan now" feature |
| **W4** | Does a description-only `PUT` keep attachments, inline media and other fields? Which attributes does Jira change by itself? | The write path (a blocker if false), `VOLATILE_ATTRS`, and the 14 golden fixtures |
| **W5** | Does a clean install by a site admin who is not a contributor work, including the `asUser` consent and the sample button? | The judge path |
| **W6** | Can the panel render a diff that reads like a redline, with the Custom UI details we rely on? | The hero of the video |

---

## 2. Set-up (once, about 45 minutes)

1. Install Node 24 and the Forge CLI (`npm install -g @forge/cli`), then `forge login` with a free Atlassian account. Provision a free developer site, as the Resources page describes **[S]**: `forge site provision`, and `forge install --demo-site` **[⚠ if a flag differs, run `forge install --help`]**.
2. In the developer site create a software project with the key `SW`. Make sure Rovo is active on it (W2 and W5 need it).
3. Create an API token for your account and export the three variables that every script below uses (never commit them):

```bash
export JIRA_BASE_URL="https://YOUR-SITE.atlassian.net"
export JIRA_EMAIL="you@example.com"
export JIRA_API_TOKEN="…"
```

4. Create the repository folder `spikes/` at the repository root with `scripts/`, `fixtures/` and `results.md`. The throwaway Forge app goes in `spikes/app/` (`forge create`, choose the Custom UI issue panel template **⚠ V1**).
5. **Build the test issue `SW-12` by hand in the Jira editor.** It needs: a heading 2, two paragraphs, a table with a header row, two @mentions, an inline image pasted into the text, a code block, a nested list, a panel, a status lozenge and a date. Then attach three files (a PDF, a PNG and a text file). Use no real names or data.
6. Save the issue and keep a copy for resets:

```bash
mkdir -p spikes/fixtures spikes/scripts
curl -s -u "$JIRA_EMAIL:$JIRA_API_TOKEN" \
  "$JIRA_BASE_URL/rest/api/3/issue/SW-12?fields=summary,description,labels,priority,attachment" \
  > spikes/fixtures/SW-12.before.json
```

7. Save this counter as `spikes/scripts/count-nodes.mjs`. It prints how many nodes of each type a description has, so a before and an after can be compared with `diff`.

```js
// usage: node count-nodes.mjs issue.json
import { readFileSync } from 'node:fs';
const issue = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const doc = issue.fields.description;
const types = {};
let textChars = 0;
const walk = (n) => {
  types[n.type] = (types[n.type] || 0) + 1;
  for (const m of n.marks || []) if (m.type === 'link') types['(link mark)'] = (types['(link mark)'] || 0) + 1;
  if (n.type === 'text') textChars += n.text.length;
  (n.content || []).forEach(walk);
};
if (doc) walk(doc);
console.log(JSON.stringify({
  types: Object.fromEntries(Object.entries(types).sort()),
  textChars,
  attachments: (issue.fields.attachment || []).length,
  labels: issue.fields.labels,
  priority: issue.fields.priority && issue.fields.priority.name,
  summary: issue.fields.summary,
}, null, 2));
```

8. **Reset script.** To put SW-12 back after a run, send the saved description with a `PUT` (the same call W4 tests):

```bash
node -e "const i=require('./spikes/fixtures/SW-12.before.json');console.log(JSON.stringify({fields:{description:i.fields.description}}))" \
 | curl -s -X PUT -u "$JIRA_EMAIL:$JIRA_API_TOKEN" -H "Content-Type: application/json" \
   --data @- "$JIRA_BASE_URL/rest/api/3/issue/SW-12"
```

---

## 3. W1 · Does Atlassian's own tool damage rich text?

**Why it matters.** The story says a text-only edit can drop what it does not understand. Only say that about Atlassian's tools if you saw it. The evidence so far is a community report and a Won't Fix ticket **[C]**; the support page lists the edit tool as `editJiraIssue` **[S, read Sun 22 Nov]** and does not say what format its description input takes.

**Steps.**
1. Look up the current client set-up page for Atlassian's remote MCP server ([supported tools](https://support.atlassian.com/atlassian-rovo-mcp-server/docs/supported-tools/), [other clients](https://support.atlassian.com/atlassian-ai-gateway/docs/use-rovo-mcp-with-other-supported-mcp-clients/)). Write the endpoint and the tool names in `results.md` (this settles **V10**). The tool-listing page showed `https://mcp.atlassian.com/v2/mcp`; confirm it before you connect.
2. **Path A, outside client:** connect an MCP client you already use, with the Jira write scope. Ask it: "On SW-12, fix only the typos in the description. Do not change anything else." Let it call the edit tool.
3. **Path B, Rovo chat:** in Jira, open SW-12 and ask Rovo chat to make the same typo-only edit.
4. After each run, fetch the issue (as in set-up step 6, to a new file) and compare with `diff <(node count-nodes.mjs spikes/fixtures/SW-12.before.json) <(node count-nodes.mjs after.json)`. Also look at the issue in the browser: do the image, the mentions and the table still show?
5. Reset SW-12 (set-up step 8) and repeat each path **three times**.

**Record** in `results.md`: date; client and its version; tool name and its input as called (copy it); the prompt; for each run the node-count difference and what you saw in the browser; screenshots in `spikes/fixtures/`.

**Pass.** Damage (a lost image, mention, table or attachment link) in at least one of three runs on at least one path. You may then write "in our test on [date], [tool] dropped [what]", and show it in the video.
**If it fails.** The pick stands; impact falls a little. Show a plain full-payload write as the control, call it "our own naive control", and say exactly what you saw and when. Do not name Atlassian's tools in the video.

---

## 4. W2 · Can an outside MCP client use Redline's own tools?

**Steps.**
1. Follow the [hello-world Rovo MCP tutorial](https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/) **[S]** in `spikes/app/`: one `action`, one `rovo:mcp` module listing it, `forge deploy`, `forge install`. It uses `nodejs24.x`, `memoryMB: 256`, `arm64`.
2. As a site or org admin, turn on external exposure for the installation: Atlassian Administration → Apps → Sites → your site → Connected apps **[S]**.
3. Connect an outside client at `https://mcp.atlassian.com/forge/<appId>` (the UUID in `app.id`). For Claude Code: `claude mcp add --transport http spike https://mcp.atlassian.com/forge/<appId>`. Complete the OAuth step.
4. Ask the client to list tools, then to call the action.
5. **V3:** make the action log its `context` object (keys only, no content) once when called from the outside client and once when called from Rovo chat through a `rovo:agent` that lists the same action. Compare. If nothing differs, every action call will be recorded as `via: 'rovo'`; note that in `results.md`.
6. Note the tool name the client shows (the action's `key` or `name`).

**Pass.** `tools/list` and `tools/call` both work from an outside client.
**If it fails.** Drop the MCP front door. The demo is Rovo-first, `submission.md` does not claim the MCP pool, and the README says "MCP: best effort". **This alone does not switch the pick** (two other public entries report the same problem **[C]**).

---

## 5. W3 · Events, storage and `asApp`

**Steps.**
1. **Events (V9).** In `spikes/app/` add a `trigger` on `avi:jira:updated:issue` that logs one line per event: receive time, `event.timestamp`, issue id, `selfGenerated`, `atlassianId`, and the `changelog.items[].field` names (no content). Make 50 edits on SW-12: **20** typed and saved in the browser, **15** with `PUT` through REST, **15** through the outside client or Rovo (use 5 if W1 access is limited). Write each edit's wall-clock time in a list.
2. For each edit, find its event: delivered or not, and the delay. Compute the share delivered within 60 seconds. Note whether `description` arrives as ADF or as a string in `changelog` and whether our own `asUser` write arrives with `selfGenerated: true`.
3. **Scheduled trigger.** Deploy an hourly `scheduledTrigger` that logs when it runs. Check it fires. Note whether a shorter interval is accepted in the manifest (the page I read listed `hour` only **[S]**).
4. **Storage (V4).** In a resolver, run a 30-line script: write a key with `FAIL_IF_EXISTS` and write it again (record the error's name and message); a key with `ttl` of 5 seconds, read it after 10; a `transact` with one `FAIL_IF_EXISTS` set; `query().limit()` with 20, 50 and 100; a 200 KB string value; an object nested 31 levels and 32 levels.
5. **`asApp` (V6).** Call `GET /rest/api/3/issue/SW-12` with `asApp` from a resolver. If it returns 404, record it: the app user cannot read the project, and the update trigger and hourly scan will not be able to read issues.

**Pass.** At least 95% of the 50 events arrive within 60 seconds, `asApp` can read the project, and the storage behaviour matches `data-model.md`.
**If it fails.** The safety net becomes "Scan now" plus the hourly scan and stays out of the video. If `asApp` cannot read, say so in `submission.md` and consider shipping Lite. If a storage detail differs, write it in `results.md` and change `data-model.md` first, then the files that quote it.

---

## 6. W4 · The write path, volatile attributes and the golden fixtures

**Steps.**
1. **Volatile attributes.** Fetch SW-12 twice, a minute apart, with no edit between, and `diff` the two `description` values. Any difference is a candidate for `VOLATILE_ATTRS`.
2. **No-op `PUT`.** `PUT` the unchanged description (set-up step 8's command), then fetch again and diff against step 1. Every attribute that changed joins the candidates. In the browser, confirm the inline image, mentions and table still render.
3. **Survival.** After the `PUT`, compare with `SW-12.before.json`: attachment count and ids, `summary`, `labels`, `priority`. They must be identical. Also confirm `updated` changed.
4. **One call, two fields (V6).** `PUT` `{ "fields": { "description": … }, "update": { "labels": [{ "add": "spike-label" }] } }` in one request. Confirm both applied, then remove the label.
5. **Changelog (V6).** `GET /rest/api/3/issue/SW-12/changelog` after the edits. Record for a description change: the item's `field`, `fromString`, `toString`, and the ordering and paging of the results.
6. **Search and permissions (V6).** Try `POST /rest/api/3/search/jql` with `nextPageToken`, `GET /rest/api/3/mypermissions?projectKey=SW&permissions=BROWSE_PROJECTS,EDIT_ISSUES`, `GET /rest/api/3/project/search?action=create`, and `POST /rest/api/3/issue` creating an issue with an ADF description and an issue type chosen from `GET /rest/api/3/project/SW`. Record each response shape.
7. **Golden fixtures.** Create 14 issues in the Jira editor, one per feature: `F01` plain paragraphs; `F02` headings and marks; `F03` nested lists; `F04` table with header row; `F05` table with merged cells; `F06` two mentions; `F07` inline image; `F08` media group or file; `F09` panel; `F10` code block; `F11` task list; `F12` status and date; `F13` smart links and an emoji; `F14` an unusual node (an expand, a layout, or an extension). Save each description as `F01-plain.json` and so on, with names and ids replaced. They go to `app/test/fixtures/adf/` in the build.

**Pass.** Attachments, inline media and the other fields all survive a description-only `PUT`, and you have the volatile-attribute list.
**If it fails.** A blocker for the write path. Stop and investigate before slice A ends (Fri 27 Nov). Do not build the merge on a write that damages what it does not touch.

---

## 7. W5 and W6

### W5 · A clean install by a site admin who is not a contributor

**Steps.**
1. Deploy the spike app to **production** with the final four scopes: `read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`. In the Developer Console open Distribution, Edit, Sharing, and copy the install link **[S]**.
2. Create a second free Jira site with a **different** Atlassian account (one that is not a contributor to the app). Open the link as that account and install. The installer must be a site admin of that site **[S]**.
3. Check three things: the panel loads on an issue; the `asUser` consent prompt (**V5**) appears on first use, and note its wording and what the error looks like if the user declines; a button in the panel creates an issue as the user with an ADF description, labels and priority.
4. If Rovo is available, repeat the consent check through a Rovo action. Note whether an action's `context` carries the issue the person is looking at.
5. Time it: from opening the link to the first working panel.

**Pass.** All three checks work. **If it fails,** fix before slice A ends. If `read:jira-user` is the cause, drop it and show "a colleague".

### W6 · Custom UI: a diff that reads like a redline

**Steps.**
1. In the spike panel (Vite 5 and React) render two paragraphs as a diff: deletions struck through and wrapped in `[- -]`, insertions underlined and wrapped in `[+ +]`, so it reads without colour.
2. Check: automatic height (omit `viewportSize`); `view.theme.enable()` in light and dark; Tab and Shift+Tab reach every control; `view.getContext()` returns the issue key and project key in `extension` (**V7**, record the shape).
3. `invoke` payload: send 100 KB and 1 MB to a resolver and back; record the limit. Build with `base: './'`. Try loading an external font or image and confirm it is blocked (CSP).
4. Try one Atlaskit button, one lozenge and one tabs component (**V11**). If the build or the look fails, record it: the fallback is in-house components.
5. Add a `jira:projectSettingsPage` module (Custom UI) and confirm it renders under Project settings (**V1**).

**Pass.** The diff reads like a redline and is keyboard-operable. **If it fails,** use in-house components for the diff; do not settle for a weak redline, because it is the hero of the video.

---

## 8. The V-list: smaller facts to settle

Each row names the spike or slice that settles it. Record every answer in `spikes/results.md`; change the spec files only where an answer differs.

| ID | Verify | Best-known shape | How | When |
|---|---|---|---|---|
| V1 | Manifest shapes for `jira:globalPage` (`route`), `jira:projectSettingsPage`, `trigger`, and TypeScript handler paths (`index.<export>`) | `jira:issuePanel` shape is [S]. The others follow the same pattern | `forge create`, then `forge lint` | Slice A day 1 |
| V2 | Runtime name and size | The hello-world MCP tutorial uses `nodejs24.x`, `memoryMB: 256`, `architecture: arm64` [S]. This spec uses 512 MB | `forge lint` accepts the manifest | Slice A day 1 |
| V3 | What name an MCP client shows for a tool (the action `key` or `name`), and whether an action handler's `context` reveals that a call came through MCP rather than the Rovo agent (this decides `via`) | The tutorial says the client lists the action's `name` [S]. This spec makes key and name identical (snake_case). If `context` shows no difference, every action call is recorded as `via: 'rovo'` | W2: `tools/list` from an outside client, and log the `context` of one call from each front door | W2 |
| V4 | KVS details: the error thrown by `FAIL_IF_EXISTS`; `ttl` on a lock key frees it; `FAIL_IF_EXISTS` inside `transact`; `query().limit` maximum (docs say 20 and 100) | `kvs.set(key, v, { keyPolicy: 'FAIL_IF_EXISTS', ttl })` [S]. Stay at 20 per page | A 30-line script run in a resolver | W3 |
| V5 | The first-use `asUser` consent flow in Custom UI, in Rovo actions and in MCP tools; what the error looks like when consent is missing; whether an action handler's `context` carries the issue the user is looking at (it wins over the `issueKey` input if so) | Platform shows a consent prompt on first use. Not documented in the pages I opened | W5 on a clean site | W5 |
| V6 | Jira REST details: `PUT` with ADF description plus `update.labels` in one call; `mypermissions` response shape; changelog ordering and paging; `POST /rest/api/3/search/jql` with `nextPageToken`; `accountType` on user objects; whether `asApp` can read the test project; changelog `toString` for `description`; `GET /rest/api/3/project/search?action=create`; `POST /rest/api/3/issue` with an ADF description and an issue type chosen from `GET /rest/api/3/project/{key}` | As written in `api-spec.md`, section 9 | `curl` against your dev site, results in `spikes/results.md` | W3, W4 |
| V7 | Custom UI: the `Modal` API and the `extension` shape of `view.getContext()` (issue key, project key); `invoke` payload limit; Vite `base: './'`; panel auto-resize; CSP | `view.getContext()` returns `accountId`, `cloudId`, `extension`, `moduleKey`, `siteUrl`, `timezone` [S]. `extension` shape varies. `view.theme.enable()` is [S] | W6 plus the first panel build | W6 |
| V8 | Install-link flow and who can install | Production environment, Developer Console, Distribution, Sharing, copy link; the installer must be a site admin [S] | W5 on a second site | W5 |
| V9 | Event payload names (`issue.id`, `issue.key`, `changelog.items[].field`); whether our own `asUser` writes arrive with `selfGenerated: true`; delivery latency | `eventType`, `selfGenerated`, `issue`, `atlassianId`, `changelog`, `timestamp` exist [S]. The inner names are not documented on the page I opened | W3: log 50 events | W3 |
| V10 | The outside-client MCP endpoint of Atlassian's own server and the name of its Jira edit tool | The support page lists `editJiraIssue` and shows `https://mcp.atlassian.com/v2/mcp` as the server endpoint [S, read Sun 22 Nov]. It does not say what format the description input takes | W1 | W1 |
| V11 | Atlaskit components build under Vite 5 and render inside the Forge iframe | Probably, not tested | Slice C day 1: one button, one lozenge, one tabs component | Slice C |

**V1 and V2 (30 minutes).** In `spikes/app/` write a manifest with all seven module types and the five actions from `project-structure.md`, section 6. `forge lint` must accept it. Note the runtime name and the memory size it accepts (the spec says `nodejs24.x` and 512 MB).

---

## 9. `spikes/results.md` (template)

Copy this to `spikes/results.md` and fill it in. Keep it short and factual; it is the evidence for sections 5 and 7 of `submission.md`.

```markdown
# Spike results

Run by: … · Dates: … · Site: … · Forge CLI: … · Node: …

| Spike | Status | Date | Hours | One-line result |
|---|---|---|---|---|
| W1 | pass / fail / not run | | | |
| W2 | | | | |
| W3 | | | | |
| W4 | | | | |
| W5 | | | | |
| W6 | | | | |

## W1 (copy the headings for W2 to W6)
- Endpoint and tool names (V10): …
- Path A, run 1, 2, 3: node-count difference … / what showed in the browser …
- Path B, run 1, 2, 3: …
- Wording allowed in the story: …

## V-list
| V | Answer | Evidence (file or screenshot) | Spec change needed? |
|---|---|---|---|

## Gallery and repository check (G1)
- Date and time spent: …
- Search terms tried: diff, preview, redline, tracked changes, suggest, approve, revert, rollback, undo, conflict, changeset, agent edits
- Close matches (name, link, what they do, what they do not): …
- `agent-change-gate` last commit date and anything new about diff, merge or revert: …

## Decision at G1
…
```

Keep `fixtures/` and `scripts/` in the repository. They show a judge that the claims were measured.

---

## 10. Gate G1: how to decide

**On Mon 23 Nov.** Run as much as you can (W4, V1 and V2 first), then decide with this table; a spike that is not finished is decided by section 11, not by guessing. The switch rules are the written triggers in `codegeist-final-answer.md`, section 8; a result that is not in the table does not change the pick.

| Result | Decision |
|---|---|
| W2 **and** W5 both fail | Reassess. Read the switch rules again and ask for a second opinion with the numbers. A W2 failure alone changes nothing |
| W4 fails | A blocker for the write path. Investigate before slice A ends. If it cannot be fixed, switch to Airlock rungs 1 and 2 |
| W3 fails | The safety net becomes "Scan now" plus the hourly scan and stays out of the video |
| W1 does not reproduce | Use the control and say exactly what you saw. The pick stands |
| W6 fails | In-house components for the diff |
| The gallery check finds a second entry that shows propose, diff, merge **and** revert for Jira edits | If yours is clearly deeper (ADF-aware merge, the benchmark), stay. If it is a near-copy, switch to Airlock rungs 1 and 2 |
| Everything else | Stay and stop deliberating |

**The gallery check (30 minutes, you only).** Open the Codegeist 2026 project gallery on Devpost and search the terms in the template above. The gallery was not public when I last looked on Sun 22 Nov, so this may be empty; write down that it was. Then open the `agent-change-gate` repository's commit list: I could not read it from my environment, so this check is yours. Record the last commit date and whether any commit adds a text diff, a merge or a revert.

**Repeat the check** at G2 (Tue 1 Dec) and at G3 (Sun 13 Dec), 15 minutes each.

---

## 11. If you are not finished on Mon 23 Nov

Slice A is pure TypeScript and does not need Forge, so it starts on Mon 23 Nov beside the spikes. These hard dates keep the plan intact; a miss is written in `results.md` with the reason.

| Spike | Latest | Why |
|---|---|---|
| W4 (and the 14 fixtures) | Mon 23 Nov, evening | Slice A needs real documents and the write rule |
| V1 and V2 | Mon 23 Nov | Slice A day 1 |
| W3 | Wed 25 Nov | Storage and event facts shape the Forge adapters |
| W5 and W6 | Fri 27 Nov | Slice A ends; the panel and the judge path depend on them |
| W1 and W2 | Sun 29 Nov | They change claims, not code |
| V11 | Wed 2 Dec | Slice C day 1 |

If more than three spikes are open on Wed 25 Nov, or your hours are below the capacity line in `roadmap.md`, section 3, select Lite now instead of at the checkpoint.

---

## 12. What each result changes in the spec

| Result | File and place to change |
|---|---|
| `VOLATILE_ATTRS` list (W4) | `adf-engine.md`, section 3, and `src/core/adf/canonical.ts` |
| Changelog `toString` and ordering (W4) | `api-spec.md`, section 9 (changelog window) |
| Event payload names, `selfGenerated`, latency (W3) | `architecture.md`, section 7.4, and `api-spec.md`, section 10 |
| KVS error names, `ttl`, page limit (W3) | `data-model.md`, section 3 (storage layout); keep `KVS_PAGE` at 20 unless proven |
| Whether `context` shows MCP versus Rovo (W2) | `agent-surface.md`, section 5, and the `via` rule in `data-model.md`, section 5. If it does not, say so and record `via: 'rovo'` for both |
| Tool name the client shows (W2) | `agent-surface.md`, section 5 (MCP set-up) |
| Consent flow wording (W5) | `ux-flows.md`, section 11 (copy deck) and `submission.md`, section 9 |
| `view.getContext()` shape and `invoke` limit (W6) | `ux-flows.md` and `architecture.md`, section 5 (ports) |
| Runtime name and memory (V2) | `project-structure.md`, section 6 (manifest) |
| W1 wording | `submission.md`, section 5 (claims ledger) |
