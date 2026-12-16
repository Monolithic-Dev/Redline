import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { tokenOf } from '../../src/core/adf/canonical.js';
import { detectDamage } from '../../src/core/safety/damage.js';
import type { AdfDoc, Counts } from '../../src/core/types.js';
import { docOf, p } from '../support/builders.js';

interface SafetyFixture {
  name: string;
  thresholdPct: number;
  before: AdfDoc;
  after: AdfDoc;
  expect: {
    damage: boolean;
    lost?: Partial<Counts>;
    removedPct?: number;
  };
}

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = resolve(HERE, '../fixtures/safety');

describe('safety damage rules and corpus (T-E01)', () => {
  it('damage: the safety-net corpus of about 40 pairs gives the expected damage, lost counts and removedPct', () => {
    const files = readdirSync(FIXTURES_DIR).filter((f) => f.endsWith('.json')).sort();
    expect(files.length).toBeGreaterThanOrEqual(40);

    for (const file of files) {
      const fx = JSON.parse(readFileSync(resolve(FIXTURES_DIR, file), 'utf8')) as SafetyFixture;
      const actual = detectDamage(fx.before, fx.after, { thresholdPct: fx.thresholdPct });

      if (!fx.expect.damage) {
        expect(actual, `Expected null damage for ${fx.name}`).toBeNull();
      } else {
        expect(actual, `Expected damage result for ${fx.name}`).not.toBeNull();
        if (fx.expect.lost) {
          for (const [k, v] of Object.entries(fx.expect.lost)) {
            expect(actual?.lost[k as keyof Counts], `${fx.name} lost.${k}`).toBe(v);
          }
        }
        if (fx.expect.removedPct !== undefined) {
          expect(actual?.removedPct, `${fx.name} removedPct`).toBe(fx.expect.removedPct);
        }
      }
    }
    console.info(`SAFETY-CORPUS pairs=${files.length} passed=${files.length}`);
  });

  it('E-G04 A native edit removes an image, a mention or a table, or removes at least damageRemovedPct of the text', () => {
    const withImage = docOf([
      'Intro paragraph.',
      { type: 'mediaSingle', attrs: { layout: 'center' }, content: [{ type: 'media', attrs: { id: 'img-1', type: 'file', collection: 'att' } }] },
    ]);
    const withoutImage = docOf(['Intro paragraph.']);
    expect(detectDamage(withImage, withoutImage, { thresholdPct: 30 })).toMatchObject({
      fields: ['description'],
      lost: { media: 1 },
    });

    const withMention = docOf([
      { type: 'paragraph', content: [{ type: 'text', text: 'Owner ' }, { type: 'mention', attrs: { id: 'u1', text: '@Rk' } }] },
    ]);
    expect(detectDamage(withMention, docOf(['Owner']), { thresholdPct: 30 })).toMatchObject({
      lost: { mentions: 1 },
    });

    const withTable = docOf([
      {
        type: 'table',
        content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('A')] }] }],
      },
    ]);
    expect(detectDamage(withTable, docOf(['Empty']), { thresholdPct: 30 })).toMatchObject({
      lost: { tables: 1 },
    });
  });

  it('E-G05 Removed text is just under and exactly at the threshold (29.9% and 30.0% with the default 30)', () => {
    const under = docOf(['a'.repeat(701), 'b'.repeat(299)]);
    const afterUnder = docOf(['a'.repeat(701)]);
    expect(detectDamage(under, afterUnder, { thresholdPct: 30 })).toBeNull();

    const exact = docOf(['a'.repeat(700), 'b'.repeat(300)]);
    const afterExact = docOf(['a'.repeat(700)]);
    expect(detectDamage(exact, afterExact, { thresholdPct: 30 })).toMatchObject({
      removedPct: 30,
    });

    expect(() => detectDamage(exact, afterExact, { thresholdPct: 4 })).toThrow(RangeError);
    expect(() => detectDamage(exact, afterExact, { thresholdPct: 101 })).toThrow(RangeError);
  });

  it('E-G06 An image is replaced by another image (the counts are equal)', () => {
    const before = docOf([
      'Diagram',
      { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'old', type: 'file', collection: 'c' } }] },
    ]);
    const after = docOf([
      'Diagram',
      { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'new', type: 'file', collection: 'c' } }] },
    ]);
    expect(detectDamage(before, after, { thresholdPct: 30 })).toBeNull();
  });

  it('E-G07 Jira re-saved the description with different generated attributes only', () => {
    const before: AdfDoc = {
      type: 'doc',
      version: 1,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Same text' }] }],
    };
    const after: AdfDoc = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          attrs: { localId: 'jira-generated-1', occurrenceKey: 'occ-2' },
          content: [{ type: 'text', text: 'Same text' }],
        },
      ],
    };
    expect(tokenOf('description', before)).toBe(tokenOf('description', after));
    expect(detectDamage(before, after, { thresholdPct: 30 })).toBeNull();
  });
});
