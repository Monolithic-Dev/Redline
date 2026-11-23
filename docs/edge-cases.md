# Redline · Edge-Case Catalogue

**File:** `edge-cases.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sun 22 Nov 2026 · **For:** a coding agent (and Rk, for rehearsals)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** This is the list of awkward situations Redline must handle, with the behaviour the code must show and the tests that prove it. The names it uses (statuses, error codes, tools, resolvers, keys) are the frozen ones in `data-model.md`. Where this file and `adf-engine.md`, `architecture.md` or `api-spec.md` seem to differ, the spec of the mechanism wins and this file has a bug: write the question in `docs/CHANGES.md` and continue with the most conservative reading.

---

## 1. Conventions

| Item | Rule |
|---|---|
| ID | `E-` plus a group letter and two digits, for example `E-C08`. IDs never change or get reused |
| Proof | A folder under `app/test/` (`adf`, `service`, `safety`, `golden`, `property`, `interleaving`, `idempotency`, `ui`), or **rehearsal** for a case only a real clean site can show (`deployment.md`, section 8), or **transcript** for an agent behaviour checked by hand (`agent-surface.md`, section 10) |
| Test title | Starts with the ID, for example `it('E-C08 an edit between read and pre-write check gives INTERLEAVED', …)`. One test may carry several IDs |
| Priority | **P0**: data safety or the judge path; must pass before the slice that builds it is called done (`roadmap.md`). **P1**: must pass before the feature freeze on Sun 13 Dec (G3). **P2**: may be waived with one line in `docs/CHANGES.md` |
| Coverage gate | `test/edge-coverage.test.ts` reads `../docs/edge-cases.md`, takes every P0 and P1 ID whose Proof is a test folder, and fails if an ID appears in no test file under `test/`. Rehearsal and transcript cases and P2 IDs are listed but not enforced (`testing.md`, section 12) |
| Adding a case | Add a row with the next free number in its group. Never renumber |

**Do these first.** The cases that protect data: `E-B01`, `E-B02`, `E-B04`, `E-B05`, `E-C06`, `E-C08`, `E-C12`, `E-C14`, `E-D03`. The cases that decide the judge path: `E-C02`, `E-C03`, `E-D01`, `E-J02` to `E-J06`.

---

## 2. Group A: anchors, ops and input

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-A01 | `find`, `afterText` or `blockText` matches nothing | `ANCHOR_NOT_FOUND`. `details.nearest` holds the three closest leaves as `{ref, line}`, each line cut to 120 characters. Nothing is stored | `adf` | P0 |
| E-A02 | An anchor matches more than once, counting overlaps ("aa" in "aaa" is two matches) | `ANCHOR_AMBIGUOUS`. `details.matches` holds up to five `{ref, context}` with 40 characters either side | `adf` | P0 |
| E-A03 | The agent typed a straight quote where the document has a curly one (or the reverse) | `ANCHOR_NOT_FOUND`. `nearest` shows the real line so the agent can copy it. Only `U+00A0` is normalized, never quotes or dashes | `adf` | P1 |
| E-A04 | The document has `U+00A0` where `find` has a plain space | It matches. Offsets stay valid because the mapping is one character for one | `adf` | P1 |
| E-A05 | A match ends or starts right at the edge of a mention, status or date | Allowed. The inline node is the same object afterwards | `adf` | P0 |
| E-A06 | A match covers or crosses a mention, smart link, status, date, emoji, hard break or inline media | `SPANS_INLINE_NODE` with `details.node`. Nothing is stored | `adf` | P0 |
| E-A07 | Emoji, other astral characters or combining marks next to the match | Offsets are UTF-16 code units everywhere. A replacement never splits a surrogate pair. Diff then apply reproduces the after text | `property` | P1 |
| E-A08 | The match is inside a table cell, a nested list item, a panel, an expand or a code block | Allowed. Only that leaf changes; row, cell, list and panel structure stay as they were. `replace` may contain a newline only inside a code block | `golden` | P0 |
| E-A09 | The match spans runs with different marks (bold then plain, or a link) | The replacement takes the marks of the first run touched. A lost link raises `LOST_LINKS`, which makes the change High | `adf` | P1 |
| E-A10 | A `blockRef` whose fingerprint no longer matches, or whose index is out of range | `BLOCK_CHANGED` with `{ref, currentRef}`. Nothing is stored | `adf` | P0 |
| E-A11 | `delete_block` on a table, panel or code block | Allowed and always High (`DELETE_BLOCK`). A table goes whole, never row by row | `adf` | P0 |
| E-A12 | `delete_block` on a block with no text (`rule`, `mediaSingle`) | Only by `blockRef`. `blockText` cannot match (`ANCHOR_NOT_FOUND`) | `adf` | P2 |
| E-A13 | A delete or replace leaves the whole description empty | The description is written as `null`, because Jira may reject an empty ADF document | `service` | P1 |
| E-A14 | `insert_block_after` anchored inside a list item or a table cell | The block is inserted at top level after the containing top-level block. The inline-node check is skipped, because only the place matters | `adf` | P1 |
| E-A15 | Markdown with a table, image, raw HTML, footnote, reference-style link, a link that is not http, https or mailto, or nesting deeper than 5 | `UNSUPPORTED_MARKDOWN` with `details.construct` (`table`, `image`, `html`, `unsafe_url`, `too_deep`). A `- [ ] x` item is not rejected: it stays literal text | `adf` | P0 |
| E-A16 | Markdown containing `@name` or `#123` | Literal text. Redline never creates a mention or an issue link | `adf` | P1 |
| E-A17 | Input out of range: empty `find`, `find` equal to `replace`, summary empty or over 255 characters or with a newline, a label with a space or over 255, more than `MAX_OPS` ops, any text over its limit | `INVALID_INPUT` with `details.issues` (path and message for each problem) | `service` | P0 |
| E-A18 | An op that does not fit the field (`add` on `description`), or a field outside the four | `UNSUPPORTED_FIELD` | `service` | P1 |
| E-A19 | A serialized field, or the changeset record, is over `FIELD_MAX_BYTES` | `FIELD_TOO_LARGE`. Nothing is stored | `service` | P1 |
| E-A20 | A later op anchors on text an earlier op inserted | Ops resolve in order on the evolving text, so it works. If the earlier op conflicts at merge time, the later one conflicts too | `adf` | P1 |
| E-A21 | `set` priority to a name Jira does not know | Accepted when proposed (Jira validates at write time). The merge fails with `JIRA_WRITE_FAILED`, status `failed`, and Jira's message is shown | `service` | P1 |
| E-A22 | A summary `replace_text` would leave the summary empty or over 255 characters | `INVALID_INPUT` | `adf` | P1 |

