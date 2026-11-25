import { diffArrays, diffWordsWithSpace } from 'diff';
import type { AdfDoc, AdfNode, Counts, PreserveReport } from '../types.js';
import { blocksOf } from './blocks.js';
import { KNOWN_NODES } from './known.js';
import { leavesOf, plainOf } from './plain.js';

export function countNodes(doc: AdfDoc | null | undefined): Counts {
  const counts: Counts = {
    media: 0,
    mentions: 0,
    links: 0,
    tables: 0,
    unknown: 0,
    statuses: 0,
    dates: 0,
    emojis: 0,
  };

  if (!doc || !doc.content || !Array.isArray(doc.content)) {
    return counts;
  }

  function walk(node: AdfNode) {
    if (!KNOWN_NODES.has(node.type)) {
      counts.unknown++;
    }

    switch (node.type) {
      case 'media':
      case 'mediaInline':
        counts.media++;
        break;
      case 'mention':
        counts.mentions++;
        break;
      case 'table':
        counts.tables++;
        break;
      case 'inlineCard':
      case 'blockCard':
      case 'embedCard':
        counts.links++;
        break;
      case 'status':
        counts.statuses++;
        break;
      case 'date':
        counts.dates++;
        break;
      case 'emoji':
        counts.emojis++;
        break;
    }

    if (node.marks && Array.isArray(node.marks)) {
      for (const m of node.marks) {
        if (m.type === 'link') {
          counts.links++;
        }
      }
    }

    if (node.content && Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
    }
  }

  for (const block of doc.content) {
    walk(block);
  }

  return counts;
}

export function computeRemovedPct(
  before: AdfDoc | null | undefined,
  after: AdfDoc | null | undefined
): number {
  const aBlocks = blocksOf(before);
  const bBlocks = blocksOf(after);

  let totalBeforeChars = 0;
  for (const b of aBlocks) {
    const leaves = leavesOf(b.node);
    for (const l of leaves) {
      totalBeforeChars += plainOf(l.leaf).length;
    }
  }

  if (totalBeforeChars === 0) return 0;

  const blockDiff = diffArrays(
    aBlocks.map((b) => b.fp),
    bBlocks.map((b) => b.fp)
  );

  let removedChars = 0;
  let aIdx = 0;
  let bIdx = 0;

  for (let i = 0; i < blockDiff.length; i++) {
    const part = blockDiff[i];
    if (!part) continue;

    if (!part.added && !part.removed) {
      aIdx += part.count ?? 0;
      bIdx += part.count ?? 0;
    } else if (part.removed) {
      const nextPart = blockDiff[i + 1];
      if (nextPart && nextPart.added) {
        // Paired changed blocks
        const count = Math.min(part.count ?? 0, nextPart.count ?? 0);
        for (let j = 0; j < count; j++) {
          const oldBlock = aBlocks[aIdx + j];
          const newBlock = bBlocks[bIdx + j];
          if (!oldBlock || !newBlock) continue;

          const oldText = leavesOf(oldBlock.node).map((l) => plainOf(l.leaf)).join('\n');
          const newText = leavesOf(newBlock.node).map((l) => plainOf(l.leaf)).join('\n');
          const wordDiff = diffWordsWithSpace(oldText, newText);

          for (const w of wordDiff) {
            if (w.removed) {
              removedChars += w.value.length;
            }
          }
        }

        // Leftover removals
        if ((part.count ?? 0) > count) {
          for (let j = count; j < (part.count ?? 0); j++) {
            const blk = aBlocks[aIdx + j];
            if (!blk) continue;
            for (const l of leavesOf(blk.node)) {
              removedChars += plainOf(l.leaf).length;
            }
          }
        }

        aIdx += part.count ?? 0;
        bIdx += nextPart.count ?? 0;
        i++;
      } else {
        // Deleted blocks
        const count = part.count ?? 0;
        for (let j = 0; j < count; j++) {
          const blk = aBlocks[aIdx + j];
          if (!blk) continue;
          for (const l of leavesOf(blk.node)) {
            removedChars += plainOf(l.leaf).length;
          }
        }
        aIdx += count;
      }
    } else if (part.added) {
      bIdx += part.count ?? 0;
    }
  }

  const pct = (removedChars / totalBeforeChars) * 100;
  return Math.round(pct * 10) / 10;
}

export function preserveReport(
  before: AdfDoc | null | undefined,
  after: AdfDoc | null | undefined,
  attachments?: number
): PreserveReport {
  const beforeCounts = countNodes(before);
  const afterCounts = countNodes(after);

  const lost: Partial<Counts> = {};
  for (const key of Object.keys(beforeCounts) as Array<keyof Counts>) {
    if (afterCounts[key] < beforeCounts[key]) {
      lost[key] = beforeCounts[key] - afterCounts[key];
    }
  }

  const removedPct = computeRemovedPct(before, after);

  return {
    before: beforeCounts,
    after: afterCounts,
    lost,
    removedPct,
    ...(attachments !== undefined ? { attachments } : {}),
  };
}
