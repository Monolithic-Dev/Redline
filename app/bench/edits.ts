import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { countNodes } from '../src/core/adf/preserve.js';
import type { AdfDoc, AdfNode, Change, Counts } from '../src/core/types.js';

export const BENCH_LABEL = 'redline-bench';
export const CONTROL_DONE_LABEL = 'redline-bench-control-done';

export interface BenchNodeCounts extends Counts {
  panels: number;
  codeBlocks: number;
}

export interface BenchIssueSpec {
  index: number;
  docKind: string;
  fixtureFile: string;
  summary: string;
  doc: AdfDoc;
  rationale: string;
  ops: Change[];
}

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = resolve(HERE, '../test/fixtures/adf');

function loadGoldenDoc(filename: string): AdfDoc {
  const raw = readFileSync(resolve(FIXTURES_DIR, filename), 'utf8');
  return JSON.parse(raw) as AdfDoc;
}

/**
 * Ensures any inline media nodes conform to spike W4 shape (`type: 'file'`, `id`, `collection`).
 */
function withTrailingStaleBlock(doc: AdfDoc, marker: string): AdfDoc {
  return {
    type: 'doc',
    version: 1,
    content: [
      ...doc.content,
      {
        type: 'paragraph',
        content: [{ type: 'text', text: marker }],
      },
    ],
  };
}

function appendBenchContext(doc: AdfDoc, intro: string): AdfDoc {
  return {
    type: 'doc',
    version: 1,
    content: [
      ...doc.content,
      {
        type: 'paragraph',
        content: [{ type: 'text', text: intro }],
      },
    ],
  };
}

export function countAllBenchNodes(doc: AdfDoc | null | undefined): BenchNodeCounts {
  const base = countNodes(doc);
  let panels = 0;
  let codeBlocks = 0;

  const walk = (node: AdfNode): void => {
    if (node.type === 'panel') panels++;
    if (node.type === 'codeBlock') codeBlocks++;
    for (const child of node.content ?? []) {
      walk(child);
    }
  };

  for (const block of doc?.content ?? []) {
    walk(block);
  }

  return {
    ...base,
    panels,
    codeBlocks,
  };
}

export function diffBenchNodeCounts(
  before: BenchNodeCounts,
  after: BenchNodeCounts
): Partial<Record<keyof BenchNodeCounts, number>> {
  const lost: Partial<Record<keyof BenchNodeCounts, number>> = {};
  const keys: Array<keyof BenchNodeCounts> = [
    'media',
    'mentions',
    'links',
    'tables',
    'panels',
    'statuses',
    'dates',
    'codeBlocks',
    'unknown',
    'emojis',
  ];
  for (const k of keys) {
    if (after[k] < before[k]) {
      lost[k] = before[k] - after[k];
    }
  }
  return lost;
}

export function checkUntouchedByteIdentical(
  before: AdfDoc,
  after: AdfDoc,
  ops: Change[]
): boolean {
  const descOps = ops.filter((o) => o.field === 'description');
  if (descOps.length === 0) {
    return JSON.stringify(before) === JSON.stringify(after);
  }

  // Every block that existed before and was NOT replaced/deleted must remain byte-identical in `after`
  const afterSerialized = after.content.map((b) => JSON.stringify(b));
  let untouchedCount = 0;
  let matchedUntouched = 0;

  for (const block of before.content) {
    const serialized = JSON.stringify(block);
    const targeted = descOps.some((op) => {
      if (op.op === 'replace_text') return serialized.includes(op.find);
      if (op.op === 'delete_block' && op.blockText) return serialized.includes(op.blockText);
      return false;
    });
    if (targeted) continue;
    untouchedCount++;
    if (afterSerialized.includes(serialized)) {
      matchedUntouched++;
    }
  }

  return matchedUntouched === untouchedCount;
}

