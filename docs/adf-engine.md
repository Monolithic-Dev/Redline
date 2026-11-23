# Redline · The ADF Engine

**File:** `adf-engine.md` · **Package:** Redline build spec, contract 1.0.0 · **Prepared:** Sat 21 Nov 2026 · **For:** a coding agent (and Rk)

**Context (identical in every file).** Redline is an Atlassian Forge app for Jira Cloud, built for Codegeist 2026 (category: Apps for Software Teams; hard deadline Wed 23 Dec 01:30 IST = Tue 22 Dec 12:00 pm PT). It is *pull requests for Jira work items*: an agent or a person proposes an edit, Redline shows a redline diff, merges it only if nothing changed underneath, as the reviewing person, and undoes it in one click. A safety net flags damage from edits that bypass Redline and offers a restore. The core has no LLM and no egress. Names of statuses, tools, resolvers, error codes and storage keys are fixed by this package (see `data-model.md`). Never rename them.

**Tags.** **[S]** = confirmed on a documentation page I opened on Sat 21 Nov 2026 (links in `architecture.md`, section 3). **[I]** = my inference. **[C]** = a community, README or vendor claim I could not verify. **⚠ V#** = verify before relying on it; see the V-list in `spikes.md`.

**How to read this file.** This is the heart of Redline and the part most likely to go wrong, so it is written as an algorithm spec. Everything here lives in `src/core/adf/` plus `src/core/service/plan.ts`, is pure TypeScript, and is tested with plain Node (`testing.md`). Sections 1–4 define the vocabulary. Sections 5–7 turn ops into content. Sections 8–10 produce the diff, the risk tier and the revert. Sections 11–12 are rebase and verification. Section 13 lists limits, error details and gotchas.

---

## 1. Invariants (every function must preserve these)

| # | Invariant | Enforced by |
|---|---|---|
| I1 | **Untouched-block invariant.** Every top-level block that no applied op targets is canonically identical before and after (`canonicalJson(normalizeNode(b))` equal) | Structural sharing in `applyResolved` plus `assertUntouched()` in the merge path (`PRESERVE_VIOLATION` if it ever fails) |
| I2 | **No whole-document writes.** No function accepts a full description as an edit. The only way to change a description is an op | There is no such function. A code review rule |
| I3 | **Preserve what you do not understand.** Unknown nodes, marks and attributes are never dropped or rewritten. Normalization (stripping volatile attributes) is for hashing and comparison only; the document that is written keeps its original attributes | `normalizeDoc` returns a copy used only by `tokenOf`, `fp8` and comparisons |
| I4 | **Determinism.** Same inputs give the same outputs. No clock, no randomness, no network | ESLint bans in `src/core` |
| I5 | **Sequential ops.** Ops apply in order; each resolves against the content left by the previous one | `planMerge`, `propose` |
| I6 | **Fail closed.** Ambiguity is an error with a hint, never a guess | `resolveOp` |
| I7 | **Idempotent revert.** Reverting twice never double-applies; patches report `already-reverted` | `planRevert` |
| I8 | **Bounded.** A field over 200,000 bytes serialized is refused (`FIELD_TOO_LARGE`) | `propose`, `protectIssue` |

---

## 2. Types

