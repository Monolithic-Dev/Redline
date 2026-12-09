import { describe, expect, it } from 'vitest';
import { opLabels, summarize, summaryLine, toPublicChangeset } from '../../src/core/service/summary.js';
import type { Change, Changeset } from '../../src/core/types.js';

describe('summary (T-B02)', () => {
  it('summary: summaryLine never contains the full proposed text', () => {
    const secretLong = 'This is the super secret replacement paragraph text that must not leak into summary lines';
    const ops: Change[] = [
      { field: 'description', op: 'replace_text', find: 'old text', replace: secretLong },
      { field: 'description', op: 'insert_block_after', position: 'end', markdown: '## Secret Markdown Heading' },
      { field: 'summary', op: 'set', value: 'Brand new sensitive issue title' },
      { field: 'priority', op: 'set', value: 'High' },
      { field: 'labels', op: 'add', value: 'needs-qa' },
    ];

    const line = summaryLine(ops);
    expect(line).toBe('edit text; insert 1 block; change summary; set priority to High; add label needs-qa');
    expect(line).not.toContain('super secret');
    expect(line).not.toContain('Secret Markdown');
    expect(line).not.toContain('Brand new sensitive');
    expect(line.length).toBeLessThanOrEqual(120);
  });

  it('summary: formats multiple replacements, deletions, restores, and opLabels concisely', () => {
    const ops: Change[] = [
      { field: 'description', op: 'replace_text', find: 'a', replace: 'b' },
      { field: 'description', op: 'replace_text', find: 'c', replace: 'd' },
      { field: 'description', op: 'delete_block', blockText: 'bye' },
    ];
    expect(summaryLine(ops)).toBe('edit text (×2); delete 1 block');
    expect(summaryLine([], '2026-12-01T10:00:00.000Z')).toBe('restore version from 2026-12-01T10:00:00.000Z');
    expect(opLabels(ops)).toEqual([
      'Edit text in description',
      'Edit text in description',
      'Delete block from description',
    ]);
  });

  it('summarize and toPublicChangeset never include ADF or internal secrets', () => {
    const cs: Changeset = {
      schema: 1,
      id: 'cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD',
      issueId: '10012',
      issueKey: 'SW-12',
      projectKey: 'SW',
      status: 'merged',
      via: 'rovo',
      agentName: 'Planner',
      proposedBy: { accountId: 'user-1', displayName: 'Alice' },
      rationale: 'Tidy text',
      requestId: 'req-1',
      inputHash: 'abc123',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:05:00.000Z',
      ops: [{ field: 'labels', op: 'add', value: 'triage' }],
      baseTokens: { labels: 'tok' },
      risk: { tier: 'low', reasons: [] },
      preserve: {
        before: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
        after: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
        lost: {},
        removedPct: 0,
      },
      merge: {
        by: { accountId: 'user-2' },
        at: '2026-12-01T10:05:00.000Z',
        auto: false,
        partial: false,
        appliedOps: [0],
        skippedOps: [],
        resultTokens: { labels: 'tok2' },
        risk: { tier: 'low', reasons: [] },
        preserve: {
          before: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
          after: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
          lost: {},
          removedPct: 0,
        },
        verification: { ok: true, normalizedByJira: false, interleaved: false, checkedAt: '2026-12-01T10:05:00.000Z' },
        patches: { labels: { added: ['triage'], removed: [] } },
      },
      flags: { interleaved: true },
      events: [{ at: '2026-12-01T10:00:00.000Z', type: 'proposed' }],
    };

    const sum = summarize(cs);
    expect(sum.summaryLine).toBe('add label triage');
    expect(sum.interleaved).toBe(true);

    const pub = toPublicChangeset(cs);
    expect(pub.opLabels).toEqual(['Add label triage']);
    expect('ops' in pub).toBe(false);
    expect('requestId' in pub).toBe(false);
    expect(pub.merge && 'patches' in pub.merge).toBe(false);
  });
});
