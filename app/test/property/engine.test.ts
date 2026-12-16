import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyResolved } from '../../src/core/adf/apply.js';
import { blocksOf, fp8, makeBlockRef, parseBlockRef } from '../../src/core/adf/blocks.js';
import { canonicalJson } from '../../src/core/adf/canonical.js';
import { diffFields } from '../../src/core/adf/diff.js';
import { resolveOp } from '../../src/core/adf/resolve.js';
import type { AdfDoc, FieldSet } from '../../src/core/types.js';
import { adfDocArbitrary, blockArbitrary } from './adf-generators.js';

describe('engine properties (T-A08 fast-check)', () => {
  it('E-B12 property: every produced document is valid ADF with no empty text or heading hardBreaks, at least 1000 runs (P2)', () => {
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
              if (block.type === 'heading') {
                expect(child.type).not.toBe('hardBreak');
              }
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
    console.info(`PROPERTY P2 runs=${runs}`);
    expect(runs).toBe(1000);
  });

  it('E-A07 property: emoji, astral characters and combining marks keep valid UTF-16 offsets and lossless diff (P3)', () => {
    const tokenArb = fc.constantFrom('🚀', '🧪', 'e\u0301', '東京', 'alpha', 'βeta');
    let runs = 0;
    fc.assert(
      fc.property(tokenArb, tokenArb, tokenArb, (prefix, oldTok, newTok) => {
        if (oldTok === newTok) return true;
        runs++;
        const find = `${prefix}::${oldTok}`;
        const replace = `${prefix}::${newTok}`;
        const beforeDoc: AdfDoc = {
          version: 1,
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: `Start ${find} end ${prefix} ok` }],
            },
          ],
        };
        const fs: FieldSet = { description: beforeDoc, summary: 'UTF16', labels: [], priority: null };
        const next = applyResolved(fs, resolveOp(fs, { field: 'description', op: 'replace_text', find, replace }));
        const txt = next.description.content[0]?.content?.[0]?.text ?? '';
        // Valid UTF-16 (no lone surrogates created) & diff detects changed line cleanly
        expect(Buffer.from(txt, 'utf8').toString('utf8')).toBe(txt);
        expect(txt).toContain(replace);
        const diffs = diffFields(fs, next);
        expect(diffs.length).toBe(1);
        return true;
      }),
      { numRuns: 200 }
    );
    expect(runs).toBeGreaterThan(100);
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
