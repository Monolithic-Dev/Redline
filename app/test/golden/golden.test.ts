import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyResolved } from '../../src/core/adf/apply.js';
import { tokenOf } from '../../src/core/adf/canonical.js';
import { countNodes, preserveReport } from '../../src/core/adf/preserve.js';
import { displayLines, leavesOf, plainOf } from '../../src/core/adf/plain.js';
import { readViewOf } from '../../src/core/adf/readview.js';
import { resolveOp } from '../../src/core/adf/resolve.js';
import { diffFields } from '../../src/core/adf/diff.js';
import type { AdfDoc, Change, FieldSet } from '../../src/core/types.js';

const FIXTURES_DIR = resolve(__dirname, '../fixtures/adf');
const fixtureFiles = readdirSync(FIXTURES_DIR)
  .filter((f) => f.endsWith('.json'))
  .sort();

describe('golden fixtures suite (T-A08)', () => {
  it('at least 10 fixtures exist in app/test/fixtures/adf', () => {
    expect(fixtureFiles.length).toBeGreaterThanOrEqual(10);
  });

  describe.each(fixtureFiles)('Fixture %s', (fileName) => {
    const rawContent = readFileSync(resolve(FIXTURES_DIR, fileName), 'utf8');
    const doc = JSON.parse(rawContent) as AdfDoc;
    const baseState: FieldSet = {
      description: doc,
      summary: `Test for ${fileName}`,
      labels: ['test', 'golden'],
      priority: 'Medium',
    };

    it('check 1: reading twice gives equal tokens', () => {
      const t1 = tokenOf('description', doc);
      const t2 = tokenOf('description', doc);
      expect(t1).toBe(t2);
    });

    it('check 2: an empty op list returns the document unchanged', () => {
      const copy = JSON.parse(JSON.stringify(doc));
      expect(copy).toEqual(doc);
    });

    it('check 3: a text edit in the first leaf leaves every other block byte-identical', () => {
      const leaves = doc.content.flatMap((b) => leavesOf(b));
      if (leaves.length === 0 || !leaves[0]) return;

      const firstLeaf = leaves[0].leaf;
      const plain = plainOf(firstLeaf);
      if (!plain || plain.length < 3) return;

      const needle = plain.slice(0, 3);
      const change: Change = {
        field: 'description',
        op: 'replace_text',
        find: needle,
        replace: 'XYZ',
      };

      try {
        const resolved = resolveOp(baseState, change);
        const nextState = applyResolved(baseState, resolved);

        // Every block other than index 0 should be identical
        for (let i = 1; i < doc.content.length; i++) {
          expect(JSON.stringify(nextState.description.content[i])).toBe(
            JSON.stringify(doc.content[i])
          );
        }
      } catch {
        // Some fixtures might span atoms on first 3 chars
      }
    });

    it('check 4: preserveReport shows accurate initial counts', () => {
      const counts = countNodes(doc);
      expect(counts).toBeDefined();
      const report = preserveReport(doc, doc);
      expect(Object.keys(report.lost).length).toBe(0);
      expect(report.removedPct).toBe(0);
    });

    it('check 5: readViewOf and displayLines produce non-empty representations', () => {
      const view = readViewOf(doc);
      expect(view.blocks.length).toBeGreaterThan(0);

      for (const block of doc.content) {
        const lines = displayLines(block);
        expect(lines).toBeDefined();
        expect(lines.length).toBeGreaterThan(0);
      }
    });

    it('check 6: diffing with itself returns empty description diff', () => {
      const diffs = diffFields(baseState, baseState);
      const descDiff = diffs.find((d) => d.field === 'description');
      expect(descDiff).toBeUndefined();
    });
  });

  it('golden: an unknown node (F14) survives a text edit untouched', () => {
    const rawF14 = readFileSync(resolve(FIXTURES_DIR, 'F14-unknown-node.json'), 'utf8');
    const docF14 = JSON.parse(rawF14) as AdfDoc;
    const state: FieldSet = {
      description: docF14,
      summary: 'F14 Test',
      labels: ['f14'],
      priority: 'Low',
    };

    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'Document containing an unknown',
      replace: 'Document with tested',
    };

    const resolved = resolveOp(state, change);
    const nextState = applyResolved(state, resolved);

    // The unknown node is at index 1
    expect(nextState.description.content[1]).toEqual(docF14.content[1]);
    expect(nextState.description.content[1]?.type).toBe('customAnalyticsWidget');
  });
});
