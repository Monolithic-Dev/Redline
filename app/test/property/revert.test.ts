import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { tokenOf } from '../../src/core/adf/canonical.js';
import { derivePatches, planRevert } from '../../src/core/adf/patches.js';
import { applyResolved } from '../../src/core/adf/apply.js';
import { resolveOp } from '../../src/core/adf/resolve.js';
import type { AdfDoc, Change, FieldSet } from '../../src/core/types.js';
import { docOf } from '../support/builders.js';

const NUM_RUNS = 1000;

describe('revert properties P4 and P5 (T-B05)', () => {
  it('E-D01 property: merge then revert restores the pre-merge tokens, at least 1000 runs (P4)', () => {
    let runs = 0;

    fc.assert(
      fc.property(
        fc.array(
          fc.array(fc.stringMatching(/^[A-Za-z]{4,9}$/), { minLength: 3, maxLength: 6 }),
          { minLength: 3, maxLength: 10 }
        ),
        fc.integer({ min: 0, max: 9 }),
        fc.stringMatching(/^[A-Za-z]{4,9}$/),
        (blockWords, targetSeed, replacementWord) => {
          runs++;
          const lines = blockWords.map((ws, i) => `B${i} ${ws.join(' ')}`);
          const beforeDoc: AdfDoc = docOf(lines);
          const idx = targetSeed % lines.length;
          const oldWord = blockWords[idx]![1]!;
          const uniqueFind = `B${idx} ${blockWords[idx]![0]} ${oldWord}`;
          const newReplace = `B${idx} ${blockWords[idx]![0]} R${replacementWord}`;

          const beforeFs: FieldSet = {
            description: beforeDoc,
            summary: 'Initial summary',
            labels: ['alpha'],
            priority: 'Medium',
          };

          const op: Change = {
            field: 'description',
            op: 'replace_text',
            find: uniqueFind,
            replace: newReplace,
          };

          const afterFs = applyResolved(beforeFs, resolveOp(beforeFs, op, 0));
          const patches = derivePatches(beforeFs, afterFs);
          const rev = planRevert(afterFs, patches);

          expect(rev.canApply).toBe(true);
          expect(tokenOf('description', rev.result.description)).toBe(
            tokenOf('description', beforeFs.description)
          );
        }
      ),
      { numRuns: NUM_RUNS }
    );

    console.info(`PROPERTY P4 runs=${runs}`);
    expect(runs).toBeGreaterThanOrEqual(NUM_RUNS);
  }, 25000);

  it('E-D02 property: a later edit to a different block survives a revert, at least 1000 runs (P5)', () => {
    let runs = 0;

    fc.assert(
      fc.property(
        fc.array(
          fc.array(fc.stringMatching(/^[A-Za-z]{4,9}$/), { minLength: 3, maxLength: 6 }),
          { minLength: 4, maxLength: 10 }
        ),
        fc.integer({ min: 0, max: 9 }),
        fc.stringMatching(/^[A-Za-z]{4,9}$/),
        fc.stringMatching(/^[A-Za-z]{4,9}$/),
        (blockWords, targetSeed, replA, replB) => {
          runs++;
          const lines = blockWords.map((ws, i) => `L${i} ${ws.join(' ')}`);
          const beforeDoc: AdfDoc = docOf(lines);
          const idxA = targetSeed % lines.length;
          const idxB = (idxA + 1) % lines.length;

          const findA = `L${idxA} ${blockWords[idxA]![0]} ${blockWords[idxA]![1]}`;
          const replaceA = `L${idxA} ${blockWords[idxA]![0]} X${replA}X`;

          const beforeFs: FieldSet = {
            description: beforeDoc,
            summary: 'Initial summary',
            labels: ['alpha'],
            priority: 'Medium',
          };

          const afterFs = applyResolved(
            beforeFs,
            resolveOp(beforeFs, { field: 'description', op: 'replace_text', find: findA, replace: replaceA }, 0)
          );
          const patches = derivePatches(beforeFs, afterFs);

          // Colleague edits a DIFFERENT block (idxB) after merge
          const findB = `L${idxB} ${blockWords[idxB]![0]} ${blockWords[idxB]![1]}`;
          const colleagueText = `L${idxB} ${blockWords[idxB]![0]} Y${replB}Y`;
          const afterColleagueFs = applyResolved(
            afterFs,
            resolveOp(afterFs, { field: 'description', op: 'replace_text', find: findB, replace: colleagueText }, 0)
          );

          const rev = planRevert(afterColleagueFs, patches);
          expect(rev.canApply).toBe(true);
          const finalJson = JSON.stringify(rev.result.description);
          expect(finalJson).toContain(colleagueText);
          expect(finalJson).toContain(findA);
        }
      ),
      { numRuns: NUM_RUNS }
    );

    console.info(`PROPERTY P5 runs=${runs}`);
    expect(runs).toBeGreaterThanOrEqual(NUM_RUNS);
  }, 25000);
});
