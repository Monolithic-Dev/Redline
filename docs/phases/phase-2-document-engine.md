# Phase 2 · Document engine

**File:** `phases/phase-2-document-engine.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Mon 23 Nov 2026 · **For:** Rk and the coding agent that executes this phase

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** This is a standalone runbook: you need the spec files (cited by name and section) but not the other phase files. **(agent)** marks work the coding agent does; **(Rk)** marks work only the person can do (browser, accounts, site admin, recording, judgement). Work the checklists top to bottom, one task per pull request (`project-structure.md`, section 7). If a spec is wrong or silent, write one line in `docs/CHANGES.md` and take the most conservative reading; never rename anything in `data-model.md`.

---

## 0. Header

| Item | Value |
|---|---|
| Phase | 2 of 9: Document engine (slice A) |
| Goal (done means) | The pure ADF core in `app/src/core/adf/` resolves anchors, applies ops, converts the Markdown subset, diffs, reports what is preserved, assesses risk and derives revert patches; at least 10 of 14 golden fixtures from the real site pass; unknown nodes survive; no Forge code exists in `src/core` |
| Dates and budget | Tue 24 – Fri 27 Nov. Task hours 12 (Full and Lite) plus 8 spike hours (`W3` 3, `W5` 2, `W6` 3). Share of the time box: 13 % of task hours |
| Preconditions | Phase 1 is done (tag `phase-1-done`). The `VOLATILE_ATTRS` list from `W4` is in `spikes/results.md`. At least `F01` to `F10` exist as ADF JSON files |
| Specs implemented | `adf-engine.md` sections 1 to 10 and 13; `data-model.md` sections 2.1 and 1.7; `edge-cases.md` groups A, B and D (E-D04, E-D05); `testing.md` sections 3 to 5 (unit, golden, property); `spikes.md` sections 5 (W3) and 7 (W5, W6) |
| Roadmap tasks | T-A03, T-A04, T-A05, T-A06, T-A07, T-A08 |
| Full or Lite | Identical. Nothing in the engine is behind a flag |

## Where this phase sits

- Previous: phase 1, environment, spikes and scaffold (Mon 23 – Tue 24 Nov), ends with tag `phase-1-done`.
- This phase: Tue 24 – Fri 27 Nov, ends with tag `phase-2-done` (slice A done).
- Next: phase 3, service core and Forge adapters (Sat 28 Nov – Tue 1 Dec), starts with `T-B01`.

### Preconditions, checked

| Must be true | Check |
|---|---|
| Phase 1 is tagged | `git tag --list phase-1-done` prints the tag (Verified) |
| The contract is in code | `grep -c "export" app/src/core/errors.ts` is above 0 and `npm test` passes `contract.test.ts` (Verified) |
| `VOLATILE_ATTRS` is known | `spikes/results.md` has a W4 block with the attribute list (Verified) |
| Fixtures exist | `ls spikes/fixtures/F*.json \| wc -l` is at least 10 (14 fixtures in `app/test/fixtures/adf`) |

---

## 1. Tasks

### P2-S1 · Spike W3: events, storage and asApp (about 3 hours) · **(Rk)** · 3 h

Source: `spikes.md`, section 5. Latest date: Wed 25 Nov. Do it in the throwaway app in `spikes/app/`, not in `app/`.

**Steps.**

1. [ ] Add a `trigger` on `avi:jira:updated:issue` that logs one line per event: receive time, `event.timestamp`, issue id, `selfGenerated`, `atlassianId` and the `changelog.items[].field` names (no content).
2. [ ] Make 50 edits on `SW-12` (20 typed in the browser, 15 by REST `PUT`, 15 through the outside client or Rovo; 5 if access is limited) and write each wall-clock time down. Compute the share of events delivered within 60 seconds, and note whether `description` arrives as ADF or string and whether your own `asUser` write has `selfGenerated: true`.
3. [ ] Deploy an hourly `scheduledTrigger` that logs when it runs; note whether a shorter interval is accepted.
4. [ ] In a resolver run the 30-line storage script in `spikes.md` section 5 step 4 (`FAIL_IF_EXISTS` twice, `ttl` 5 seconds read after 10, `transact` with one `FAIL_IF_EXISTS`, `query().limit()` of 20, 50 and 100, a 200 KB value, nesting of 31 and 32 levels). Record error names and messages.
5. [ ] Call `GET /rest/api/3/issue/SW-12` with `asApp` from a resolver (V6). If it returns 404 the app user cannot read the project; write it down.

**Done when.** `spikes/results.md` has a W3 block with the delivered share, the `selfGenerated` finding, the storage findings and the `asApp` result. Pass: at least 95 % within 60 seconds, `asApp` can read, storage matches `data-model.md`. On a failure follow `spikes.md`, section 5: the safety net becomes 'Scan now' plus the hourly scan, and changes to `data-model.md` are made first.

### T-A03 · Document model · **(agent)** · 2 h

*Source: `roadmap.md`, task T-A03. Roadmap proof: `adf/canonical`, `known`, `blocks`, `plain`, `readview`. Roadmap done-when: Reading twice gives equal tokens; `blockRef` round-trips; display lines exist for every node kind; the read view stops at `READ_TEXT_BUDGET_CHARS`*

Rules: `adf-engine.md` sections 1 (invariants I1 to I8), 3 and 4. First copy the 10 or more fixtures from `spikes/fixtures/` to `app/test/fixtures/adf/` as `F01-*.json` and so on.

**Files.**

- [ ] `app/src/core/adf/canonical.ts`: `canonicalJson`, `sha256hex`, `normalizeDoc`, `tokenOf(field, value)`, `VOLATILE_ATTRS`. Test: `test/adf/canonical.test.ts`.
- [ ] `app/src/core/adf/known.ts`: Known node and mark sets; inline atom token rules. Exports: `KNOWN_NODES`, `KNOWN_MARKS`, `atomToken(node)`. Test: `test/adf/known.test.ts`.
- [ ] `app/src/core/adf/blocks.ts`: Top-level blocks, fingerprints, `blockRef`. Exports: `blocksOf`, `fp8`, `makeBlockRef`, `parseBlockRef`. Test: `test/adf/blocks.test.ts`.
- [ ] `app/src/core/adf/plain.ts`: Leaves, runs, plain text, display lines, rich text. Exports: `leavesOf`, `runsOf`, `plainOf`, `displayLines`, `richOf`. Test: `test/adf/plain.test.ts`.
- [ ] `app/src/core/adf/readview.ts`: The block list returned by `read_issue_for_edit`. Exports: `readViewOf(doc, budget)`. Test: `test/adf/readview.test.ts`.
- [ ] `app/test/adf/canonical.test.ts`
- [ ] `app/test/adf/known.test.ts`
- [ ] `app/test/adf/blocks.test.ts`
- [ ] `app/test/adf/plain.test.ts`
- [ ] `app/test/adf/readview.test.ts`

**Steps.**

1. [ ] `canonical.ts`: `canonicalJson(value)` (sorted keys, no whitespace, idempotent), `sha256hex(s)`, `normalizeDoc(doc)` (returns a copy with `VOLATILE_ATTRS` stripped, used only for hashing and comparison), `tokenOf(field, value)` = `sha256hex(canonicalJson(...)).slice(0, 32)`. A `null` description is the empty document. Fill `VOLATILE_ATTRS` from the `W4` result. Invariant I3: the document that is written keeps its original attributes; normalization is for hashing only.
2. [ ] `known.ts`: `KNOWN_NODES`, `KNOWN_MARKS` and `atomToken(node)` for mention, media, status, date, emoji and inline card. Unknown nodes and marks are legal input and must be passed through untouched.
3. [ ] `blocks.ts`: `blocksOf(doc)`, `fp8(block)` (8-hex fingerprint of the normalized block), `makeBlockRef(index, block)` giving `b{index}-{fp8}` and `parseBlockRef(ref)`; a malformed ref returns a typed failure the resolver turns into `INVALID_INPUT`.
4. [ ] `plain.ts`: `leavesOf` (paragraph, heading, codeBlock, tableCell paragraph, taskItem and decisionItem are leaves, addressed by `path`, not flat index), `runsOf`, `plainOf`, `displayLines` and `richOf` (marks as in `adf-engine.md`, section 4).
5. [ ] `readview.ts`: `readViewOf(doc, budget)` returns the numbered block list with tokens, stops at `READ_TEXT_BUDGET_CHARS` and says so with a truncation marker instead of failing.

**Named tests (not tied to an edge case).**

- [ ] `canonical: canonicalJson is idempotent and independent of key order (P6)`
- [ ] `canonical: tokenOf changes if and only if the content changes (P6)`
- [ ] `canonical: volatile attributes do not change a token`
- [ ] `canonical: a null description reads as the empty document`
- [ ] `known: atomToken is defined for mention, media, status, date, emoji and inlineCard`
- [ ] `known: an unknown node survives normalizeDoc unchanged`
- [ ] `blocks: makeBlockRef and parseBlockRef round-trip, and the ref changes when the block changes (P9)`
- [ ] `blocks: parseBlockRef rejects a malformed ref`
- [ ] `plain: leaves in nested lists and table cells carry stable paths`
- [ ] `plain: displayLines exists for every node kind in F01 to F14`
- [ ] `readview: stops at READ_TEXT_BUDGET_CHARS and marks the truncation`
- [ ] `readview: reading twice gives equal tokens`

**Done when.** Reading twice gives equal tokens on every fixture; `blockRef` round-trips; display lines exist for every node kind; the read view stops at `READ_TEXT_BUDGET_CHARS`.

### T-A04 · Anchor resolution · **(agent)** · 2 h

*Source: `roadmap.md`, task T-A04. Roadmap proof: `adf/resolve`; E-A01 to E-A06, E-A10, E-A12. Roadmap done-when: All three anchor kinds resolve; every anchor error carries its `details`; the input document is never mutated*

Rules: `adf-engine.md`, section 5. Invariants I2 (no whole-document write) and I6 (fail closed: ambiguity is an error with a hint, never a guess).

**Files.**

- [ ] `app/src/core/adf/resolve.ts`: Anchor resolution for every op. Exports: `resolveOp(state, change)`. Test: `test/adf/resolve.test.ts`.
- [ ] `app/test/adf/resolve.test.ts`

**Steps.**

1. [ ] `resolveOp(state, change)` resolves the anchor of one op against the current document: `find`, `afterText`, `blockText` or `blockRef`. It returns the target leaf, run offsets or block index, and never mutates its input (the input document is deep-frozen in tests).
2. [ ] Zero matches: throw `RedlineError('ANCHOR_NOT_FOUND')` with `details.nearest` holding the three closest leaves as `{ ref, line }`, each line cut to 120 characters.
3. [ ] More than one match, counting overlaps (`aa` in `aaa` is two): `ANCHOR_AMBIGUOUS` with up to five `matches` as `{ ref, context }`, 40 characters each side.
4. [ ] A match that crosses an inline atom (mention, emoji, status, date, media, inline card): `SPANS_INLINE_NODE` with `{ opIndex, node }`. Atoms are indivisible.
5. [ ] Only `U+00A0` is normalized before matching; straight and curly quotes and dashes are never folded. Enforce `MAX_FIND_CHARS` (2000) with `INVALID_INPUT`.
6. [ ] A `blockRef` whose fingerprint no longer matches: `BLOCK_CHANGED` with `{ opIndex, ref, currentRef }`.

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-A01 find, afterText or blockText matches nothing` | `ANCHOR_NOT_FOUND`. `details.nearest` holds the three closest leaves as `{ref, line}`, each line cut to 120 characters. Nothing is stored | adf | P0 |
| `E-A02 An anchor matches more than once, counting overlaps ("aa" in "aaa" is two matches)` | `ANCHOR_AMBIGUOUS`. `details.matches` holds up to five `{ref, context}` with 40 characters either side | adf | P0 |
| `E-A03 The agent typed a straight quote where the document has a curly one (or the reverse)` | `ANCHOR_NOT_FOUND`. `nearest` shows the real line so the agent can copy it. Only `U+00A0` is normalized, never quotes or dashes | adf | P1 |
| `E-A04 The document has U+00A0 where find has a plain space` | It matches. Offsets stay valid because the mapping is one character for one | adf | P1 |
| `E-A05 A match ends or starts right at the edge of a mention, status or date` | Allowed. The inline node is the same object afterwards | adf | P0 |
| `E-A06 A match covers or crosses a mention, smart link, status, date, emoji, hard break or inline …` | `SPANS_INLINE_NODE` with `details.node`. Nothing is stored | adf | P0 |
| `E-A10 A blockRef whose fingerprint no longer matches, or whose index is out of range` | `BLOCK_CHANGED` with `{ref, currentRef}`. Nothing is stored | adf | P0 |
| `E-A12 delete_block on a block with no text (rule, mediaSingle)` | Only by `blockRef`. `blockText` cannot match (`ANCHOR_NOT_FOUND`) | adf | P2 |

