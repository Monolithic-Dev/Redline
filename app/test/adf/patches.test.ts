import { describe, expect, it } from 'vitest';
import { derivePatches, planRevert, threeWayWords } from '../../src/core/adf/patches.js';
import type { AdfDoc, FieldSet } from '../../src/core/types.js';

describe('patches and three-way merge (T-A07)', () => {
  const docBefore: AdfDoc = {
    version: 1,
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Initial paragraph one.' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Initial paragraph two.' }],
      },
    ],
  };

  const stateBefore: FieldSet = {
    description: docBefore,
    summary: 'Summary Before',
    labels: ['bug'],
    priority: 'Low',
  };

  const docAfter: AdfDoc = {
    version: 1,
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Initial paragraph one edited.' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Initial paragraph two.' }],
      },
    ],
  };

  const stateAfter: FieldSet = {
    description: docAfter,
    summary: 'Summary After',
    labels: ['bug', 'feature'],
    priority: 'High',
  };

  it('derivePatches records block replace, summary, and label diffs', () => {
    const patches = derivePatches(stateBefore, stateAfter);
    expect(patches.description?.length).toBe(1);
    expect(patches.description?.[0]?.kind).toBe('replace');
    expect(patches.summary?.before).toBe('Summary Before');
    expect(patches.summary?.after).toBe('Summary After');
    expect(patches.labels?.added).toEqual(['feature']);
  });

  it('planRevert reverts cleanly when nothing changed on top', () => {
    const patches = derivePatches(stateBefore, stateAfter);
    const plan = planRevert(stateAfter, patches);
    expect(plan.canApply).toBe(true);
    expect(plan.patchStates[0]?.state).toBe('clean');
    expect(plan.result.summary).toBe('Summary Before');
    expect(plan.result.labels).toEqual(['bug']);
  });

  it('E-D04 The block moved or its neighbours changed', () => {
    // A deleted block re-inserted when neighbours are missing is marked Approximate
    const deletePatch = {
      description: [
        {
          kind: 'delete' as const,
          index: 0,
          beforeFp: 'fp123456',
          beforeJson: JSON.stringify({ type: 'paragraph', content: [{ type: 'text', text: 'Restored' }] }),
          prevFp: 'missing_prev',
          nextFp: 'missing_next',
        },
      ],
    };

    const emptyState: FieldSet = {
      ...stateBefore,
      description: { version: 1, type: 'doc', content: [] },
    };

    const plan = planRevert(emptyState, deletePatch);
    expect(plan.patchStates[0]?.state).toBe('approximate');
  });

  it('E-D05 Someone already restored the old text by hand', () => {
    const patches = derivePatches(stateBefore, stateAfter);
    // Already in before state
    const plan = planRevert(stateBefore, patches);
    expect(plan.patchStates[0]?.state).toBe('already-reverted');
  });

  it('threeWayWords: merges clean edits, reports conflict on collision', () => {
    const base = 'The quick brown fox jumps';
    const ours = 'The very quick brown fox jumps';
    const theirs = 'The quick brown fox leaps';

    const merged = threeWayWords(base, ours, theirs);
    expect(merged).toBe('The very quick brown fox leaps');

    // Conflicting edit to the exact same word
    const confOurs = 'The fast brown fox jumps';
    const confTheirs = 'The slow brown fox jumps';
    const conflictRes = threeWayWords(base, confOurs, confTheirs);
    expect(conflictRes).toBeNull();
  });
});