```ts
// core/adf/types.ts and core/types.ts  (pure TypeScript, no Forge imports)
export type FieldName = 'description' | 'summary' | 'labels' | 'priority';
export type RiskTier = 'low' | 'medium' | 'high';
export type RiskReasonCode =
  | 'LOST_MEDIA' | 'LOST_MENTIONS' | 'LOST_LINKS' | 'LOST_TABLES' | 'LOST_UNKNOWN' | 'REMOVED_30PCT' | 'DELETE_BLOCK'
  | 'SUMMARY_CHANGED' | 'MANY_BLOCKS' | 'INSERTED_BLOCK' | 'REMOVED_10PCT';

export interface AdfMark { type: string; attrs?: Record<string, unknown> }
export interface AdfNode {
  type: string; attrs?: Record<string, unknown>; content?: AdfNode[]; marks?: AdfMark[]; text?: string;
}
export interface AdfDoc { type: 'doc'; version: 1; content: AdfNode[] }

/** The only shapes an agent or the panel may send. No op accepts a whole document. */
export type Change =
  | { field: 'description'; op: 'replace_text'; find: string; replace: string; blockRef?: string }
  | { field: 'description'; op: 'insert_block_after'; markdown: string;
      afterText?: string; afterBlockRef?: string; position?: 'start' | 'end' }
  | { field: 'description'; op: 'delete_block'; blockText?: string; blockRef?: string }
  | { field: 'summary'; op: 'set'; value: string }
  | { field: 'summary'; op: 'replace_text'; find: string; replace: string }
  | { field: 'priority'; op: 'set'; value: string }
  | { field: 'labels'; op: 'add' | 'remove'; value: string };

/** The four fields Redline reads and writes. */
export interface FieldSet {
  description: AdfDoc;            // null in Jira is treated as an empty doc
  summary: string;
  labels: string[];               // sorted, unique
  priority: string | null;        // priority name
}
export type Tokens = Partial<Record<FieldName, string>>;   // sha256hex(canonicalJson(...)).slice(0, 32)

export interface Counts { media: number; mentions: number; links: number; tables: number; unknown: number;
                          statuses: number; dates: number; emojis: number }
export interface PreserveReport {
  before: Counts; after: Counts;
  lost: Partial<Counts>;          // only categories where after < before, as positive numbers
  removedPct: number;             // 0..100, one decimal
  attachments?: number;           // informational: attachments on the issue (Redline never touches them)
}

export interface Segment { t: 'eq' | 'del' | 'ins'; s: string }
export interface DiffLine { op: 'eq' | 'del' | 'ins' | 'mod'; before?: string; after?: string;
                            segments?: Segment[]; note?: string }
export type DiffBlock =
  | { kind: 'unchanged'; count: number; preview?: string }
  | { kind: 'changed' | 'inserted' | 'deleted'; blockType: string; blockRef?: string; lines: DiffLine[] };
export interface FieldDiff {
  field: FieldName;
  blocks?: DiffBlock[];                         // description
  before?: string; after?: string; segments?: Segment[];   // summary, priority
  added?: string[]; removed?: string[];         // labels
}

/** Block patches drive both the diff and the revert. ADF is stored as JSON strings (see data-model.md). */
export interface BlockPatch {
  kind: 'replace' | 'insert' | 'delete';
  index: number;                                // index in the BEFORE document (insert: where it went in AFTER)
  beforeFp?: string; afterFp?: string;          // 8-hex fingerprints
  beforeJson?: string; afterJson?: string;      // the block nodes, JSON-serialized
  prevFp: string | null; nextFp: string | null; // fingerprints of the neighbours in the AFTER document
}
export interface Patches {
  description?: BlockPatch[];
  summary?: { before: string; after: string };
  labels?: { added: string[]; removed: string[] };
  priority?: { before: string | null; after: string | null };
}

export interface OpState { index: number; state: 'ready' | 'already-applied' | 'conflict';
                           reason?: string; detail?: string }   // reason is an ErrorCode
```

**Known node types** (`known.ts`). Anything else is `unknown`: counted in the preserve-check, never edited, never dropped.

| Group | Types |
|---|---|
| Top-level or nested blocks | `paragraph`, `heading`, `bulletList`, `orderedList`, `taskList`, `decisionList`, `blockquote`, `codeBlock`, `rule`, `panel`, `table`, `mediaSingle`, `mediaGroup`, `expand`, `layoutSection`, `blockCard`, `embedCard`, `extension`, `bodiedExtension` |
| Structural children | `listItem`, `taskItem`, `decisionItem`, `tableRow`, `tableHeader`, `tableCell`, `nestedExpand`, `layoutColumn`, `media` |
| Inline | `text`, `hardBreak`, `mention`, `emoji`, `inlineCard`, `status`, `date`, `mediaInline`, `inlineExtension`, `placeholder` |