**Done when.** All three text anchor kinds and `blockRef` resolve; every anchor error carries its `details`; the input document is never mutated.

### T-A05 · Apply and Markdown · **(agent)** · 2 h

*Source: `roadmap.md`, task T-A05. Roadmap proof: `adf/apply`, `adf/markdown`; E-A07 to E-A09, E-A13 to E-A16, E-A20, E-A22, E-B10, E-B12. Roadmap done-when: Unknown nodes are untouched; marks follow the rule; the Markdown subset works and everything else gives `UNSUPPORTED_MARKDOWN`*

Rules: `adf-engine.md`, sections 6 and 7; invariants I1 (untouched-block), I3 (preserve unknowns), I5 (ops apply sequentially).

**Files.**

- [ ] `app/src/core/adf/apply.ts`: Apply a resolved op; splice runs; normalize text nodes. Exports: `applyResolved`, `spliceRuns`. Test: `test/adf/apply.test.ts`.
- [ ] `app/src/core/adf/markdown.ts`: Markdown subset to ADF block nodes. Exports: `markdownToAdf(md)`. Test: `test/adf/markdown.test.ts`.
- [ ] `app/test/adf/apply.test.ts`
- [ ] `app/test/adf/markdown.test.ts`

**Steps.**

1. [ ] `applyResolved(doc, resolved)` and `spliceRuns(...)` for the six ops (`replace_text`, `insert_block_after`, `delete_block`, `set`, `add`, `remove`) on the four fields. Use structural sharing so a block no op targets is the same object before and after. Never rebuild a document from plain text; always splice runs. Text nodes may not be empty; headings may not contain `hardBreak`; `codeBlock` text has no marks (gotchas in `adf-engine.md`, section 13).
2. [ ] Marks follow the rule in section 6: replaced text takes the marks of the leaf it replaces; the rule for text spanning two marks is written there. A `null` description stays `null` when the result is empty.
3. [ ] `markdownToAdf(md)` using `markdown-it`: the subset in section 7 (paragraphs, headings, bullet and ordered lists, code, emphasis, strong, inline code, links with safe protocols, quotes). Task lists stay literal text. Refuse tables, images, HTML, footnotes, unsafe link protocols and nesting deeper than 5 with `UNSUPPORTED_MARKDOWN` and `{ opIndex, construct }`; refuse more than 200 blocks or `MAX_MARKDOWN_CHARS` (20000) with `INVALID_INPUT`.
4. [ ] Enforce `MAX_REPLACE_CHARS` (20000) and `FIELD_MAX_BYTES` (200000, `FIELD_TOO_LARGE` with `{ field, bytes, max }`) at the boundary that calls these functions; the pure functions assert the invariants.

