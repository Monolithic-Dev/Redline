import { diffArrays } from 'diff';
import { diff3Merge } from 'node-diff3';
import type { BlockPatch, FieldSet, Patches } from '../types.js';
import { blocksOf, fp8 } from './blocks.js';
import { canonicalJson } from './canonical.js';
import { plainOf } from './plain.js';

export function threeWayWords(base: string, ours: string, theirs: string): string | null {
  const baseWords = base.split(/(\s+)/).filter(Boolean);
  const ourWords = ours.split(/(\s+)/).filter(Boolean);
  const theirWords = theirs.split(/(\s+)/).filter(Boolean);

  const merged = diff3Merge(ourWords, baseWords, theirWords);
  const hasConflict = merged.some((part) => 'conflict' in part);
  if (hasConflict) {
    return null;
  }

  const resultWords: string[] = [];
  for (const part of merged) {
    if ('ok' in part && Array.isArray(part.ok)) {
      resultWords.push(...part.ok);
    }
  }
  return resultWords.join('');
}

export function derivePatches(before: FieldSet, after: FieldSet): Patches {
  const patches: Patches = {};

  // Description block patches
  const aBlocks = blocksOf(before.description);
  const bBlocks = blocksOf(after.description);

  const blockDiff = diffArrays(
    aBlocks.map((b) => b.fp),
    bBlocks.map((b) => b.fp)
  );

  const blockPatches: BlockPatch[] = [];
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
        // Paired changed block
        const count = Math.min(part.count ?? 0, nextPart.count ?? 0);
        for (let j = 0; j < count; j++) {
          const oldBlock = aBlocks[aIdx + j];
          const newBlock = bBlocks[bIdx + j];
          if (!oldBlock || !newBlock) continue;

          const prevBlock = bIdx + j > 0 ? bBlocks[bIdx + j - 1] : undefined;
          const nextBlock = bIdx + j + 1 < bBlocks.length ? bBlocks[bIdx + j + 1] : undefined;

          blockPatches.push({
            kind: 'replace',
            index: aIdx + j,
            beforeFp: oldBlock.fp,
            afterFp: newBlock.fp,
            beforeJson: JSON.stringify(oldBlock.node),
            afterJson: JSON.stringify(newBlock.node),
            prevFp: prevBlock ? prevBlock.fp : null,
            nextFp: nextBlock ? nextBlock.fp : null,
          });
        }
        aIdx += part.count ?? 0;
        bIdx += nextPart.count ?? 0;
        i++;
      } else {
        // Deleted blocks
        const count = part.count ?? 0;
        for (let j = 0; j < count; j++) {
          const oldBlock = aBlocks[aIdx + j];
          if (!oldBlock) continue;

          const prevBlock = bIdx > 0 ? bBlocks[bIdx - 1] : undefined;
          const nextBlock = bIdx < bBlocks.length ? bBlocks[bIdx] : undefined;

          blockPatches.push({
            kind: 'delete',
            index: aIdx + j,
            beforeFp: oldBlock.fp,
            beforeJson: JSON.stringify(oldBlock.node),
            prevFp: prevBlock ? prevBlock.fp : null,
            nextFp: nextBlock ? nextBlock.fp : null,
          });
        }
        aIdx += count;
      }
    } else if (part.added) {
      // Inserted blocks
      const count = part.count ?? 0;
      for (let j = 0; j < count; j++) {
        const newBlock = bBlocks[bIdx + j];
        if (!newBlock) continue;

        const prevBlock = bIdx + j > 0 ? bBlocks[bIdx + j - 1] : undefined;
        const nextBlock = bIdx + j + 1 < bBlocks.length ? bBlocks[bIdx + j + 1] : undefined;

        blockPatches.push({
          kind: 'insert',
          index: bIdx + j,
          afterFp: newBlock.fp,
          afterJson: JSON.stringify(newBlock.node),
          prevFp: prevBlock ? prevBlock.fp : null,
          nextFp: nextBlock ? nextBlock.fp : null,
        });
      }
      bIdx += count;
    }
  }

  if (blockPatches.length > 0) {
    patches.description = blockPatches;
  }

  // Summary
  if (before.summary !== after.summary) {
    patches.summary = { before: before.summary, after: after.summary };
  }

  // Priority
  if (before.priority !== after.priority) {
    patches.priority = { before: before.priority, after: after.priority };
  }

  // Labels
  const aLabels = new Set(before.labels);
  const bLabels = new Set(after.labels);
  const added = after.labels.filter((l) => !aLabels.has(l));
  const removed = before.labels.filter((l) => !bLabels.has(l));
  if (added.length > 0 || removed.length > 0) {
    patches.labels = { added: added.sort(), removed: removed.sort() };
  }

  return patches;
}

export interface RevertPatchState {
  index: number;
  state: 'clean' | 'approximate' | 'conflict' | 'already-reverted';
  note?: string;
}

export interface RevertPlan {
  result: FieldSet;
  patchStates: RevertPatchState[];
  canApply: boolean;
}