**Known marks:** `strong`, `em`, `code`, `link`, `strike`, `underline`, `textColor`, `backgroundColor`, `subsup`, `annotation`, `alignment`, `indentation`, `breakout`, `border`, `dataConsumer`, `fragment`. The lists are a starting point: the rule is "not in the set means unknown, so leave it alone".

---

## 3. Canonical form, tokens, fingerprints

```ts
canonicalJson(v)   // JSON with object keys sorted recursively, arrays in order, no whitespace; undefined dropped
sha256hex(s)       // node:crypto createHash('sha256').update(s).digest('hex')

normalizeDoc(doc): AdfDoc      // a COPY, for hashing and comparison only
  - strip attrs listed in VOLATILE_ATTRS (start with: localId, occurrenceKey); NEVER strip media id, collection, type
  - drop attrs whose value is null/undefined; drop empty attrs {} and empty marks []
  - sort each node's marks by mark type (then canonicalJson of attrs)
  - merge adjacent text nodes with identical marks; drop empty text nodes
  - ensure version: 1; keep trailing empty paragraphs (do not "clean up")

tokenOf(field, value): string  // sha256hex(canonicalJson(x)).slice(0, 32) where x is
  description: normalizeDoc(doc ?? emptyDoc)      // null and an empty doc hash the same
  summary:     the string
  labels:      the sorted, de-duplicated array
  priority:    the name or null
tokensOf(fieldSet, fields): Tokens

blocksOf(doc): Block[]          // Block = { index, node, type, fp, ref }
  fp  = sha256hex(canonicalJson(normalizeNode(node))).slice(0, 8)
  ref = `b${index}-${fp}`       // the blockRef an agent receives and can send back
parseBlockRef(ref): { index, fp } | null   // regex ^b(\d+)-([0-9a-f]{8})$
```

**`VOLATILE_ATTRS` is discovered, not guessed.** Spike W4 reads an unchanged issue twice and also reads it after a no-op `PUT`; every attribute that differs between those reads joins the list. A golden test (`read twice → tokens equal`) guards it.