**Named tests (not tied to an edge case).**

- [ ] `apply: unknown nodes and attributes are untouched (I3)`
- [ ] `apply: a block no op targets is the same object before and after (I1)`
- [ ] `apply: ops apply sequentially and each resolves against the previous result (I5)`
- [ ] `markdown: the supported subset converts to valid ADF`
- [ ] `markdown: a table gives UNSUPPORTED_MARKDOWN with the construct named`
- [ ] `markdown: a javascript: link gives UNSUPPORTED_MARKDOWN`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-A07 Emoji, other astral characters or combining marks next to the match` | Offsets are UTF-16 code units everywhere. A replacement never splits a surrogate pair. Diff then apply reproduces the after text | property | P1 |
| `E-A08 The match is inside a table cell, a nested list item, a panel, an expand or a code block` | Allowed. Only that leaf changes; row, cell, list and panel structure stay as they were. `replace` may contain a newline only inside a code block | golden | P0 |
| `E-A09 The match spans runs with different marks (bold then plain, or a link)` | The replacement takes the marks of the first run touched. A lost link raises `LOST_LINKS`, which makes the change High | adf | P1 |
| `E-A13 A delete or replace leaves the whole description empty` | The description is written as `null`, because Jira may reject an empty ADF document | service | P1 |
| `E-A14 insert_block_after anchored inside a list item or a table cell` | The block is inserted at top level after the containing top-level block. The inline-node check is skipped, because only the place matters | adf | P1 |
| `E-A15 Markdown with a table, image, raw HTML, footnote, reference-style link, a link that is not …` | `UNSUPPORTED_MARKDOWN` with `details.construct` (`table`, `image`, `html`, `unsafe_url`, `too_deep`). A `- [ ] x` item is not rejected: it stays literal text | adf | P0 |
| `E-A16 Markdown containing @name or #123` | Literal text. Redline never creates a mention or an issue link | adf | P1 |
| `E-A20 A later op anchors on text an earlier op inserted` | Ops resolve in order on the evolving text, so it works. If the earlier op conflicts at merge time, the later one conflicts too | adf | P1 |
| `E-A22 A summary replace_text would leave the summary empty or over 255 characters` | `INVALID_INPUT` | adf | P1 |
| `E-B10 Marks around a replacement` | Adjacent text with equal marks merges. A code block's text has no marks. In Markdown, `code` combines only with `link` | adf | P1 |
| `E-B12 ADF validity rules` | No empty text node is ever produced; headings never contain a hard break; every produced document passes the ADF schema check used in tests | property | P0 |

