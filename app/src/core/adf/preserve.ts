import type { AdfDoc, AdfNode, Counts, PreserveReport } from '../types.js';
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

  // Calculate removedPct
  let totalBeforeChars = 0;
  if (before && before.content) {
    for (const b of before.content) {
      const leaves = leavesOf(b);
      for (const l of leaves) {
        totalBeforeChars += plainOf(l.leaf).length;
      }
    }
  }

  let totalAfterChars = 0;
  if (after && after.content) {
    for (const b of after.content) {
      const leaves = leavesOf(b);
      for (const l of leaves) {
        totalAfterChars += plainOf(l.leaf).length;
      }
    }
  }

  let removedPct = 0;
  if (totalBeforeChars > 0 && totalAfterChars < totalBeforeChars) {
    const diff = totalBeforeChars - totalAfterChars;
    removedPct = Math.round((diff / totalBeforeChars) * 1000) / 10;
  }

  return {
    before: beforeCounts,
    after: afterCounts,
    lost,
    removedPct,
    ...(attachments !== undefined ? { attachments } : {}),
  };
}
