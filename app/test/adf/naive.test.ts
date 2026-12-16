import { describe, expect, it } from 'vitest';
import { applyResolved } from '../../src/core/adf/apply.js';
import { naiveLoss, naiveRoundTrip } from '../../src/core/adf/naive.js';
import { resolveOp } from '../../src/core/adf/resolve.js';
import type { Change, FieldSet } from '../../src/core/types.js';
import { docOf } from '../support/builders.js';
import { loadFixture } from '../support/fixtures.js';

describe('naive round-trip comparison (Feature A)', () => {
  it('naiveLoss reports a table dropped by the text round trip', () => {
    const tableDoc = loadFixture('F04');
    const doc = {
      ...tableDoc,
      content: [
        ...tableDoc.content,
        { type: 'paragraph', content: [{ type: 'text', text: 'Note below the table.' }] },
      ],
    };
    const fs: FieldSet = { description: doc, summary: 'S', labels: [], priority: null };
    const op: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'Note below the table.',
      replace: 'Updated note below the table.',
    };
    const planned = applyResolved(fs, resolveOp(fs, op));

    const naiveAfter = naiveRoundTrip(doc, [op]);
    expect(naiveAfter.content.some((b) => b.type === 'table')).toBe(false);

    const report = naiveLoss(doc, planned.description, [op]);
    expect(report.tables).toBe(1);
    expect(report.totalLost).toBeGreaterThanOrEqual(1);
  });

  it('naiveLoss is zero for a plain paragraph edit', () => {
    const plainDoc = docOf(['First plain paragraph.', 'Second plain paragraph.']);
    const fs: FieldSet = { description: plainDoc, summary: 'S', labels: [], priority: null };
    const op: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'First plain paragraph.',
      replace: 'First revised paragraph.',
    };
    const planned = applyResolved(fs, resolveOp(fs, op));

    const report = naiveLoss(plainDoc, planned.description, [op]);
    expect(report.totalLost).toBe(0);
    expect(report.tables).toBe(0);
    expect(report.media).toBe(0);
    expect(report.mentions).toBe(0);
  });

  it('naiveLoss reports zero when a table was intentionally removed by delete_block', () => {
    const tableDoc = loadFixture('F04');
    const plannedEmpty = docOf([]);
    const op: Change = {
      field: 'description',
      op: 'delete_block',
      blockText: 'Feature Name',
    };
    const report = naiveLoss(tableDoc, plannedEmpty, [op]);
    expect(report.tables).toBe(0);
    expect(report.totalLost).toBe(0);
  });
});