**Done when.** Unknown nodes are untouched; marks follow the rule; the Markdown subset works and everything else gives `UNSUPPORTED_MARKDOWN`.

### T-A06 · Diff, preserve report, risk · **(agent)** · 2 h

*Source: `roadmap.md`, task T-A06. Roadmap proof: `adf/diff`, `preserve`, `risk`; E-A11, E-B14. Roadmap done-when: `removedPct` is computed from word diffs; the 11 reason codes and three tiers follow `adf-engine.md`, section 9*

Rules: `adf-engine.md`, sections 8 and 9.

**Files.**

- [ ] `app/src/core/adf/diff.ts`: Block-level then word-level diff into `FieldDiff[]`. Exports: `diffFields(before, after)`. Test: `test/adf/diff.test.ts`.
- [ ] `app/src/core/adf/preserve.ts`: Counts and the preserve report. Exports: `countNodes`, `preserveReport`. Test: `test/adf/preserve.test.ts`.
- [ ] `app/src/core/adf/risk.ts`: Risk tier and reasons. Exports: `assessRisk(input)`. Test: `test/adf/risk.test.ts`.
- [ ] `app/test/adf/diff.test.ts`
- [ ] `app/test/adf/preserve.test.ts`
- [ ] `app/test/adf/risk.test.ts`

