import { READ_TEXT_BUDGET_CHARS } from '../limits.js';
import type { AdfDoc } from '../types.js';
import { blocksOf } from './blocks.js';
import { leavesOf, plainOf } from './plain.js';

export interface ReadViewBlock {
  ref: string;
  type: string;
  level?: number;
  lines: string[];
  rows?: string[][];
}

export interface ReadViewResult {
  blocks: ReadViewBlock[];
  truncated?: boolean;
}

export function readViewOf(
  doc: AdfDoc | null | undefined,
  budgetChars = READ_TEXT_BUDGET_CHARS
): ReadViewResult {
  const blocks = blocksOf(doc);
  const resultBlocks: ReadViewBlock[] = [];
  let totalChars = 0;
  let truncated = false;

  for (const b of blocks) {
    const leaves = leavesOf(b.node);
    const plainLines = leaves.map((l) => plainOf(l.leaf));

    let rows: string[][] | undefined;
    if (b.type === 'table' && b.node.content) {
      rows = [];
      for (const rowNode of b.node.content) {
        if (rowNode.type === 'tableRow' && rowNode.content) {
          const cells = rowNode.content.map((cell) => {
            const cellLeaves = leavesOf(cell);
            return cellLeaves.map((l) => plainOf(l.leaf)).join(' / ');
          });
          rows.push(cells);
        }
      }
    }

    const blockChars = plainLines.reduce((acc, line) => acc + line.length, 0);

    if (totalChars + blockChars > budgetChars && resultBlocks.length > 0) {
      truncated = true;
      break;
    }

    totalChars += blockChars;

    const readBlock: ReadViewBlock = {
      ref: b.ref,
      type: b.type,
      lines: plainLines,
      ...(b.node.attrs?.level !== undefined ? { level: Number(b.node.attrs.level) } : {}),
      ...(rows ? { rows } : {}),
    };

    resultBlocks.push(readBlock);
  }

  return {
    blocks: resultBlocks,
    ...(truncated ? { truncated: true } : {}),
  };
}
