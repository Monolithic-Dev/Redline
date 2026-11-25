import { describe, expect, it } from 'vitest';
import { computeRemovedPct, countNodes, preserveReport } from '../../src/core/adf/preserve.js';
import type { AdfDoc } from '../../src/core/types.js';

describe('preserve report and node counts (T-A06)', () => {
  it('computeRemovedPct: returns 0 for null, empty, or identical docs', () => {
    expect(computeRemovedPct(null, null)).toBe(0);
    const doc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Unchanged content' }],
        },
      ],
    };
    expect(computeRemovedPct(doc, doc)).toBe(0);
  });

  it('computeRemovedPct: accurately measures word-level removals within changed blocks', () => {
    const beforeDoc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Hello brave new world' }],
        },
      ],
    };
    const afterDoc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Hello world' }],
        },
      ],
    };
    // Total before: 21 chars. Removed: "brave new " (10 chars or 11 chars depending on space grouping) -> ~47.6%
    const pct = computeRemovedPct(beforeDoc, afterDoc);
    expect(pct).toBeGreaterThan(40);
    expect(pct).toBeLessThan(55);
  });

  it('preserve: counts per node type match before and after for a text-only edit', () => {
    const beforeDoc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Hello ' },
            { type: 'mention', attrs: { id: 'u1', text: '@alice' } },
            { type: 'text', text: ' link: ' },
            { type: 'text', text: 'Docs', marks: [{ type: 'link', attrs: { href: 'https://ex.com' } }] },
          ],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cell 1' }] }],
                },
              ],
            },
          ],
        },
      ],
    };

    const afterDoc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Greetings ' },
            { type: 'mention', attrs: { id: 'u1', text: '@alice' } },
            { type: 'text', text: ' link: ' },
            { type: 'text', text: 'Docs', marks: [{ type: 'link', attrs: { href: 'https://ex.com' } }] },
          ],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cell 1' }] }],
                },
              ],
            },
          ],
        },
      ],
    };

    const beforeCounts = countNodes(beforeDoc);
    const afterCounts = countNodes(afterDoc);

    expect(beforeCounts.mentions).toBe(1);
    expect(afterCounts.mentions).toBe(1);
    expect(beforeCounts.links).toBe(1);
    expect(afterCounts.links).toBe(1);
    expect(beforeCounts.tables).toBe(1);
    expect(afterCounts.tables).toBe(1);

    const report = preserveReport(beforeDoc, afterDoc);
    expect(Object.keys(report.lost).length).toBe(0);
  });

  it('preserve: flags lost elements when nodes are removed', () => {
    const beforeDoc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'mention', attrs: { id: 'u1', text: '@alice' } },
            { type: 'text', text: 'Link', marks: [{ type: 'link', attrs: { href: 'https://a.com' } }] },
          ],
        },
      ],
    };

    const afterDoc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Plain text without atoms' }],
        },
      ],
    };

    const report = preserveReport(beforeDoc, afterDoc);
    expect(report.lost.mentions).toBe(1);
    expect(report.lost.links).toBe(1);
    expect(report.removedPct).toBeGreaterThan(0);
  });
});