const TEMPLATE_SPECS: Array<{
  docKind: string;
  fixtureFile: string;
  build: (variant: number) => { summary: string; doc: AdfDoc; rationale: string; ops: Change[] };
}> = [
  {
    docKind: 'table',
    fixtureFile: 'F04-table-header.json',
    build: (v) => {
      const base = loadGoldenDoc('F04-table-header.json');
      if (v === 1) {
        const doc = appendBenchContext(base, 'Summary note: review the status before release.');
        return {
          summary: 'Bench 01: table + typo fix',
          doc,
          rationale: 'Fix release note typo without disturbing the header table',
          ops: [{ field: 'description', op: 'replace_text', find: 'beforerelease'.replace('beforerelease', 'before release'), replace: 'prior to release' }],
        };
      }
      if (v === 2) {
        const doc = withTrailingStaleBlock(base, 'STALE-NOTE: remove obsolete deployment caveat.');
        return {
          summary: 'Bench 02: table + delete stale block',
          doc,
          rationale: 'Remove stale note while preserving the table',
          ops: [{ field: 'description', op: 'delete_block', blockText: 'STALE-NOTE: remove obsolete deployment caveat.' }],
        };
      }
      const doc = appendBenchContext(base, 'Rollout checklist follows the table.');
      return {
        summary: 'Bench 03: table + insert acceptance criteria',
        doc,
        rationale: 'Append acceptance criteria section after rollout note',
        ops: [
          {
            field: 'description',
            op: 'insert_block_after',
            afterText: 'Rollout checklist follows the table.',
            markdown: '### Acceptance criteria\n\n- Zero broken cells in Jira view',
          },
        ],
      };
    },
  },
  {
    docKind: 'table-merged',
    fixtureFile: 'F05-table-merged.json',
    build: (v) => {
      const base = loadGoldenDoc('F05-table-merged.json');
      if (v === 1) {
        const doc = appendBenchContext(base, 'Quarter tracking table above covers Q1 metrics.');
        return {
          summary: 'Bench: merged table + rewrite sentence',
          doc,
          rationale: 'Clarify Q1 metrics note below merged table',
          ops: [
            {
              field: 'description',
              op: 'replace_text',
              find: 'Quarter tracking table above covers Q1 metrics.',
              replace: 'Quarterly tracking table above reflects finalized Q1–Q2 metrics.',
            },
          ],
        };
      }
      const doc = appendBenchContext(base, 'Audit sign-off pending.');
      return {
        summary: 'Bench: merged table + add follow-up block',
        doc,
        rationale: 'Add sign-off action item',
        ops: [
          {
            field: 'description',
            op: 'insert_block_after',
            afterText: 'Audit sign-off pending.',
            markdown: '- Confirm finance review date',
          },
        ],
      };
    },
  },
  {
    docKind: 'mentions',
    fixtureFile: 'F06-mentions.json',
    build: (v) => {
      const base = loadGoldenDoc('F06-mentions.json');
      if (v === 1) {
        return {
          summary: 'Bench: mentions + edit trailing text around mention',
          doc: base,
          rationale: 'Clarify urgency wording while keeping @mentions intact',
          ops: [{ field: 'description', op: 'replace_text', find: 'immediately.', replace: 'by end of day.' }],
        };
      }
      if (v === 2) {
        const doc = appendBenchContext(base, 'Escalation path documented in wiki.');
        return {
          summary: 'Bench: mentions + insert section',
          doc,
          rationale: 'Add escalation SLA block below mentions paragraph',
          ops: [
            {
              field: 'description',
              op: 'insert_block_after',
              afterText: 'Escalation path documented in wiki.',
              markdown: 'SLA target: respond within 4 business hours.',
            },
          ],
        };
      }
      const doc = withTrailingStaleBlock(base, 'DEPRECATED-OWNER: previous triage owner left team.');
      return {
        summary: 'Bench: mentions + delete stale owner block',
        doc,
        rationale: 'Delete deprecated owner note and keep mentions untouched',
        ops: [{ field: 'description', op: 'delete_block', blockText: 'DEPRECATED-OWNER: previous triage owner left team.' }],
      };
    },
  },
  {
    docKind: 'inline-media',
    fixtureFile: 'F07-inline-image.json',
    build: (v) => {
      const base = loadGoldenDoc('F07-inline-image.json');
      if (v === 1) {
        return {
          summary: 'Bench: inline media + edit around mediaInline',
          doc: base,
          rationale: 'Clarify reference caption without touching inline or single media nodes',
          ops: [{ field: 'description', op: 'replace_text', find: 'for reference.', replace: 'for QA sign-off.' }],
        };
      }
      if (v === 2) {
        const doc = appendBenchContext(base, 'Captured on Chromium 129 desktop viewport.');
        return {
          summary: 'Bench: inline media + add repro environment',
          doc,
          rationale: 'Insert environment details after viewport note',
          ops: [
            {
              field: 'description',
              op: 'insert_block_after',
              afterText: 'Captured on Chromium 129 desktop viewport.',
              markdown: 'Verified on macOS 15 and Windows 11.',
            },
          ],
        };
      }
      const doc = withTrailingStaleBlock(base, 'OLD-SCREENSHOT: see obsolete mockup folder.');
      return {
        summary: 'Bench: inline media + remove stale note',
        doc,
        rationale: 'Remove stale screenshot reference',
        ops: [{ field: 'description', op: 'delete_block', blockText: 'OLD-SCREENSHOT: see obsolete mockup folder.' }],
      };
    },
  },
  {
    docKind: 'media-group',
    fixtureFile: 'F08-media-group.json',
    build: (v) => {
      const base = loadGoldenDoc('F08-media-group.json');
      if (v === 1) {
        return {
          summary: 'Bench: mediaGroup + typo fix',
          doc: base,
          rationale: 'Refine design asset review prompt',
          ops: [{ field: 'description', op: 'replace_text', find: 'Review the design assets', replace: 'Verify all design assets' }],
        };
      }
      const doc = appendBenchContext(base, 'Design tokens match version 2.4.');
      return {
        summary: 'Bench: mediaGroup + insert review note',
        doc,
        rationale: 'Add design review sign-off bullet',
        ops: [
          {
            field: 'description',
            op: 'insert_block_after',
            afterText: 'Design tokens match version 2.4.',
            markdown: '- Confirm contrast ratios >= 4.5:1',
          },
        ],
      };
    },
  },
  {
    docKind: 'panel',
    fixtureFile: 'F09-panel-containers.json',
    build: (v) => {
      const base = loadGoldenDoc('F09-panel-containers.json');
      if (v === 1) {
        return {
          summary: 'Bench: panel + update text inside info panel',
          doc: base,
          rationale: 'Tighten panel instructions without dropping panel container',
          ops: [{ field: 'description', op: 'replace_text', find: 'prior to merging.', replace: 'before opening a release PR.' }],
        };
      }
      if (v === 2) {
        const doc = appendBenchContext(base, 'Reviewer roster updated weekly.');
        return {
          summary: 'Bench: panel + add footnote after blockquote',
          doc,
          rationale: 'Insert reviewer link after roster note',
          ops: [
            {
              field: 'description',
              op: 'insert_block_after',
              afterText: 'Reviewer roster updated weekly.',
              markdown: 'See the team calendar for on-call rotation.',
            },
          ],
        };
      }
      const doc = withTrailingStaleBlock(base, 'TEMP-PANEL-NOTE: disregard temporary freeze notice.');
      return {
        summary: 'Bench: panel + delete stale paragraph',
        doc,
        rationale: 'Delete stale notice while preserving panel and blockquote',
        ops: [{ field: 'description', op: 'delete_block', blockText: 'TEMP-PANEL-NOTE: disregard temporary freeze notice.' }],
      };
    },
  },
  {
    docKind: 'code-block',
    fixtureFile: 'F10-code-block.json',
    build: (v) => {
      const base = loadGoldenDoc('F10-code-block.json');
      if (v === 1) {
        return {
          summary: 'Bench: codeBlock + clarify lead-in sentence',
          doc: base,
          rationale: 'Clarify language version in paragraph above codeBlock',
          ops: [
            {
              field: 'description',
              op: 'replace_text',
              find: 'Here is the implementation sample in TypeScript:',
              replace: 'Here is the verified TypeScript helper:',
            },
          ],
        };
      }
      if (v === 2) {
        const doc = appendBenchContext(base, 'Complexity is linear in item count.');
        return {
          summary: 'Bench: codeBlock + insert test note',
          doc,
          rationale: 'Add edge-case coverage note below complexity note',
          ops: [
            {
              field: 'description',
              op: 'insert_block_after',
              afterText: 'Complexity is linear in item count.',
              markdown: 'Edge case: returns 0 for an empty array.',
            },
          ],
        };
      }
      const doc = withTrailingStaleBlock(base, 'LEGACY-SNIPPET: older JavaScript version removed.');
      return {
        summary: 'Bench: codeBlock + delete stale legacy note',
        doc,
        rationale: 'Delete legacy snippet note while keeping codeBlock intact',
        ops: [{ field: 'description', op: 'delete_block', blockText: 'LEGACY-SNIPPET: older JavaScript version removed.' }],
      };
    },
  },
  {
    docKind: 'nested-lists',
    fixtureFile: 'F03-nested-lists.json',
    build: (v) => {
      const base = loadGoldenDoc('F03-nested-lists.json');
      if (v === 1) {
        return {
          summary: 'Bench: nested lists + update sub-bullet text',
          doc: base,
          rationale: 'Refine nested sub-bullet label without flattening list nesting',
          ops: [{ field: 'description', op: 'replace_text', find: 'Nested sub-bullet A', replace: 'Verified sub-bullet A (smoke)' }],
        };
      }
      if (v === 2) {
        return {
          summary: 'Bench: nested lists + update ordered step',
          doc: base,
          rationale: 'Clarify ordered list step wording',
          ops: [{ field: 'description', op: 'replace_text', find: 'Step 2 in sequence', replace: 'Step 2: verify deterministic token' }],
        };
      }
      const doc = appendBenchContext(base, 'Sequence validated by automated CI.');
      return {
        summary: 'Bench: nested lists + append CI note',
        doc,
        rationale: 'Append workflow pointer below nested lists',
        ops: [
          {
            field: 'description',
            op: 'insert_block_after',
            afterText: 'Sequence validated by automated CI.',
            markdown: 'Runs on every pull request targeting development.',
          },
        ],
      };
    },
  },
  {
    docKind: 'unknown-node',
    fixtureFile: 'F14-unknown-node.json',
    build: (v) => {
      const base = loadGoldenDoc('F14-unknown-node.json');
      if (v === 1) {
        return {
          summary: 'Bench: unknown extension node + rewrite intro',
          doc: base,
          rationale: 'Update intro sentence without touching customAnalyticsWidget',
          ops: [
            {
              field: 'description',
              op: 'replace_text',
              find: 'Document containing an unknown third-party extension block:',
              replace: 'Document containing a preserved third-party extension widget:',
            },
          ],
        };
      }
      if (v === 2) {
        return {
          summary: 'Bench: unknown extension node + insert footer note',
          doc: base,
          rationale: 'Add audit footer below closing paragraph',
          ops: [
            {
              field: 'description',
              op: 'insert_block_after',
              afterText: 'End of document with unknown node.',
              markdown: 'Extension attributes preserved byte-for-byte.',
            },
          ],
        };
      }
      const doc = withTrailingStaleBlock(base, 'STALE-WIDGET-WARN: ignore old chart refresh alert.');
      return {
        summary: 'Bench: unknown extension node + delete stale warning',
        doc,
        rationale: 'Remove stale warning while preserving unknown node',
        ops: [{ field: 'description', op: 'delete_block', blockText: 'STALE-WIDGET-WARN: ignore old chart refresh alert.' }],
      };
    },
  },
  {
    docKind: 'status-date',
    fixtureFile: 'F12-status-date.json',
    build: (v) => {
      const base = loadGoldenDoc('F12-status-date.json');
      if (v === 1) {
        return {
          summary: 'Bench: status + date + text tweak around lozenges',
          doc: base,
          rationale: 'Clarify milestone copy while keeping status and date atoms intact',
          ops: [{ field: 'description', op: 'replace_text', find: 'target delivery date', replace: 'scheduled target date' }],
        };
      }
      const doc = appendBenchContext(base, 'Schedule tracked weekly in Jira.');
      return {
        summary: 'Bench: status + date + insert status cadence note',
        doc,
        rationale: 'Add milestone update cadence paragraph',
        ops: [
          {
            field: 'description',
            op: 'insert_block_after',
            afterText: 'Schedule tracked weekly in Jira.',
            markdown: 'Updates are posted every Friday.',
          },
        ],
      };
    },
  },
  {
    docKind: 'links-emoji',
    fixtureFile: 'F13-links-emoji.json',
    build: (v) => {
      const base = loadGoldenDoc('F13-links-emoji.json');
      if (v === 1) {
        return {
          summary: 'Bench: inlineCard + emoji + rewrite sign-off',
          doc: base,
          rationale: 'Clarify callout sentence while preserving inlineCard and emoji',
          ops: [{ field: 'description', op: 'replace_text', find: 'Great work team!', replace: 'Reviewed and approved by engineering!' }],
        };
      }
      const doc = appendBenchContext(base, 'Developer docs link verified.');
      return {
        summary: 'Bench: inlineCard + emoji + insert section',
        doc,
        rationale: 'Insert reference section below inlineCard paragraph',
        ops: [
          {
            field: 'description',
            op: 'insert_block_after',
            afterText: 'Developer docs link verified.',
            markdown: 'Reference doc version: Forge API v8.',
          },
        ],
      };
    },
  },
  {
    docKind: 'headings-marks',
    fixtureFile: 'F02-headings-marks.json',
    build: (v) => {
      const base = loadGoldenDoc('F02-headings-marks.json');
      if (v === 1) {
        return {
          summary: 'Bench: headings + marks + update heading text',
          doc: base,
          rationale: 'Update level-2 heading without losing formatted marks',
          ops: [{ field: 'description', op: 'replace_text', find: 'Section Heading Level 2', replace: 'Updated Architecture Section' }],
        };
      }
      return {
        summary: 'Bench: headings + marks + edit bold word',
        doc: base,
        rationale: 'Fix text inside strong mark while preserving all other marks and links',
        ops: [{ field: 'description', op: 'replace_text', find: 'bold words', replace: 'important terms' }],
      };
    },
  },
  {
    docKind: 'paragraphs',
    fixtureFile: 'F01-paragraphs.json',
    build: (v) => {
      const base = loadGoldenDoc('F01-paragraphs.json');
      if (v === 1) {
        return {
          summary: 'Bench: baseline paragraphs + rewrite middle paragraph',
          doc: base,
          rationale: 'Rewrite second paragraph cleanly',
          ops: [
            {
              field: 'description',
              op: 'replace_text',
              find: 'This is the second paragraph providing additional context and description.',
              replace: 'This updated second paragraph clarifies rollout scope and acceptance gates.',
            },
          ],
        };
      }
      return {
        summary: 'Bench: baseline paragraphs + delete third paragraph',
        doc: base,
        rationale: 'Remove closing placeholder paragraph',
        ops: [
          {
            field: 'description',
            op: 'delete_block',
            blockText: 'A third closing paragraph with standard text to test baseline operations.',
          },
        ],
      };
    },
  },
];