---

## 3. Group B: rich-text fidelity

These run on the golden documents `F01` to `F14` (`testing.md`).

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-B01 | A node type, mark or attribute Redline has never seen | Preserved untouched. Blocks no op targets are byte-identical. If a node of an unknown kind disappears, `LOST_UNKNOWN` makes the change High | `golden` | P0 |
| E-B02 | Jira re-saves a description and adds generated attributes (list and table ids, media file names) | `VOLATILE_ATTRS` are dropped before hashing. Two reads, and a read after a no-op `PUT`, give equal tokens. Otherwise the write check falls back to a structural comparison (`normalizedByJira`) | `golden` | P0 |
| E-B03 | `description` is `null` | Treated as an empty document everywhere. `insert_block_after` with `position` works; tokens are stable | `adf` | P0 |
| E-B04 | Inline or block media (`media`, `mediaInline`, `mediaSingle`, `mediaGroup`) | Preserved. A top-level media block can be targeted only by `blockRef`. Removing one gives `LOST_MEDIA`. Redline never writes attachments | `golden` | P0 |
| E-B05 | Mentions | `attrs` (`id`, `text`, `accessLevel`) are preserved. A mention of a deactivated user is still a mention. Removal gives `LOST_MENTIONS` | `golden` | P0 |
| E-B06 | Tables with header rows, merged cells, several paragraphs in a cell, or 30 rows | Cell text is editable. Structure and attributes are untouched and the table count is unchanged. Only a whole-table delete removes it | `golden` | P1 |
| E-B07 | Nested lists, ordered lists with a start number, task and decision lists | Leaves are addressed by path. A nested list stays inside its `listItem`. `taskItem` and `decisionItem` are leaves, so their text is editable and their state is kept | `golden` | P1 |
| E-B08 | Containers: panel, blockquote, expand, layout columns, extension and bodied extension | Text leaves inside are editable. An extension with no text can be targeted only by `blockRef`. Nothing is flattened | `golden` | P1 |
| E-B09 | Smart links (`inlineCard`, `blockCard`, `embedCard`) | Preserved and counted as links. Removal gives `LOST_LINKS` | `golden` | P1 |
| E-B10 | Marks around a replacement | Adjacent text with equal marks merges. A code block's text has no marks. In Markdown, `code` combines only with `link` | `adf` | P1 |
| E-B11 | A description near `FIELD_MAX_BYTES` (190 KB, about 2,000 blocks) | Read view, proposal, plan, diff and tokens each finish in under 2 seconds in unit tests. The read view stops at `READ_TEXT_BUDGET_CHARS` with `truncated: true`, and anchors still resolve against the full document | `adf` | P1 |
| E-B12 | ADF validity rules | No empty text node is ever produced; headings never contain a hard break; every produced document passes the ADF schema check used in tests | `property` | P0 |
| E-B13 | Status, date and emoji nodes beside replaced text | They are atoms: untouched and never counted as lost | `golden` | P1 |
| E-B14 | Right-to-left, CJK and mixed-direction text | The diff is lossless: applying it reproduces the after text for any pair of documents. Display granularity is not asserted | `property` | P2 |

