import { diffArrays, diffWordsWithSpace } from 'diff';
import type { DiffBlock, DiffLine, FieldDiff, FieldName, FieldSet, Segment } from '../types.js';
import { blocksOf } from './blocks.js';
import { displayLines } from './plain.js';

export function diffFields(before: FieldSet, after: FieldSet): FieldDiff[] {
  const result: FieldDiff[] = [];

  // 1. Description Diff
  const aBlocks = blocksOf(before.description);
  const bBlocks = blocksOf(after.description);

  const blockDiff = diffArrays(
    aBlocks.map((b) => b.fp),
    bBlocks.map((b) => b.fp)
  );

  const diffBlocks: DiffBlock[] = [];
  let aIdx = 0;
  let bIdx = 0;

  for (let i = 0; i < blockDiff.length; i++) {
    const part = blockDiff[i];
    if (!part) continue;

    if (!part.added && !part.removed) {
      // Unchanged run
      const count = part.count ?? 0;
      const preview = aBlocks[aIdx] ? displayLines(aBlocks[aIdx]!.node)[0]?.slice(0, 60) : '';
      diffBlocks.push({
        kind: 'unchanged',
        count,
        preview,
      });
      aIdx += count;
      bIdx += count;
    } else if (part.removed) {
      const nextPart = blockDiff[i + 1];
      if (nextPart && nextPart.added) {
        // Paired changed blocks
        const count = Math.min(part.count ?? 0, nextPart.count ?? 0);
        for (let j = 0; j < count; j++) {
          const oldBlock = aBlocks[aIdx + j];
          const newBlock = bBlocks[bIdx + j];
          if (!oldBlock || !newBlock) continue;

          const oldLines = displayLines(oldBlock.node);
          const newLines = displayLines(newBlock.node);

          const linesDiff = diffArrays(oldLines, newLines);
          const diffLines: DiffLine[] = [];

          for (const lp of linesDiff) {
            if (!lp.added && !lp.removed) {
              const unchangedLines = lp.value as string[];
              if (unchangedLines.length > 3) {
                diffLines.push({
                  op: 'eq',
                  before: unchangedLines[0],
                  note: `… ${unchangedLines.length} unchanged lines`,
                });
              } else {
                for (const ul of unchangedLines) {
                  diffLines.push({ op: 'eq', before: ul });
                }
              }
            } else if (lp.removed) {
              for (const rl of lp.value as string[]) {
                diffLines.push({ op: 'del', before: rl });
              }
            } else if (lp.added) {
              for (const al of lp.value as string[]) {
                diffLines.push({ op: 'ins', after: al });
              }
            }
          }

          // Pair adjacent del and ins into mod
          const consolidatedLines: DiffLine[] = [];
          for (let k = 0; k < diffLines.length; k++) {
            const cur = diffLines[k];
            const nxt = diffLines[k + 1];
            if (cur && cur.op === 'del' && nxt && nxt.op === 'ins') {
              const segs = diffWordsWithSpace(cur.before ?? '', nxt.after ?? '');
              const segments: Segment[] = segs.map((s) => ({
                t: s.added ? 'ins' : s.removed ? 'del' : 'eq',
                s: s.value,
              }));
              consolidatedLines.push({
                op: 'mod',
                before: cur.before,
                after: nxt.after,
                segments,
              });
              k++; // skip nxt
            } else if (cur) {
              consolidatedLines.push(cur);
            }
          }

          if (oldBlock.fp !== newBlock.fp && consolidatedLines.length === 0) {
            consolidatedLines.push({
              op: 'mod',
              note: 'Formatting or attributes changed',
            });
          }

          diffBlocks.push({
            kind: 'changed',
            blockType: newBlock.type,
            blockRef: oldBlock.ref,
            lines: consolidatedLines,
          });
        }

        // Leftover removals
        if ((part.count ?? 0) > count) {
          for (let j = count; j < (part.count ?? 0); j++) {
            const blk = aBlocks[aIdx + j];
            if (!blk) continue;
            diffBlocks.push({
              kind: 'deleted',
              blockType: blk.type,
              blockRef: blk.ref,
              lines: displayLines(blk.node).map((l) => ({ op: 'del', before: l })),
            });
          }
        }

        // Leftover additions
        if ((nextPart.count ?? 0) > count) {
          for (let j = count; j < (nextPart.count ?? 0); j++) {
            const blk = bBlocks[bIdx + j];
            if (!blk) continue;
            diffBlocks.push({
              kind: 'inserted',
              blockType: blk.type,
              lines: displayLines(blk.node).map((l) => ({ op: 'ins', after: l })),
            });
          }
        }

        aIdx += part.count ?? 0;
        bIdx += nextPart.count ?? 0;
        i++; // skip nextPart
      } else {
        // Pure removals
        const count = part.count ?? 0;
        for (let j = 0; j < count; j++) {
          const blk = aBlocks[aIdx + j];
          if (!blk) continue;
          diffBlocks.push({
            kind: 'deleted',
            blockType: blk.type,
            blockRef: blk.ref,
            lines: displayLines(blk.node).map((l) => ({ op: 'del', before: l })),
          });
        }
        aIdx += count;
      }
    } else if (part.added) {
      // Pure additions
      const count = part.count ?? 0;
      for (let j = 0; j < count; j++) {
        const blk = bBlocks[bIdx + j];
        if (!blk) continue;
        diffBlocks.push({
          kind: 'inserted',
          blockType: blk.type,
          lines: displayLines(blk.node).map((l) => ({ op: 'ins', after: l })),
        });
      }
      bIdx += count;
    }
  }

  // Only include description if there are changes
  const hasDescChanges = diffBlocks.some((b) => b.kind !== 'unchanged');
  if (hasDescChanges) {
    result.push({
      field: 'description',
      blocks: diffBlocks,
    });
  }

  // 2. Summary Diff
  if (before.summary !== after.summary) {
    const segs = diffWordsWithSpace(before.summary, after.summary);
    const segments: Segment[] = segs.map((s) => ({
      t: s.added ? 'ins' : s.removed ? 'del' : 'eq',
      s: s.value,
    }));
    result.push({
      field: 'summary',
      before: before.summary,
      after: after.summary,
      segments,
    });
  }

  // 3. Labels Diff
  const aLabels = new Set(before.labels);
  const bLabels = new Set(after.labels);
  const added = after.labels.filter((l) => !aLabels.has(l));
  const removed = before.labels.filter((l) => !bLabels.has(l));
  if (added.length > 0 || removed.length > 0) {
    result.push({
      field: 'labels',
      added: added.sort(),
      removed: removed.sort(),
    });
  }

  // 4. Priority Diff
  if (before.priority !== after.priority) {
    result.push({
      field: 'priority',
      before: before.priority ?? undefined,
      after: after.priority ?? undefined,
    });
  }

  return result;
}