**Steps.**

1. [ ] `diffFields(before, after)` returns `FieldDiff[]`: block-level first, then word-level only inside changed block pairs, so a 200 KB description stays linear in the number of blocks. Use the `diff` package for words.
2. [ ] `countNodes(doc)` and `preserveReport(before, after)` return per-type counts and the untouched-block verdict used by the panel pill.
3. [ ] `assessRisk(input)` returns the tier (`low`, `medium`, `high`) and reasons from the 11 risk reason codes in `data-model.md`, section 1.4. Use the constants `HIGH_REMOVED_PCT` (30), `MEDIUM_REMOVED_PCT` (10) and `MEDIUM_BLOCKS_TOUCHED` (3). `removedPct` is computed from word diffs. A `delete_block` is always `high` (`DELETE_BLOCK`), plus `LOST_MEDIA`, `LOST_MENTIONS`, `LOST_LINKS`, `LOST_TABLES` or `LOST_UNKNOWN` when the block held such nodes.

**Named tests (not tied to an edge case).**

- [ ] `diff: applying diffFields(a, b) to a reproduces b (P1)`
- [ ] `diff: word diffs run only inside changed block pairs`
- [ ] `preserve: counts per node type match before and after for a text-only edit`
- [ ] `risk: removedPct at 10 and 30 percent gives medium and high`
- [ ] `risk: three blocks touched gives medium`
- [ ] `risk: every one of the 11 reason codes is reachable`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-A11 delete_block on a table, panel or code block` | Allowed and always High (`DELETE_BLOCK`). A table goes whole, never row by row | adf | P0 |
| `E-B14 Right-to-left, CJK and mixed-direction text` | The diff is lossless: applying it reproduces the after text for any pair of documents. Display granularity is not asserted | property | P2 |

**Done when.** `removedPct` is computed from word diffs; the 11 reason codes and three tiers follow `adf-engine.md`, section 9.

### T-A07 · Patches and three-way merge · **(agent)** · 2 h

*Source: `roadmap.md`, task T-A07. Roadmap proof: `adf/patches`; E-D04, E-D05. Roadmap done-when: Patches derive, revert plans classify every patch (clean, approximate, conflict, already undone)*

Rules: `adf-engine.md`, section 10 (patches and revert). Invariant I7 (revert is idempotent).

**Files.**

- [ ] `app/src/core/adf/patches.ts`: Derive block patches; plan revert; 3-way word merge. Exports: `derivePatches`, `planRevert`, `threeWayWords`. Test: `test/adf/patches.test.ts`.
- [ ] `app/test/adf/patches.test.ts`

**Steps.**

1. [ ] `derivePatches(before, after)` produces the block patches stored on a merged changeset.
2. [ ] `planRevert(current, patches)` classifies each patch as clean, approximate, conflict or already undone (`already-reverted`), and yields the inverse operations for the clean and approximate ones. Reverting twice never double-applies.
3. [ ] `threeWayWords(base, ours, theirs)` using `node-diff3` for the word-level merge inside a block that the colleague also edited.

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-D04 The block moved or its neighbours changed` | The patch is **Approximate**. The preview says Redline will put the block back near where it was | service | P1 |
| `E-D05 Someone already restored the old text by hand` | The patch is **Already undone** and is skipped. If every patch is, `ALREADY_APPLIED` | service | P1 |