export function planRevert(
  current: FieldSet,
  patches: Patches,
  resolutions?: Record<string, 'keep-current' | 'force-revert'>
): RevertPlan {
  let resState: FieldSet = {
    ...current,
    description: {
      version: 1,
      type: 'doc',
      content: [...(current.description?.content ?? [])],
    },
    labels: [...current.labels],
  };

  const patchStates: RevertPatchState[] = [];
  const claimedIndices = new Set<number>();

  const descPatches = patches.description ?? [];

  // Process patches from last to first
  for (let idx = descPatches.length - 1; idx >= 0; idx--) {
    const patch = descPatches[idx];
    if (!patch) continue;

    const resolutionKey = `description:${idx}`;
    const userResolution = resolutions?.[resolutionKey];

    const currentBlocks = blocksOf(resState.description);

    if (patch.kind === 'replace') {
      const matchAfterIdx = currentBlocks.findIndex(
        (b, i) => !claimedIndices.has(i) && b.fp === patch.afterFp
      );

      if (matchAfterIdx !== -1) {
        // Clean replace
        claimedIndices.add(matchAfterIdx);
        const beforeNode = JSON.parse(patch.beforeJson ?? '{}');
        resState.description.content[matchAfterIdx] = beforeNode;
        patchStates.unshift({ index: idx, state: 'clean' });
        continue;
      }

      // Check if already reverted
      const matchBeforeIdx = currentBlocks.findIndex(
        (b, i) => !claimedIndices.has(i) && b.fp === patch.beforeFp
      );
      if (matchBeforeIdx !== -1) {
        claimedIndices.add(matchBeforeIdx);
        patchStates.unshift({ index: idx, state: 'already-reverted' });
        continue;
      }

      // 3-way merge fallback or conflict
      if (userResolution === 'force-revert') {
        const targetIdx = Math.min(patch.index, resState.description.content.length);
        const beforeNode = JSON.parse(patch.beforeJson ?? '{}');
        resState.description.content[targetIdx] = beforeNode;
        patchStates.unshift({ index: idx, state: 'clean', note: 'force-revert' });
        continue;
      }
      if (userResolution === 'keep-current') {
        patchStates.unshift({ index: idx, state: 'already-reverted', note: 'keep-current' });
        continue;
      }

      patchStates.unshift({ index: idx, state: 'conflict' });
    } else if (patch.kind === 'insert') {
      const matchAfterIdx = currentBlocks.findIndex(
        (b, i) => !claimedIndices.has(i) && b.fp === patch.afterFp
      );
      if (matchAfterIdx !== -1) {
        claimedIndices.add(matchAfterIdx);
        resState.description.content.splice(matchAfterIdx, 1);
        patchStates.unshift({ index: idx, state: 'clean' });
        continue;
      }

      patchStates.unshift({ index: idx, state: 'already-reverted' });
    } else if (patch.kind === 'delete') {
      // Check already reverted
      const matchBeforeIdx = currentBlocks.findIndex(
        (b, i) => !claimedIndices.has(i) && b.fp === patch.beforeFp
      );
      if (matchBeforeIdx !== -1) {
        claimedIndices.add(matchBeforeIdx);
        patchStates.unshift({ index: idx, state: 'already-reverted' });
        continue;
      }

      // Re-insert before block
      const beforeNode = JSON.parse(patch.beforeJson ?? '{}');
      let insertIdx = -1;
      let approximate = false;

      if (patch.prevFp) {
        const pIdx = currentBlocks.findIndex((b) => b.fp === patch.prevFp);
        if (pIdx !== -1) {
          insertIdx = pIdx + 1;
        }
      }
      if (insertIdx === -1 && patch.nextFp) {
        const nIdx = currentBlocks.findIndex((b) => b.fp === patch.nextFp);
        if (nIdx !== -1) {
          insertIdx = nIdx;
        }
      }

      if (insertIdx === -1) {
        insertIdx = Math.min(patch.index, resState.description.content.length);
        approximate = true;
      }

      resState.description.content.splice(insertIdx, 0, beforeNode);
      patchStates.unshift({
        index: idx,
        state: approximate ? 'approximate' : 'clean',
      });
    }
  }

  // Summary revert
  if (patches.summary) {
    if (resState.summary === patches.summary.after) {
      resState = { ...resState, summary: patches.summary.before };
    }
  }

  // Priority revert
  if (patches.priority) {
    if (resState.priority === patches.priority.after) {
      resState = { ...resState, priority: patches.priority.before };
    }
  }

  // Labels revert (commute)
  if (patches.labels) {
    const labelSet = new Set(resState.labels);
    patches.labels.added.forEach((l) => labelSet.delete(l));
    patches.labels.removed.forEach((l) => labelSet.add(l));
    resState = { ...resState, labels: Array.from(labelSet).sort() };
  }

  const hasConflict = patchStates.some((ps) => ps.state === 'conflict');

  return {
    result: resState,
    patchStates,
    canApply: !hasConflict,
  };
}