**What a token promises.** Two reads of the same content give the same token; any content change gives a different one with overwhelming probability; unrelated fields do not affect it (that is why Redline does not use Jira's `updated` timestamp for conflict checks).

---

## 4. Leaves, runs, plain text, display lines

A **leaf** is a text block: `paragraph`, `heading`, `codeBlock`, `taskItem`, `decisionItem`. Lists, tables, panels, quotes and expands are containers that hold leaves. `leavesOf(topBlock)` returns each leaf with a `path` (child indices from the top block) and the leaf node.

A **run** is one child of a leaf with its offsets in the leaf's plain text:

| Child | Run kind | Token text in plain text |
|---|---|---|
| `text` | `text` (can be split) | its `text` |
| `mention` | atom | `attrs.text`, else `@${attrs.id}` |
| `emoji` | atom | `attrs.text`, else `:${attrs.shortName}:` |
| `inlineCard` | atom | `[card:${attrs.url}]` |
| `status` | atom | `[status:${attrs.text}]` |
| `date` | atom | `[date:${YYYY-MM-DD}]` (from the millisecond timestamp, UTC) |
| `mediaInline` | atom | `[file]` |
| `inlineExtension` | atom | `[extension:${attrs.extensionKey}]` |
| `hardBreak` | atom | `\n` |
| anything else inline | atom | `[unsupported:${type}]` |

`plainOf(leaf)` is the concatenation of the run texts, with `U+00A0` mapped to a normal space one for one (offsets stay valid). Atoms are **indivisible**: a match may not touch one (`SPANS_INLINE_NODE`).

**Display lines** (`displayLines(topBlock): string[]`) are what the diff compares and the panel shows. One line per leaf, rich text for marks:

| Block | Line format |
|---|---|
| paragraph | `richOf(leaf)` |
| heading | `#` repeated `attrs.level` times, a space, then rich text |
| bulletList, orderedList | two spaces per nesting level, then `- ` or `n. ` (n from `attrs.order`), then rich text |
| taskList | `[ ] ` or `[x] ` then rich text |
| blockquote | `> ` then rich text |
| codeBlock | `code> ` then each code line |
| panel | `[panel:${panelType}]` once, then each leaf prefixed `│ ` |
| table | **one line per row**: `\| cell \| cell \|` where a cell is its leaves joined with ` / ` |
| rule | `---` |
| mediaSingle, mediaGroup | `[image]` per `media` child (`[file]` if it is not an image) |
| expand | `[expand: ${title}]` then its leaves |
| unknown type | `[unsupported:${type}]` |

`richOf(leaf)` renders marks as `**strong**`, `_em_`, `` `code` ``, `~~strike~~`, `[text](href)`; other marks are ignored. If two blocks differ by fingerprint but have identical display lines, the diff shows one line with the note *Formatting or attributes changed*.

**Read view** (`readViewOf(doc, budgetChars)`) is what `read_issue_for_edit` returns for the description: for each top-level block `{ ref, type, level?, lines, rows? }` where `lines` are the **plain texts** of its leaves (no prefixes, so an agent can copy them into `find`) and `rows` (tables only) are the cells' texts per row. Blocks are added in order until the total number of characters would exceed `READ_TEXT_BUDGET_CHARS`; then `truncated: true`.

---

## 5. Anchor resolution

`resolveOp(state: FieldSet, change: Change, opIndex: number): Resolved` throws a `RedlineError`. `Resolved` is:

```ts
type Resolved =
  | { kind: 'text'; top: number; leafPath: number[]; start: number; end: number; replace: string }   // description
  | { kind: 'summary-text'; start: number; end: number; replace: string }
  | { kind: 'insert'; at: number; nodes: AdfNode[] }        // index in the top-level array
  | { kind: 'delete'; top: number }
  | { kind: 'set'; field: 'summary' | 'priority'; value: string }
  | { kind: 'label'; add: boolean; value: string };
```

**Input validation first** (zod, before resolution): lengths per the limits table; `find` is non-empty and `find !== replace`; for `insert_block_after` exactly one of `afterText`, `afterBlockRef`, `position`; for `delete_block` exactly one of `blockText`, `blockRef`; a summary is 1 to 255 characters with no newline; a label matches `^\S{1,255}$`. Failures are `INVALID_INPUT` with `details.issues`.

**Finding text** (`findInLeaves(blocks, needle, restrictToTop?)`):

1. If a `blockRef` is given: parse it, take `top = index`. If the index is out of range or `fp8(blocks[top]) !== fp`, throw `BLOCK_CHANGED` (details: the ref sent and the current ref at that index). Only that block's leaves are searched.
2. For each leaf, `hay = plainOf(leaf)` and `needle` with `U+00A0` mapped to a space. Collect **every** start index with `indexOf(needle, i + 1)` stepping by one, so overlapping matches count as separate matches. Exact, case-sensitive.
3. No match: `ANCHOR_NOT_FOUND` with `details.nearest` = the three leaves with the highest word-overlap score against the needle, each `{ ref, line }` truncated to 120 characters.
4. More than one match: `ANCHOR_AMBIGUOUS` with `details.matches` = up to five `{ ref, context }` (40 characters either side).
5. Exactly one: return `{ top, leafPath, start, end }`.

**Per op.**

| Op | Resolution |
|---|---|
| `replace_text` (description) | `findInLeaves(find)`. Then check atoms: if any atom run's range intersects `[start, end)` (a partial overlap or fully covered), throw `SPANS_INLINE_NODE` with `details.node` (for example `mention`). A match that only touches an atom's edge is fine. Result `{ kind: 'text', …, replace }` |
| `insert_block_after` | `nodes = markdownToAdf(markdown)` (section 7). `afterText`: `findInLeaves`, then `at = top + 1` (the span check is skipped: only the location matters). `afterBlockRef`: verify the fingerprint, `at = index + 1`. `position`: `start` gives 0, `end` gives `blocks.length` |
| `delete_block` | `blockText`: `findInLeaves`, `top`. `blockRef`: verify. Blocks with no text (rule, media) can only be targeted by `blockRef` |
| `replace_text` (summary) | The needle must occur exactly once in the summary; result is `summary-text`; the new summary must still be 1 to 255 characters without a newline |
| `set` | `summary` or `priority`: `{ kind: 'set', … }`. The priority name is validated by Jira at write time, not here |
| `add`, `remove` | `{ kind: 'label', add, value }` |

---

## 6. Applying a resolved op

`applyResolved(state: FieldSet, r: Resolved): FieldSet` returns a new `FieldSet`. The top-level array is shallow-copied; **only the targeted block is cloned** (`structuredClone`), so every other block is the same object (this is how I1 holds by construction).

**Text replacement** (`spliceRuns(leaf, start, end, replacement)`):

```
runs = runsOf(leaf)
out = []; inserted = false
for run in runs:
  if run.end <= start or run.start >= end: out.push(run.node); continue          # untouched; atoms stay as the same objects
  # an overlapping text run (atoms cannot overlap: resolveOp rejected that)
  left  = run.text.slice(0, max(0, start - run.start))
  right = run.text.slice(min(run.len, end - run.start))
  if left:  out.push(textNode(left, run.marks))
  if not inserted and replacement: out.push(textNode(replacement, run.marks)); inserted = true   # marks of the FIRST overlapping run
  elif not inserted: inserted = true
  if right: out.push(textNode(right, run.marks))
leaf.content = mergeAdjacentText(out)           # merge neighbours with equal marks, drop empty text nodes
```

- The replacement takes the marks of the first text run the match touched. If a match spans differently formatted runs, formatting inside the match is simplified; the diff shows it in the rich text, and a lost link counts in the preserve-check (so the change becomes `high`).
- A code block's text carries no marks; `replace` may contain `\n` there.
- A leaf may end up with an empty `content`; that is valid.
- Insert: `top.splice(at, 0, ...nodes)`. Delete: `top.splice(top, 1)`; if the document becomes empty, write `null` as the description (Jira may reject an empty ADF document).
- Summary text: string replace at the offsets. Labels: add if absent, remove if present, keep sorted and unique. Priority and summary `set`: replace the value.

---

## 7. Markdown subset to ADF

`markdownToAdf(md, opIndex)` uses `markdown-it` with `{ html: false, linkify: false, typographer: false, breaks: false }` and maps its tokens. At most 200 top-level blocks and nesting depth 5.

| Markdown | ADF |
|---|---|
| `#` to `######` | `heading` with `attrs.level` |
| paragraph | `paragraph` |
| `-`, `*`, `+` lists | `bulletList` > `listItem` > `paragraph` (a nested list is the next child of the `listItem`) |
| `1.` lists | `orderedList` (`attrs.order` = start) > `listItem` |
| `>` quote | `blockquote` > paragraphs |
| fenced or indented code | `codeBlock` (`attrs.language` if given), one text node, no trailing newline |
| `---` | `rule` |
| `**x**` | text with mark `strong` |
| `*x*`, `_x_` | mark `em` |
| `` `x` `` | mark `code` (if combined with other marks, keep `code` and `link` only: ADF restricts `code`) |
| `~~x~~` | mark `strike` |
| `[t](url)`, `<url>` | mark `link` with `attrs.href`; only `http`, `https`, `mailto` |
| soft line break, hard break | `hardBreak` |
| `@name`, `#123` | literal text. Redline never creates mentions or issue links |
| **Rejected** | tables, images, raw HTML, footnotes, reference-style links, a link with another protocol, nesting deeper than 5: `UNSUPPORTED_MARKDOWN` with `details.construct` (`table`, `image`, `html`, `unsafe_url`, `too_deep`, …). A task list (`- [ ] x`) is not recognised and stays as literal text |

Empty text nodes are dropped. The converter never produces an unknown node type.

---

## 8. The diff

`diffFields(before: FieldSet, after: FieldSet): FieldDiff[]` returns only the fields that changed.

**Description.**

1. `A = blocksOf(before.description)`, `B = blocksOf(after.description)`.
2. `diffArrays(A.map(b => b.fp), B.map(b => b.fp))` from `diff` gives common runs, removals and additions.
3. A removal immediately followed by an addition is paired one to one in order (the leftover side becomes `deleted` or `inserted`). Each pair is a `changed` block.
4. For a `changed` pair, compare `displayLines(a)` with `displayLines(b)` using `diffArrays` on lines. Within the result, a removed line paired in order with an added line becomes a `mod` line whose `segments` come from `diffWordsWithSpace` (segments typed `eq`, `del`, `ins`). A leftover removed line is `del`, a leftover added line is `ins`. Runs of more than three unchanged (`eq`) lines collapse into one `eq` line with `note: "… n unchanged lines"`.
5. If fingerprints differ but the display lines are identical, emit one `mod` line with `note: "Formatting or attributes changed"`.
6. Runs of common blocks collapse into `{ kind: 'unchanged', count, preview }` where `preview` is the first 60 characters of the first collapsed block.

**Other fields.** Summary: `before`, `after` and word-level `segments`. Priority: `before`, `after`. Labels: `added` and `removed` arrays.

**Text markers.** The panel prints deletions as `[-text-]` with strikethrough and insertions as `[+text+]` with underline, so colour is never the only signal.

---

## 9. Preserve-check and risk

`countNodes(doc): Counts` walks the tree:

| Count | What it counts |
|---|---|
| `media` | `media` nodes plus `mediaInline` |
| `mentions` | `mention` |
| `links` | text nodes carrying a `link` mark (after merging equal neighbours) plus `inlineCard`, `blockCard`, `embedCard` |
| `tables` | `table` |
| `unknown` | nodes whose type is not in the known set |
| `statuses`, `dates`, `emojis` | the matching inline nodes (informational) |

`preserveReport(before, after)` returns `before`, `after` and `lost` (a category appears only if `after < before`). **`removedPct`** is the share of the *before* text that no longer exists: for each deleted block its whole plain-text length; for each changed block the total length of `del` segments in a word diff of its leaves' plain texts; inserted blocks add nothing; divided by the total plain-text length of the before description; rounded to one decimal; 0 when there was no text. The report also carries `attachments` (informational, from the issue; Redline never writes attachments, which spike W4 confirms).

**Risk** (`assessRisk`) is a pure function of the preserve report, the applied ops, the number of top-level blocks touched (changed + inserted + deleted in the block diff), the number of inserted blocks and whether the summary changed:

| Tier | Triggers (reason codes) | Policy |
|---|---|---|
| **High** | `LOST_MEDIA`, `LOST_MENTIONS`, `LOST_LINKS`, `LOST_TABLES` or `LOST_UNKNOWN` (that category has fewer nodes after than before); `REMOVED_30PCT` (at least 30% of the field's text removed); `DELETE_BLOCK` (any `delete_block`) | Never auto-merged |
| **Medium** | `SUMMARY_CHANGED`; `MANY_BLOCKS` (3 or more top-level blocks replaced, inserted or deleted); `INSERTED_BLOCK` (any inserted block); `REMOVED_10PCT` (at least 10% of the text removed) | Needs a person |
| **Low** | Everything else: labels, priority, a typo or a sentence inside at most two blocks | May auto-merge when the project allows it |

Reason codes: `LOST_MEDIA`, `LOST_MENTIONS`, `LOST_LINKS`, `LOST_TABLES`, `LOST_UNKNOWN`, `REMOVED_30PCT`, `DELETE_BLOCK`, `SUMMARY_CHANGED`, `MANY_BLOCKS`, `INSERTED_BLOCK`, `REMOVED_10PCT`. The panel shows them as plain sentences (`ux-flows.md`). Constants: `HIGH_REMOVED_PCT` = 30, `MEDIUM_REMOVED_PCT` = 10, `MEDIUM_BLOCKS_TOUCHED` = 3. Restore records (no ops) use the same rules on what the restore would lose.

---

## 10. Patches and revert

`derivePatches(before, after): Patches` walks the block-level diff of section 8 and records, per changed block, a `BlockPatch`:

| Hunk | Patch |
|---|---|
| changed pair | `{ kind: 'replace', index (in before), beforeFp, afterFp, beforeJson, afterJson, prevFp, nextFp }` |
| inserted block | `{ kind: 'insert', index (in after), afterFp, afterJson, prevFp, nextFp }` |
| deleted block | `{ kind: 'delete', index (in before), beforeFp, beforeJson, prevFp, nextFp }` |

`prevFp` and `nextFp` are the fingerprints of the neighbours **in the after document** around the position (`null` at the ends). Simple fields: `summary: { before, after }`, `labels: { added, removed }`, `priority: { before, after }`.

`planRevert(cur: FieldSet, patches: Patches, resolutions?: Record<string, 'keep-current' | 'force-revert'>): RevertPlan` returns the result `FieldSet`, a state per patch and the result tokens. Resolution keys are `description:{patchIndex}`, `summary`, `priority`. Patches are processed from the last to the first and each current block may be claimed once.

| Patch | Clean case | Fallbacks |
|---|---|---|
| `replace` | A current block has `afterFp`: replace it with the stored `before` block. State `clean` | If a block already has `beforeFp`: `already-reverted`. Otherwise look for **one** unclaimed current block of the same type with word-overlap at least 0.5 to the after text. If it exists and the before, after and candidate blocks are *simple text blocks* (a paragraph or heading whose children are all text with at most one distinct mark set and no atoms), run `threeWayWords(base = after, mine = before, theirs = candidate)` with `node-diff3` on word tokens; a conflict-free merge becomes the candidate's text (one run, the candidate's first marks), state `clean` with note `merged3`. Anything else: `conflict` |
| `insert` | A current block has `afterFp`: delete it. `clean` | No block with that fingerprint and no similar block: `already-reverted`. A similar (edited) block exists: `conflict` |
| `delete` | Re-insert the stored `before` block right after the block with `prevFp` (else right before the block with `nextFp`). `clean` | If a block already has `beforeFp`: `already-reverted`. If neither neighbour exists: insert at `min(index, length)` and mark `approximate` |
| `summary`, `priority` | `cur === after`: set `before`. `clean` | `cur === before`: `already-reverted`. Otherwise `conflict` |
| `labels` | Re-add removed labels and remove added ones. Always `clean` (labels commute) | none |

A `conflict` needs a resolution to run: `keep-current` skips that patch; `force-revert` replaces the candidate block (or inserts the `before` block approximately) regardless. Without a resolution the revert fails with `CONFLICT` and `details.ops` listing the patches. **If the 3-way fallback is not built in time, drop it:** the plan reports `conflict` for those blocks. Revert still works for everything else. This is the first thing to simplify in slice B.

---

## 11. Rebase: `planMerge`

`planMerge(cur: FieldSet, ops: Change[]): MergePlan` re-resolves the proposal's ops against the **current** content (this is the intent-based rebase). It never uses the base content the proposal was written against.

```
state = cur; states = []; applied = []
for i, op in ops:
  try:
    r = resolveOp(state, op, i)
    state = applyResolved(state, r); states[i] = ready; applied.push(i)
  catch RedlineError e:
    if e.code is ANCHOR_NOT_FOUND and looksApplied(state, op)   -> states[i] = already-applied
    elif e.code in [ANCHOR_NOT_FOUND, ANCHOR_AMBIGUOUS, SPANS_INLINE_NODE, BLOCK_CHANGED]
                                                              -> states[i] = conflict(e.code, e.message)
    else rethrow
  # set, add, remove never throw: "set" to the value it already has is already-applied
return { result: state, opStates: states, applied, touchedFields }
```

`looksApplied(state, op)`:

| Op | Already applied when |
|---|---|
| `replace_text` | `find` has no match **and** `replace` occurs in the field at least once (the panel labels it "found the new text, not the old") |
| `insert_block_after` | the anchor resolves and the blocks right after it have the same fingerprints as the blocks the markdown would produce |
| `set` | the current value equals the target |
| `add` | the label is already present |
| `remove` | the label is already absent |
| `delete_block` | never: a missing target is a `conflict` |

- **Conflict** = some op is `conflict`. **Stale** = the current token of a touched field differs from `cs.baseTokens`. Neither is stored.
- **Cascades.** A later op that depended on a conflicting op's text conflicts too. The panel shows each op's state and reason.
- **Partial merge** applies exactly the ops whose state is `ready` and records `skippedOps`. With no `ready` op there is nothing to write: `CONFLICT`, or `ALREADY_APPLIED` when every op is `already-applied`.
- The reviewer's diff is computed from this same `planMerge` result, so what they saw is what merge computes (the tokens prove it).

---

## 12. Verification after a write

`verifyWrite(expected: FieldSet, back: FieldSet, fields: FieldName[]): Verification-part`:

1. For each written field, compare `tokenOf(back)` to `tokenOf(expected)`. All equal: `ok`, not normalized.
2. For the description only: if the tokens differ, compare a **structural signature** of both: `displayLines` of every block plus `countNodes`. Equal means Jira re-serialized the document (for example added attributes): `ok` with `normalizedByJira: true`. Different means `ok: false`, and the panel warns and offers Revert.
3. Labels, priority and summary are compared exactly.

The interleaving check (changelog window) lives in the write protocol (`architecture.md`, section 8), not here.

---

## 13. Limits, error details and gotchas

**Limits.** A serialized field over `FIELD_MAX_BYTES` (200,000 bytes) is refused, and so is a changeset record of that size. At most `MAX_OPS` (50) ops. The block diff is linear in the number of blocks; word diffs run only inside changed pairs, so a 200 KB description stays well inside the 25 s limit [S].

**`details` shapes** (all optional keys; the hint text comes from `ERROR_META`):

| Code | `details` |
|---|---|
| `ANCHOR_NOT_FOUND` | `{ opIndex, anchor, nearest: { ref, line }[] }` |
| `ANCHOR_AMBIGUOUS` | `{ opIndex, matches: { ref, context }[] }` |
| `SPANS_INLINE_NODE` | `{ opIndex, node }` |
| `UNSUPPORTED_MARKDOWN` | `{ opIndex, construct }` |
| `BLOCK_CHANGED` | `{ opIndex, ref, currentRef }` |
| `CONFLICT` | `{ ops: { index, reason, detail }[] }` |
| `INVALID_INPUT` | `{ issues: { path, message }[] }` |
| `STALE_VIEW` | `{ field, expected, actual }` (tokens) |

**Gotchas.**
- Jira returns `description: null` for an empty description. Treat it as an empty document everywhere and write `null` back when the result is empty.
- ADF text nodes may not be empty; headings may not contain `hardBreak`; `codeBlock` text has no marks.
- List items hold paragraphs, and nested lists sit inside the `listItem`. Leaves are addressed by `path`, not by flat index.
- Table cells hold paragraphs, so `replace_text` works inside cells; a table can only be deleted whole (`delete_block`), which is always `high`.
- A top-level `mediaSingle` has no leaves. It can be targeted only by `blockRef`, and it is preserved by default.
- Smart quotes and non-breaking spaces are common in pasted text. Only `U+00A0` is normalized; agents must copy quotes exactly (the read view gives them verbatim). The `nearest` hint covers the rest.
- Never rebuild a document from its plain text. Always splice runs.
- Fixtures matter more than cleverness: the 10 to 14 golden documents in `testing.md` (table, mentions, media, panel, code, nested lists, an unknown node, status and date) are the specification in executable form.