**Done when.** Patches derive and revert plans classify every patch (clean, approximate, conflict, already undone).

### T-A08 · Golden fixtures and engine properties · **(agent)** · 2 h

*Source: `roadmap.md`, task T-A08. Roadmap proof: `golden`, `property`; E-B01 to E-B13. Roadmap done-when: At least 10 fixtures pass by Fri 27 Nov; unknown nodes survive; at least 1,000 property runs of "diff then apply reproduces the after text" and "every produced document is valid"*

Rules: `testing.md`, sections 4 and 5. The fixtures are the specification in executable form.

**Files.**

- [ ] `app/test/fixtures/adf/F01-*.json … F14-*.json`
- [ ] `app/test/golden/golden.test.ts`
- [ ] `app/test/property/engine.test.ts`

**Steps.**

1. [ ] Copy the saved fixtures to `app/test/fixtures/adf/` (names replaced, structure kept). At least 10 must pass by Fri 27 Nov; 14 is the target.
2. [ ] `golden.test.ts`: one `describe.each` over the fixtures running the eight checks in `testing.md`, section 4: equal tokens on two reads; empty op list returns the document deep-equal; a `replace_text` in the first leaf changes only that leaf and every other block is `JSON.stringify`-equal; `preserveReport` shows no loss; node counts per type match; `delete_block` of each top-level block gives `DELETE_BLOCK` (high) with the right `LOST_*` reasons; committed snapshots of `readViewOf` and `displayLines`; a diff applies back to the edited copy.
3. [ ] `property/engine.test.ts` with `fast-check`: random documents of up to 30 blocks and random valid ops; properties P1 (lossless diff), P2 (valid output), P3 (untouched blocks byte-identical), P6 (canonical form), P8 (anchors) and P9 (`blockRef`), each printing its run count; at least 1,000 runs for P1 and P2.
4. [ ] Enable the CI coverage step now (`npm test -- --coverage`) and keep the thresholds in `vitest.config.ts`.

**Named tests (not tied to an edge case).**

- [ ] `golden: reading twice gives equal tokens` (one per fixture)
- [ ] `golden: an empty op list returns the document unchanged`
- [ ] `golden: a text edit in the first leaf leaves every other block byte-identical`
- [ ] `golden: delete_block gives DELETE_BLOCK and the LOST_* reasons for the nodes it held`
- [ ] `golden: an unknown node (F14) survives a text edit untouched`
- [ ] `property: diff then apply reproduces the after text, at least 1000 runs (P1)`
- [ ] `property: every produced document is valid ADF, at least 1000 runs (P2)`

**Named tests for the edge cases this task covers.** One `it()` per row, title exactly as shown (a title may carry several IDs). The coverage gate (`testing.md`, section 12) enforces every P0 and P1 row whose proof is a test folder.