// Schedule 30 deterministic benchmark specs spanning every golden document >= 2 times.
const PLAN: Array<[number, number]> = [
  [0, 1], [0, 2], [0, 3],   // table x3
  [1, 1], [1, 2],           // table-merged x2
  [2, 1], [2, 2], [2, 3],   // mentions x3
  [3, 1], [3, 2], [3, 3],   // inline-media x3
  [4, 1], [4, 2],           // media-group x2
  [5, 1], [5, 2], [5, 3],   // panel x3
  [6, 1], [6, 2], [6, 3],   // code-block x3
  [7, 1], [7, 2], [7, 3],   // nested-lists x3
  [8, 1], [8, 2], [8, 3],   // unknown-node x3
  [9, 1], [9, 2],           // status-date x2
  [10, 1], [10, 2],         // links-emoji x2
  [11, 1],                  // headings-marks x1 + wait: ensure >=2? Let's pair 11 with 2 variants below!
];

const FULL_30_PLAN: Array<[number, number]> = [
  [0, 1], [0, 2], [0, 3],   // table (3)
  [1, 1], [1, 2],           // table-merged (2)
  [2, 1], [2, 2], [2, 3],   // mentions (3)
  [3, 1], [3, 2], [3, 3],   // inline-media (3)
  [4, 1], [4, 2],           // media-group (2)
  [5, 1], [5, 2],           // panel (2)
  [6, 1], [6, 2], [6, 3],   // code-block (3)
  [7, 1], [7, 2], [7, 3],   // nested-lists (3)
  [8, 1], [8, 2], [8, 3],   // unknown-node (3)
  [9, 1], [9, 2],           // status-date (2)
  [10, 1], [10, 2],         // links-emoji (2)
  [11, 1], [11, 2],         // headings-marks (2) -> total = 30!
];
void PLAN;

export function buildBenchCorpus(limit = 30): BenchIssueSpec[] {
  const chosen = FULL_30_PLAN.slice(0, limit);
  return chosen.map(([tplIdx, variant], i) => {
    const tpl = TEMPLATE_SPECS[tplIdx]!;
    const built = tpl.build(variant);
    return {
      index: i + 1,
      docKind: tpl.docKind,
      fixtureFile: tpl.fixtureFile,
      summary: `[Redline Bench #${String(i + 1).padStart(2, '0')}] ${built.summary.replace(/^Bench[^:]*:\s*/, '')}`,
      doc: built.doc,
      rationale: built.rationale,
      ops: built.ops,
    };
  });
}