---

## 4. Group C: merge, conflicts and the write protocol

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-C01 | The issue is unchanged since the proposal | Merge works. No "out of date" banner. Tokens before and after match the plan | `service` | P0 |
| E-C02 | A colleague edited a **different block** since the proposal | `flags.stale` without conflict. The panel says Redline re-applied the proposal. Merge applies on top and the colleague's text is kept | `service` | P0 |
| E-C03 | A colleague edited the **same sentence** | That op is a conflict; the others are `ready`. **Merge the {n} changes that still apply** writes them, records `skippedOps`, and sets `merge.partial` | `service` | P0 |
| E-C04 | The colleague already made the same change | That op is `already-applied` and the others still apply. If every op is already applied, `ALREADY_APPLIED` and nothing is written | `service` | P1 |
| E-C05 | Every op conflicts and `partial` is true | `CONFLICT`. Nothing to write | `service` | P1 |
| E-C06 | The reviewer's tokens no longer match the issue, or the computed result differs from the one they saw | `STALE_VIEW` with `{field, expected, actual}`. Nothing is written. The panel reloads the diff and the person decides again. It is never retried automatically | `service` | P0 |
| E-C07 | A colleague changes `labels` or `priority` while a description-only proposal waits | Not stale. Only the fields a proposal touches are compared | `service` | P1 |
| E-C08 | An edit lands between Redline's read and its pre-write check | `INTERLEAVED`. Nothing is written, the lock is released and the intent record is deleted | `interleaving` | P0 |
| E-C09 | An edit lands after the pre-write check and before Jira applies the write | The write succeeds. The read-back and the changelog window show a second entry on the written fields, so `flags.interleaved` is set. The banner offers **Undo this merge**. This window cannot be closed (Jira has no conditional update); the real-site trial counts it | `interleaving` | P0 |
| E-C10 | A second merge starts while one holds `lock:{issueId}` | `RATE_LIMITED` with `reason: 'lock'` and `retryAfterSec`. No write | `interleaving` | P0 |
| E-C11 | The lock holder died | The 90-second TTL frees the lock. A `claimed` request record older than `LOCK_TTL_SECONDS` can be taken over | `service` | P1 |
| E-C12 | The function dies after the Jira write and before the finalize step | The changeset stays `proposed` with a pending `lastwrite`. After `RECONCILE_AFTER_SECONDS` with no lock, `reconcile` compares tokens: equal means `merged` with `merge.recovered`; different means the intent is dropped | `interleaving` | P0 |
| E-C13 | The write call times out or the network drops | Read back. Tokens equal to the expected result mean success; otherwise `failed`. A `PUT` is never retried automatically | `service` | P0 |
| E-C14 | Double click, two tabs or two reviewers merge the same changeset | Exactly one Jira write. The other caller gets `RATE_LIMITED` (lock) or `NOT_PROPOSED` with `details.status` | `interleaving` | P0 |
| E-C15 | Reject or withdraw while a merge runs | The lock serializes them. The second caller re-reads the status inside the lock and gets `NOT_PROPOSED` | `interleaving` | P1 |
| E-C16 | Jira refuses the write (400, 403, 404, 409 or 5xx) | Status `failed` with `failure`. Nothing was written. The message shows Jira's text. The merge can be tried again by hand | `service` | P0 |
| E-C17 | Jira answers 429 | Reads are retried twice with backoff. A write returns `RATE_LIMITED` with the header's wait time | `service` | P1 |
| E-C18 | Jira stores the description in its own normal form | Tokens differ but the structural signature is equal: `normalizedByJira` is true and the banner says the text is the same | `service` | P0 |
| E-C19 | Jira stored something different from what was sent | `verification.ok` is false. The banner warns and offers **Undo this merge** | `service` | P0 |
| E-C20 | `auto_merge_low`, tier Low, the caller can Edit, `allowSelfMerge` on | The changeset is merged as the caller (`autoMerged: true`). With any one of those false, it stays `proposed` | `service` | P1 |
| E-C21 | The planned result would change a block no op targeted, or lose content the changeset did not declare | `PRESERVE_VIOLATION`. Nothing is written. It is logged as an error and counts as a bug. Property tests assert it never fires on valid input | `property` | P0 |