| Test title | Required behaviour (from `edge-cases.md`) | Proof | Pri |
|---|---|---|---|
| `E-B01 A node type, mark or attribute Redline has never seen` | Preserved untouched. Blocks no op targets are byte-identical. If a node of an unknown kind disappears, `LOST_UNKNOWN` makes the change High | golden | P0 |
| `E-B02 Jira re-saves a description and adds generated attributes (list and table ids, media file …` | `VOLATILE_ATTRS` are dropped before hashing. Two reads, and a read after a no-op `PUT`, give equal tokens. Otherwise the write check falls back to a structural comparison (`normalizedByJira`) | golden | P0 |
| `E-B03 description is null` | Treated as an empty document everywhere. `insert_block_after` with `position` works; tokens are stable | adf | P0 |
| `E-B04 Inline or block media (media, mediaInline, mediaSingle, mediaGroup)` | Preserved. A top-level media block can be targeted only by `blockRef`. Removing one gives `LOST_MEDIA`. Redline never writes attachments | golden | P0 |
| `E-B05 Mentions` | `attrs` (`id`, `text`, `accessLevel`) are preserved. A mention of a deactivated user is still a mention. Removal gives `LOST_MENTIONS` | golden | P0 |
| `E-B06 Tables with header rows, merged cells, several paragraphs in a cell, or 30 rows` | Cell text is editable. Structure and attributes are untouched and the table count is unchanged. Only a whole-table delete removes it | golden | P1 |
| `E-B07 Nested lists, ordered lists with a start number, task and decision lists` | Leaves are addressed by path. A nested list stays inside its `listItem`. `taskItem` and `decisionItem` are leaves, so their text is editable and their state is kept | golden | P1 |
| `E-B08 Containers: panel, blockquote, expand, layout columns, extension and bodied extension` | Text leaves inside are editable. An extension with no text can be targeted only by `blockRef`. Nothing is flattened | golden | P1 |
| `E-B09 Smart links (inlineCard, blockCard, embedCard)` | Preserved and counted as links. Removal gives `LOST_LINKS` | golden | P1 |
| `E-B10 Marks around a replacement` | Adjacent text with equal marks merges. A code block's text has no marks. In Markdown, `code` combines only with `link` | adf | P1 |
| `E-B11 A description near FIELD_MAX_BYTES (190 KB, about 2,000 blocks)` | Read view, proposal, plan, diff and tokens each finish in under 2 seconds in unit tests. The read view stops at `READ_TEXT_BUDGET_CHARS` with `truncated: true`, and anchors still resolve against the full document | adf | P1 |
| `E-B12 ADF validity rules` | No empty text node is ever produced; headings never contain a hard break; every produced document passes the ADF schema check used in tests | property | P0 |
| `E-B13 Status, date and emoji nodes beside replaced text` | They are atoms: untouched and never counted as lost | golden | P1 |

**Done when.** At least 10 fixtures pass by Fri 27 Nov; unknown nodes survive; at least 1,000 property runs of 'diff then apply reproduces the after text' and 'every produced document is valid'.

### P2-S2 · Spikes W5 and W6 (about 5 hours) · **(Rk)** · 5 h

Source: `spikes.md`, section 7. Latest date: Fri 27 Nov. W5 needs the throwaway app deployed to production with the four final scopes and a second Jira site on a different Atlassian account.

**Steps.**

1. [ ] W5: deploy the spike app to production with `read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`; copy the install link (Developer Console, Distribution, Sharing); install it on a second free site as a different account that is a site admin there. Check the panel loads, the `asUser` consent prompt appears (V5: record its wording and what a decline looks like), and a panel button creates an issue as the user with an ADF description, labels and priority. Time it from opening the link to a working panel.
2. [ ] W6: in the spike panel render two paragraphs as a diff with `[- -]` and `[+ +]` markers plus strike and underline; check automatic height (omit `viewportSize`), `view.theme.enable()` in light and dark, Tab and Shift+Tab reach every control, `view.getContext()` returns the issue key and project key in `extension` (V7), `invoke` payloads of 100 KB and 1 MB, `base: './'`, that an external font or image is blocked (CSP), one Atlaskit button, lozenge and tabs (V11), and a `jira:projectSettingsPage` Custom UI module renders (V1).

**Done when.** `spikes/results.md` has W5 and W6 blocks with pass or fail. W5 pass: all three checks work; if `read:jira-user` is the cause, drop it and render 'a colleague' (a contract change: write `data-model.md` first). W6 pass: the diff reads like a redline and is keyboard-operable; otherwise use in-house components.

---

## 2. Real-world engineering concerns

| Concern | Mechanism | Proof |
|---|---|---|
| Determinism | No clock, randomness or network in `src/core` (invariant I4, ESLint bans) | Lint passes; property tests use `fast-check` seeds that are printed on failure |
| Never lose what we do not understand | Unknown nodes, marks and attributes pass through; normalization is for hashing only (I3) | `golden: an unknown node (F14) survives ...`; property P3 |
| Bounded work and memory | `MAX_OPS`, `MAX_FIND_CHARS`, `MAX_REPLACE_CHARS`, `MAX_MARKDOWN_CHARS`, `FIELD_MAX_BYTES`; block diff linear, word diff only in changed pairs | A 200 KB fixture diffs in well under a second in `diff.test.ts` |
| Fail closed on ambiguity | `ANCHOR_AMBIGUOUS` and `ANCHOR_NOT_FOUND` with hints; no guessing (I6) | The E-A01 to E-A06 rows below |
| Hostile input | `UNSUPPORTED_MARKDOWN` for unsafe link protocols and HTML; no rendering of HTML anywhere | `markdown: a javascript: link ...` test |
| No logging of content | The engine has no logger; errors carry short `line` and `context` fields only | Review in each pull request |

