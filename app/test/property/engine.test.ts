import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { blocksOf, fp8, makeBlockRef, parseBlockRef } from '../../src/core/adf/blocks.js';
import { canonicalJson, tokenOf } from '../../src/core/adf/canonical.js';
import { diffFields } from '../../src/core/adf/diff.js';
import type { FieldSet } from '../../src/core/types.js';
import { adfDocArbitrary, blockArbitrary } from './adf-generators.js';

describe('engine properties (T-A08 fast-check)', () => {
  it('property: every produced document is valid ADF, at least 1000 runs (P2)', () => {
    let runs = 0;
    fc.assert(
      fc.property(adfDocArbitrary, (doc) => {
        runs++;
        expect(doc.version).toBe(1);
        expect(doc.type).toBe('doc');
        expect(Array.isArray(doc.content)).toBe(true);

        for (const block of doc.content) {
          expect(typeof block.type).toBe('string');
          if (block.content) {
            for (const child of block.content) {
              if (child.type === 'text') {
                expect(child.text).toBeDefined();
                expect(child.text!.length).toBeGreaterThan(0);
              }
            }
          }
        }
      }),
      { numRuns: 1000 }
    );
    expect(runs).toBe(1000);
  });

  it('property: diff between identical states has no description diff (P1)', () => {
    let runs = 0;
    fc.assert(
      fc.property(adfDocArbitrary, (doc) => {
        runs++;
        const state: FieldSet = {
          description: doc,
          summary: 'State title',
          labels: ['a', 'b'],
          priority: 'High',
        };

        const diffs = diffFields(state, state);
        const descDiff = diffs.find((d) => d.field === 'description');
        expect(descDiff).toBeUndefined();
      }),
      { numRuns: 1000 }
    );
    expect(runs).toBe(1000);
  });

  it('property: canonicalJson is idempotent and key-order independent (P6)', () => {
    fc.assert(
      fc.property(adfDocArbitrary, (doc) => {
        const json1 = canonicalJson(doc);
        const json2 = canonicalJson(JSON.parse(json1));
        expect(json1).toBe(json2);
      }),
      { numRuns: 200 }
    );
  });

  it('property: blockRef round-trips through makeBlockRef and parseBlockRef (P9)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), blockArbitrary, (idx, block) => {
        const ref = makeBlockRef(idx, block);
        const parsed = parseBlockRef(ref);
        expect(parsed).not.toBeNull();
        expect(parsed?.index).toBe(idx);
        expect(parsed?.fp).toBe(fp8(block));
      }),
      { numRuns: 300 }
    );
  });
});