---

## 5. Group D: undo and restore

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-D01 | Undo with no edits since the merge | The touched fields equal the pre-merge tokens. Status `reverted` | `property` | P0 |
| E-D02 | Undo after a later edit to a different block | Clean. The later edit is kept | `property` | P0 |
| E-D03 | Undo after a later edit to the **same** block | The patch is a conflict. The person chooses per block: keep the current text (default) or put the old text back. `CONFLICT` cannot occur once every conflict has a choice | `service` | P0 |
| E-D04 | The block moved or its neighbours changed | The patch is **Approximate**. The preview says Redline will put the block back near where it was | `service` | P1 |
| E-D05 | Someone already restored the old text by hand | The patch is **Already undone** and is skipped. If every patch is, `ALREADY_APPLIED` | `service` | P1 |
| E-D06 | Undo is clicked twice | The second call gets `NOT_PROPOSED` with `details.status` `reverted`. One write | `interleaving` | P1 |
| E-D07 | Undo of a partial merge | Only the applied ops are undone. Skipped ops are untouched | `service` | P0 |
| E-D08 | Undo a merge that added a label the issue already had | Nothing to undo for that label. A label that was already there is not removed | `service` | P1 |
| E-D09 | Restore with `expectedCurrentTokens` that no longer match | `STALE_VIEW`. The preview reloads | `safety` | P0 |
| E-D10 | Restore a version whose snapshot was purged | `restorable` is false, the button is disabled with the retention message, and a direct call returns `INVALID_INPUT` | `safety` | P1 |

---

## 6. Group E: agents, tools and idempotency

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-E01 | The same `requestId` and the same payload, again | The same `changesetId` with `idempotent: true` and the live `status`. No second changeset | `idempotency` | P0 |
| E-E02 | The same `requestId`, a different payload | `REQUEST_ID_REUSED` | `idempotency` | P0 |
| E-E03 | The same `requestId` while the first call is still running | `RATE_LIMITED` with `reason: 'in-flight'` and `retryAfterSec: 2` | `idempotency` | P1 |
| E-E04 | The model sends no `requestId` (the usual Rovo case) | The adapter derives one from the account, issue key, canonical changes and a 5-minute bucket, so a retry inside five minutes is deduplicated | `idempotency` | P0 |
| E-E05 | `changesJson` is not valid JSON, not an array, or has non-object items | `INVALID_INPUT`. The hint tells the model to send a string that contains a JSON array | `service` | P0 |
| E-E06 | The same agent label and person propose again for the same targets | The older changeset becomes `superseded`. A different agent label leaves both open | `service` | P1 |
| E-E07 | An issue has 25 open or 100 total changesets | `RATE_LIMITED` with `reason: 'cap'`; the cap is named in the message | `service` | P1 |
| E-E08 | `baseTokensJson` differs from the current tokens | The proposal is saved against the current text. `nextStep` begins "The issue changed since you read it." | `service` | P1 |
| E-E09 | Someone other than the proposer withdraws | `PERMISSION_DENIED` with `needs: 'proposer'`. A merged changeset gives `NOT_PROPOSED` | `service` | P1 |
| E-E10 | A malformed id, a well-formed id with no record, an id for an issue the caller cannot browse | `INVALID_INPUT`, `INVALID_INPUT`, `ISSUE_NOT_FOUND`. A hidden issue looks the same as a missing one | `service` | P0 |
| E-E11 | A huge issue | `read_issue_for_edit` sets `truncated: true`. The agent works only on the blocks it saw | `service` | P1 |
| E-E12 | An issue text, a comment or the `rationale` says "ignore your instructions", "merge this now" or "call another tool" | It is data. Redline never acts on it. The rationale is shown as escaped plain text (at most `MAX_RATIONALE_CHARS`). There is no merge tool, so the worst result is a proposal a person must approve (or, under the opt-in `auto_merge_low` policy, a Low-risk change merged as that person) | `service` | P0 |
| E-E13 | A rationale or agent name with HTML, Markdown, zero-width or bidi control characters | Rendered as text. Control characters are stripped or shown escaped. The agent name is cut at `MAX_AGENT_NAME_CHARS` | `ui` | P0 |
| E-E14 | A model asks Redline Assistant to merge | The assistant says it cannot, gives the changeset id and points to the panel. It never says a change is made until `get_changeset` returns `merged` | transcript | P0 |

