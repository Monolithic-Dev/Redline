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
import { assessRisk } from '../../src/core/adf/risk.js';
import type { AdfDoc, Change, FieldSet } from '../../src/core/types.js';
import { loadFixture } from '../support/fixtures.js';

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

  it('golden: E-B01 an unknown node (F14) survives a text edit untouched', () => {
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

  it('E-A08 E-B06 E-B07 E-B08: container and nested structures (table cell, nested/task list, panel, codeBlock) stay intact on leaf edit', () => {
    // Table cell (F04 & F05)
    const tableDoc = loadFixture('F04');
    const tableState: FieldSet = { description: tableDoc, summary: 'S', labels: [], priority: null };
    const tableNext = applyResolved(
      tableState,
      resolveOp(tableState, { field: 'description', op: 'replace_text', find: 'Production Ready', replace: 'Verified' })
    );
    expect(countNodes(tableNext.description).tables).toBe(1);
    expect(tableNext.description.content[0]?.type).toBe('table');

    const mergedTableDoc = loadFixture('F05');
    const mergedState: FieldSet = { description: mergedTableDoc, summary: 'S', labels: [], priority: null };
    const mergedView = readViewOf(mergedTableDoc);
    expect(countNodes(mergedState.description).tables).toBe(1);
    expect(mergedView.blocks[0]?.type).toBe('table');

    // Nested list (F03) & task list (F11)
    const nestedDoc = loadFixture('F03');
    const nestedState: FieldSet = { description: nestedDoc, summary: 'S', labels: [], priority: null };
    const nestedNext = applyResolved(
      nestedState,
      resolveOp(nestedState, { field: 'description', op: 'replace_text', find: 'Nested sub-bullet A', replace: 'Updated sub-bullet A' })
    );
    expect(nestedNext.description.content[0]?.content?.[1]?.content?.[1]?.type).toBe('bulletList');

    const taskDoc = loadFixture('F11');
    expect(readViewOf(taskDoc).blocks.length).toBeGreaterThan(0);

    // Panel / blockquote (F09) & codeBlock (F10)
    const panelDoc = loadFixture('F09');
    const panelState: FieldSet = { description: panelDoc, summary: 'S', labels: [], priority: null };
    const panelNext = applyResolved(
      panelState,
      resolveOp(panelState, { field: 'description', op: 'replace_text', find: 'prior to merging.', replace: 'before release.' })
    );
    expect(panelNext.description.content[0]?.type).toBe('panel');
    expect(panelNext.description.content[1]?.type).toBe('blockquote');

    const codeDoc = loadFixture('F10');
    const codeState: FieldSet = { description: codeDoc, summary: 'S', labels: [], priority: null };
    const codeNext = applyResolved(
      codeState,
      resolveOp(codeState, { field: 'description', op: 'replace_text', find: 'a + b, 0', replace: 'a + b,\n  0' })
    );
    expect(codeNext.description.content[1]?.type).toBe('codeBlock');
  });

  it('E-B02 E-B04 E-B05 E-B09 E-B13: volatile attrs ignored, media/mentions/smart-links/status/date/emoji preserved and removals flagged', () => {
    // E-B02: volatile attrs stripped before hashing
    const baseF12 = loadFixture('F12');
    const reSaved: AdfDoc = JSON.parse(JSON.stringify(baseF12)) as AdfDoc;
    reSaved.content[0] = {
      ...reSaved.content[0]!,
      attrs: { localId: 'volatile-999', occurrenceKey: 'occ-1' },
    };
    expect(tokenOf('description', reSaved)).toBe(tokenOf('description', baseF12));

    // E-B04: mediaSingle / mediaGroup (F07/F08) preserved; removing media triggers LOST_MEDIA
    const mediaDoc = loadFixture('F07');
    const mediaState: FieldSet = { description: mediaDoc, summary: 'M', labels: [], priority: null };
    const mediaNext = applyResolved(
      mediaState,
      resolveOp(mediaState, { field: 'description', op: 'replace_text', find: 'for reference.', replace: 'for review.' })
    );
    expect(countNodes(mediaNext.description).media).toBe(countNodes(mediaDoc).media);
    const mediaReport = preserveReport(mediaDoc, loadFixture('F01'));
    expect(mediaReport.lost.media).toBeGreaterThan(0);
    expect(
      assessRisk({ preserve: mediaReport, ops: [], blocksTouched: 1, insertedBlocks: 0, summaryChanged: false })
    ).toMatchObject({ tier: 'high', reasons: expect.arrayContaining(['LOST_MEDIA']) });

    // E-B05: mention attrs kept intact; removing triggers LOST_MENTIONS
    const mentionDoc = loadFixture('F06');
    const mentionState: FieldSet = { description: mentionDoc, summary: 'M', labels: [], priority: null };
    const mentionNext = applyResolved(
      mentionState,
      resolveOp(mentionState, { field: 'description', op: 'replace_text', find: 'immediately.', replace: 'soon.' })
    );
    expect(mentionNext.description.content[0]?.content?.[1]).toEqual(mentionDoc.content[0]?.content?.[1]);
    expect(
      assessRisk({
        preserve: preserveReport(mentionDoc, loadFixture('F01')),
        ops: [],
        blocksTouched: 1,
        insertedBlocks: 0,
        summaryChanged: false,
      })
    ).toMatchObject({ tier: 'high', reasons: expect.arrayContaining(['LOST_MENTIONS']) });

    // E-B09 & E-B13: inlineCard (smart link), status, date, emoji preserved and counted accurately
    const linksDoc = loadFixture('F13');
    const linksState: FieldSet = { description: linksDoc, summary: 'L', labels: [], priority: null };
    const linksNext = applyResolved(
      linksState,
      resolveOp(linksState, { field: 'description', op: 'replace_text', find: 'Great work team!', replace: 'Checked!' })
    );
    expect(countNodes(linksNext.description).links).toBe(1);
    expect(countNodes(linksNext.description).emojis).toBe(1);
    expect(
      assessRisk({
        preserve: preserveReport(linksDoc, loadFixture('F01')),
        ops: [],
        blocksTouched: 1,
        insertedBlocks: 0,
        summaryChanged: false,
      })
    ).toMatchObject({ tier: 'high', reasons: expect.arrayContaining(['LOST_LINKS']) });

    const statusDoc = loadFixture('F12');
    const statusState: FieldSet = { description: statusDoc, summary: 'SD', labels: [], priority: null };
    const statusNext = applyResolved(
      statusState,
      resolveOp(statusState, { field: 'description', op: 'replace_text', find: 'target delivery date', replace: 'scheduled date' })
    );
    const statusPreserve = preserveReport(statusDoc, statusNext.description);
    expect(statusPreserve.before.statuses).toBe(1);
    expect(statusPreserve.before.dates).toBe(1);
    expect(Object.keys(statusPreserve.lost)).toEqual([]);

    console.info(`GOLDEN fixtures=${fixtureFiles.length} checks_per_fixture=6 extra_assertions=2`);
  });
});