---

## 3. Definition of done

- [x] `cd app && npm run typecheck && npm run lint && npm test -- --coverage` all pass and coverage thresholds hold for `src/core`.
- [x] `grep -rn "@forge" app/src/core` prints nothing.
- [x] At least 10 of 14 fixtures pass all eight golden checks; `F14` (unknown node) passes.
- [x] Property tests print at least 1,000 runs for P1 and P2.
- [x] Every P0 and P1 edge-case ID in groups A and B appears in a test title: `grep -rhoE "E-[AB][0-9]{2}" app/test | sort -u` lists them.
- [x] `spikes/results.md` has W3, W5 and W6 blocks (or the late-spike dates from `spikes.md`, section 11, are written).
- [ ] Tag `phase-2-done` exists on `development`.

---

## 4. Risks and blockers

| Risk | Likelihood and sign | Mitigation | Fallback |
|---|---|---|---|
| Real documents expose a node or mark the spec did not list | Likely with `F13` and `F14` | Keep it as an unknown node, add it to `KNOWN_NODES` only if hashing needs it, and write the finding in `docs/CHANGES.md` | Leave it unknown; I3 protects it |
| Word-level merge produces odd results | Moderate; shows in `threeWayWords` tests | Fall back to block-level conflict when `node-diff3` returns more than one conflict region | Report `conflict` for the op; the partial merge handles the rest |
| Volatile attributes are missed | Moderate; tokens change after a no-op read | Extend `VOLATILE_ATTRS` from the W4 diff and add a golden case | Compare with the volatile attributes stripped everywhere |
| Spikes W3, W5 or W6 slip | Moderate; the 8 spike hours are on top of 12 task hours in four days | Use the latest dates in `spikes.md`, section 11 | If more than three spikes are open on Wed 25 Nov, select Lite now (`roadmap.md`, section 3) |
| Slice A takes more than 1.3 times its 15 hours | Watch at Fri 27 Nov | Record hours per task in each pull request description | Select Lite at G2 (Tue 1 Dec) |

---

## 5. Time budget

- **Hours:** 12 task hours (Full and Lite) plus 8 spike hours. **Days:** Tue 24 – Fri 27 Nov. **Share of the time box:** 13 % of task hours.
- **If it runs long (1.5 rule):** cut first `F12` to `F14` snapshots (keep `F14`'s survival check), then P5 to P8 property variants beyond P1, P2, P3, P6, P9. Then move W1 and W2 to after M1 (they change claims, not code).
- **Never cut:** the untouched-block invariant tests (I1), the unknown-node survival test, the ambiguity and not-found errors with `details`, the `W3` asApp check (it decides whether the safety net exists).

---

## 6. Handoff

**The next phase can assume:**

- `app/src/core/adf/*` exports every function named in `project-structure.md`, section 2.1, with the signatures `resolveOp`, `applyResolved`, `markdownToAdf`, `diffFields`, `preserveReport`, `assessRisk`, `derivePatches`, `planRevert`, `threeWayWords`, `readViewOf`, `tokenOf`.
- The golden fixtures are in `app/test/fixtures/adf/` and the property suite runs in CI.
- `VOLATILE_ATTRS` is final; the W3 results tell phase 5 whether events are reliable and phase 3 whether `asApp` can read.
- `spikes/results.md` shows W5 and W6 outcomes, which phase 4 relies on (consent wording, Custom UI details).

**Commit message pattern:** `type(scope): T-xxx short text` (for example `feat(core): T-A04 anchor resolution`).

**Tag this phase when the definition of done is true:**

```bash
git tag phase-2-done
git push origin main --tags
```

**`docs/CHANGES.md` line to write:** `Fri 27 Nov: slice A done. Fixtures passing: <n> of 14. Slice A actual hours: <h> (estimate 15). W3 <result>, W5 <result>, W6 <result>.`

---

## 7. Assumptions logged

1. Spikes W3, W5 and W6 run inside this phase because their latest dates (Wed 25 Nov and Fri 27 Nov) fall here; they do not block T-A03 to T-A08.
2. Fixtures are copied from `spikes/fixtures/` into `app/test/fixtures/adf/` at the start of T-A03.
3. Coverage is enabled in CI at T-A08, once there is enough `src/core` code for the thresholds to mean something.
4. Where `adf-engine.md` gives a rule only in prose (mark handling in section 6), the implementer writes the rule as a test title first and keeps the most conservative reading if two readings fit.

---

## 8. Spec issues found

None found.