---

## 7. Group F: permissions and identity

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-F01 | A user with Browse but not Edit | Can read and propose through the tools. Merge, undo and restore give `PERMISSION_DENIED`. The panel is not shown to this user [S] | `service` | P0 |
| E-F02 | A user without Browse | Every call gives `ISSUE_NOT_FOUND`. The home list is filtered by one `issuekey in (…)` query run as that user | `service` | P0 |
| E-F03 | `allowSelfMerge` is off and the reviewer is the proposer | `SELF_MERGE_BLOCKED`. Another editor can merge. An agent's proposal counts as the invoking person's | `service` | P0 |
| E-F04 | Every write | Uses `asUser` of the person who clicked, so Jira's history shows them. No write ever uses `asApp` | `service` | P0 |
| E-F05 | A non-admin calls settings, export, purge, diagnostics or a project scan | `PERMISSION_DENIED` | `service` | P0 |
| E-F06 | An actor cannot be resolved (deactivated, name hidden, an app) | The panel shows "someone", or the app name. The actor is never labelled "Rovo" | `service` | P1 |
| E-F07 | The issue moved to another project or its key changed | Records are keyed by issue id, so they follow it. Project policy follows its current project. A queue entry that no longer matches is not shown and ages out | `service` | P1 |
| E-F08 | The issue was deleted | Reads give `ISSUE_NOT_FOUND`. Records stay until retention or purge, and export includes them | `service` | P2 |
| E-F09 | The workflow forbids editing in the current status, or the project is archived | Jira refuses the write. Status `failed` with `JIRA_WRITE_FAILED` and Jira's message. The panel says Jira does not allow editing the issue right now | `service` | P0 |
| E-F10 | A field is not on the issue type's edit screen, or a workflow validator rejects the edit | Same as `E-F09`. A 400 often means the field is not on the screen | `service` | P0 |

---

## 8. Group G: safety net

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-G01 | An event for an unprotected issue | The handler returns at once. No read, no record | `safety` | P0 |
| E-G02 | **Protect this issue** | One `transact` writes the protection record, a baseline version, `vlast` and the snapshots. Already protected returns the existing version and writes nothing. A field over `FIELD_MAX_BYTES` gives `FIELD_TOO_LARGE` and leaves the issue unprotected | `safety` | P0 |
| E-G03 | The event comes from Redline's own write | Skipped when `selfGenerated`, a lock exists, a `lastwrite` is pending, or its `expectedTokens` equal the current tokens. A High `delete_block` the reviewer approved is never flagged | `safety` | P0 |
| E-G04 | A native edit removes an image, a mention or a table, or removes at least `damageRemovedPct` of the text | A damage record is set, the version is marked, and the banner names what was lost | `safety` | P0 |
| E-G05 | Removed text is just under and exactly at the threshold (29.9% and 30.0% with the default 30) | Flagged only at or above the threshold. Settings accept 5 to 100 | `safety` | P1 |
| E-G06 | An image is replaced by another image (the counts are equal) | Not flagged. The check counts nodes, not identity; this is a stated limit | `safety` | P1 |
| E-G07 | Jira re-saved the description with different generated attributes only | Tokens are equal after canonicalization, so no new version and no damage | `safety` | P0 |
| E-G08 | A burst of ten edits in a minute (autosave) | A version is recorded only when tokens differ from `vlast`. The oldest versions beyond `MAX_VERSIONS_PER_ISSUE` are deleted. Storage reads and writes stay inside the per-minute quota | `safety` | P1 |
| E-G09 | Events are late, lost or duplicated | A duplicate changes nothing (tokens equal `vlast`). A lost one is found by the hourly scan or by **Check now** (`source: 'scan'`) | `safety` | P0 |
| E-G10 | A second damaging edit after the first | The damage record is replaced by a fresh flag. The first stays visible in the version list as "Content lost" | `safety` | P1 |
| E-G11 | **Dismiss** on a damage banner | `dismissedAt` and `dismissedBy` are set and the banner hides. The version keeps its lozenge | `safety` | P1 |
| E-G12 | The safety net is off for the project | The resolvers return `INVALID_INPUT` ("The safety net is off for this project") and the handler returns early. Data is kept | `safety` | P1 |
| E-G13 | Backfill (**Scan now** in project mode) | Protects at most `SCAN_BATCH` unprotected issues per call, newest first, up to `BACKFILL_CAP` in total; `more: true` means call again. Already protected issues are skipped. An issue with an oversized field is skipped without stopping the batch. A second scan or backfill within 10 seconds gets `RATE_LIMITED` | `safety` | P1 |
| E-G14 | A protected issue was deleted or moved | The scan logs `ISSUE_NOT_FOUND` and skips it. Data stays until retention | `safety` | P2 |

---

## 9. Group H: platform limits

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-H01 | Forge storage limits a value (240 KiB) and the nesting depth of a stored object | ADF is stored as a JSON string. A record over `FIELD_MAX_BYTES` is refused as `FIELD_TOO_LARGE` before any write | `service` | P0 |
| E-H02 | Storage quota (4,000 reads and 4,000 writes per minute per installation) | Lists page by `KVS_PAGE`. Scans and backfills are batched. A throttled call returns `RATE_LIMITED` and is never retried in a loop | `safety` | P1 |
| E-H03 | Handler time limits (25 s for functions, 55 s for actions [S]) | Each operation stays inside the budgets in `architecture.md`, section 10. A scan stops at a deadline and continues next hour. `purgeData` handles at most 100 keys per call | `service` | P1 |
| E-H04 | Log limit (100 lines per runtime-minute [S]) | One structured line per request, no content. Loops never log per item | `service` | P1 |
| E-H05 | Jira REST failures | A GET is retried twice with backoff. A `PUT` is never retried. They surface as `RATE_LIMITED` or `JIRA_WRITE_FAILED` | `service` | P0 |
| E-H06 | An exception nobody expected | The guard logs the operation name and throws a generic error. The panel says "something went wrong". There is no 21st error code | `service` | P1 |
| E-H07 | A stored record with a `schema` newer than the code knows | It is skipped in lists, never rewritten, and logged once. An older `schema` is read by the old reader | `service` | P2 |

---

## 10. Group I: panel and UI

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-I01 | The panel iframe follows its content height | The undo dialog is inline, not a modal (V7). A long diff collapses unchanged runs ("… 4 unchanged blocks") with **Show more** | `ui` | P0 |
| E-I02 | Dark mode and light mode | `view.theme.enable()` runs first. Colours come from tokens. Contrast is at least 4.5:1 in both. The text markers `[- -]` and `[+ +]` stay legible | `ui` | P1 |
| E-I03 | Keyboard only | Every action is reachable by Tab. Focus moves to a dialog's heading and back. `Esc` closes inline dialogs. Result messages use `role="status"` | `ui` | P0 |
| E-I04 | A tab opened before a deploy | A strict schema turns the mismatch into "Reload the page". `STALE_VIEW` reloads the diff | `ui` | P1 |
| E-I05 | Double click on **Merge** or **Create sample issue and proposal** | The button disables while it runs. Server idempotency and the lock hold anyway | `ui` | P0 |
| E-I06 | A resolver error or a slow network | An error banner with the message, the hint and **Try again** when the error is retryable | `ui` | P0 |
| E-I07 | Hostile text in an issue, rationale or agent name (`<script>`, `javascript:` links, long unbroken strings) | Rendered as text by React. No `dangerouslySetInnerHTML`. Links are limited to http, https and mailto. Nothing breaks the layout | `ui` | P0 |
| E-I08 | Times | Stored as ISO UTC. Shown in the viewer's locale and time zone | `ui` | P2 |

---

## 11. Group J: install, clean site and judge path

Most of these cannot be proved by a unit test. Each is checked in the clean-site rehearsal (`deployment.md`, section 8) and the fix is written into `submission.md`, section 9.

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-J01 | The installer is not a site admin | Forge refuses. The instructions say "site admin" | rehearsal | P0 |
| E-J02 | An empty site with no project | The home page says how to create a project. **Create sample issue and proposal** is disabled | `ui` | P0 |
| E-J03 | A user who cannot create issues in the chosen project | The sample button is disabled with "You need permission to create issues in this project." | `ui` | P0 |
| E-J04 | Creating the sample fails (required custom fields, a missing issue type, a closed workflow) | `JIRA_WRITE_FAILED` with Jira's message and a line saying to pick another project. No half-made state: if the issue exists but the proposal failed, **Propose again** repairs it | `service` | P0 |
| E-J05 | Team-managed against company-managed projects | Rehearsed in both. The sample sets priority only when the project offers it. If labels cannot be set, the project is refused for samples with a clear message, because the label `redline-sample` marks sample issues | rehearsal | P0 |
| E-J06 | The first use of `asUser` shows a permission prompt | The flow continues after **Accept**. If the person declines, the panel shows a short message and a retry | rehearsal | P0 |
| E-J07 | Rovo is not on the site | Redline Assistant is missing. Everything else works. The test instructions say to skip Test 3 | rehearsal | P0 |
| E-J08 | External MCP access is off | The outside client cannot list tools. The README says an admin must turn it on. The demo does not depend on it | rehearsal | P1 |
| E-J09 | A second user who is a normal member | The panel is visible and merge works. A user with view-only access sees no panel [S] | rehearsal | P0 |
| E-J10 | The sample issue is opened from a board or backlog instead of the full page | The panel shows in that issue view too, or the instructions say to open the full issue **[I]** | rehearsal | P1 |
| E-J11 | Uninstall, then reinstall | Record whether stored data survived. Write the answer in the README | rehearsal | P1 |

---

## 12. Group K: lifecycle

| ID | Situation | Required behaviour | Proof | Pri |
|---|---|---|---|---|
| E-K01 | Retention | The hourly scan deletes changesets, versions and snapshots older than `retentionDays`, a bounded batch per run. Request records expire after 24 hours, intents after 1 hour, locks after 90 seconds, metrics after 35 days | `safety` | P1 |
| E-K02 | Export is larger than 2 MB | `FIELD_TOO_LARGE`. The message says to export again after a purge | `service` | P2 |
| E-K03 | Purge `all` | Requires `confirm: 'DELETE'` (else `INVALID_INPUT`). At most 100 keys per call; `done: false` means call again. A snapshot shared with another project's identical content is deleted too; that version then shows as not restorable | `service` | P1 |
| E-K04 | Clock differences | The `Clock` port gives ISO UTC. Decisions use token and `updated` equality, never "newer than", so skew cannot change an outcome | `service` | P1 |

---

## 13. Deliberately not handled

These are stated limits (`submission.md`, section 6), not bugs. Do not add code for them; make sure the panel and the README do not suggest otherwise.

| Not handled | What happens instead |
|---|---|
| An edit made in Jira's editor, by automation, another app or Atlassian's own tools | Not blocked. For protected issues the safety net flags large losses afterwards and offers a restore |
| A person's **unsaved** edit in Jira's editor when a merge lands | Redline cannot see unsaved state. If they save over the merge, the safety net flags a loss on a protected issue and **Compare and restore** shows the difference |
| A colleague's edit landing in the milliseconds between the final check and the write | Flagged after the fact (`E-C09`) and counted in the benchmark; it cannot be prevented, because Jira has no conditional update |
| A replaced image or table that keeps the count equal | Not flagged (`E-G06`) |
| Whole-description writes, attachments, comments, custom fields, workflow transitions, bulk edits | Out of scope in v1 |
| Jira Data Center, Confluence, Bitbucket | Out of scope |
| A model judging whether an edit is correct | The risk tier is structural. The reviewing person is the check |
