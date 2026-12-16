import { describe, expect, it } from 'vitest';
import { RedlineError } from '../../src/core/errors.js';
import type { AdfDoc, Change, FieldSet } from '../../src/core/types.js';
import { makeBlockRef } from '../../src/core/adf/blocks.js';
import { applyResolved } from '../../src/core/adf/apply.js';
import { tokenOf } from '../../src/core/adf/canonical.js';
import { diffFields } from '../../src/core/adf/diff.js';
import { readViewOf } from '../../src/core/adf/readview.js';
import { resolveOp } from '../../src/core/adf/resolve.js';
import { FIELD_MAX_BYTES, READ_TEXT_BUDGET_CHARS } from '../../src/core/limits.js';

describe('anchor resolution (T-A04)', () => {
  const baseDoc: AdfDoc = {
    version: 1,
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Hello world with some text.' }],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Contact ' },
          { type: 'mention', attrs: { id: 'user-1', text: '@alice' } },
          { type: 'text', text: ' for assistance.' },
        ],
      },
    ],
  };

  const baseState: FieldSet = {
    description: baseDoc,
    summary: 'Original Summary Title',
    labels: ['ui', 'backend'],
    priority: 'Medium',
  };

  it('E-A01 find, afterText or blockText matches nothing', () => {
    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'nonexistent phrase',
      replace: 'new text',
    };

    try {
      resolveOp(baseState, change);
      expect.unreachable('Should have thrown ANCHOR_NOT_FOUND');
    } catch (err) {
      expect(err).toBeInstanceOf(RedlineError);
      const rErr = err as RedlineError;
      expect(rErr.code).toBe('ANCHOR_NOT_FOUND');
      expect(rErr.details?.nearest).toBeDefined();
    }
  });

  it('E-A02 An anchor matches more than once, counting overlaps ("aa" in "aaa" is two matches)', () => {
    const docWithDups: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'aaa' }],
        },
      ],
    };
    const state: FieldSet = { ...baseState, description: docWithDups };

    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'aa',
      replace: 'bb',
    };

    try {
      resolveOp(state, change);
      expect.unreachable('Should have thrown ANCHOR_AMBIGUOUS');
    } catch (err) {
      expect(err).toBeInstanceOf(RedlineError);
      const rErr = err as RedlineError;
      expect(rErr.code).toBe('ANCHOR_AMBIGUOUS');
      expect((rErr.details?.matches as unknown[]).length).toBe(2);
    }
  });

  it('E-A03 The agent typed a straight quote where the document has a curly one (or the reverse)', () => {
    const docWithCurly: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'It’s a test' }], // curly apostrophe
        },
      ],
    };
    const state: FieldSet = { ...baseState, description: docWithCurly };

    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: "It's a test", // straight apostrophe
      replace: 'Changed',
    };

    try {
      resolveOp(state, change);
      expect.unreachable('Should fail with ANCHOR_NOT_FOUND without quote folding');
    } catch (err) {
      expect((err as RedlineError).code).toBe('ANCHOR_NOT_FOUND');
    }
  });

  it('E-A04 The document has U+00A0 where find has a plain space', () => {
    const docWithNBSP: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Non\u00a0breaking space' }],
        },
      ],
    };
    const state: FieldSet = { ...baseState, description: docWithNBSP };

    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'Non breaking space',
      replace: 'Standard space',
    };

    const resolved = resolveOp(state, change);
    expect(resolved.kind).toBe('text');
  });

  it('E-A05 A match ends or starts right at the edge of a mention, status or date', () => {
    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'Contact ',
      replace: 'Email ',
    };

    const resolved = resolveOp(baseState, change);
    expect(resolved.kind).toBe('text');
  });

  it('E-A06 A match covers or crosses a mention, smart link, status, date, emoji, hard break or inline …', () => {
    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'Contact @alice',
      replace: 'Ping someone',
    };

    try {
      resolveOp(baseState, change);
      expect.unreachable('Should have thrown SPANS_INLINE_NODE');
    } catch (err) {
      expect((err as RedlineError).code).toBe('SPANS_INLINE_NODE');
      expect((err as RedlineError).details?.node).toBe('mention');
    }
  });

  it('E-A10 A blockRef whose fingerprint no longer matches, or whose index is out of range', () => {
    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'Hello world',
      replace: 'Hi world',
      blockRef: 'b0-deadbeef',
    };

    try {
      resolveOp(baseState, change);
      expect.unreachable('Should have thrown BLOCK_CHANGED');
    } catch (err) {
      expect((err as RedlineError).code).toBe('BLOCK_CHANGED');
    }
  });

  it('E-A12 delete_block on a block with no text (rule, mediaSingle)', () => {
    const docWithRule: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [{ type: 'rule' }],
    };
    const state: FieldSet = { ...baseState, description: docWithRule };

    // blockText on rule throws ANCHOR_NOT_FOUND
    expect(() =>
      resolveOp(state, {
        field: 'description',
        op: 'delete_block',
        blockText: '---',
      })
    ).toThrowError();

    // delete_block via blockRef succeeds
    const ref = makeBlockRef(0, { type: 'rule' });
    const resolved = resolveOp(state, {
      field: 'description',
      op: 'delete_block',
      blockRef: ref,
    });
    expect(resolved.kind).toBe('delete');
  });

  it('resolves summary set/replace_text, priority, labels, insert_block_after variants, and boundary errors', () => {
    // summary set valid & invalid
    expect(resolveOp(baseState, { field: 'summary', op: 'set', value: 'New title' })).toEqual({
      kind: 'set',
      field: 'summary',
      value: 'New title',
    });
    expect(() => resolveOp(baseState, { field: 'summary', op: 'set', value: '' })).toThrowError();
    expect(() => resolveOp(baseState, { field: 'summary', op: 'set', value: 'bad\ntitle' })).toThrowError();

    // summary replace_text valid, ambiguous, not found, empty result
    const sumState: FieldSet = { ...baseState, summary: 'foo and foo' };
    expect(() =>
      resolveOp(sumState, { field: 'summary', op: 'replace_text', find: 'foo', replace: 'bar' })
    ).toThrowError();
    expect(() =>
      resolveOp(baseState, { field: 'summary', op: 'replace_text', find: 'missing', replace: 'bar' })
    ).toThrowError();
    expect(
      resolveOp(baseState, { field: 'summary', op: 'replace_text', find: 'Original', replace: 'Updated' })
    ).toEqual({ kind: 'summary-text', start: 0, end: 8, replace: 'Updated' });

    // priority & labels
    expect(resolveOp(baseState, { field: 'priority', op: 'set', value: 'High' })).toEqual({
      kind: 'set',
      field: 'priority',
      value: 'High',
    });
    expect(resolveOp(baseState, { field: 'labels', op: 'add', value: 'urgent' })).toEqual({
      kind: 'label',
      add: true,
      value: 'urgent',
    });
    expect(() => resolveOp(baseState, { field: 'labels', op: 'add', value: 'bad space' })).toThrowError();

    // insert_block_after with position start/end, afterText, afterBlockRef, and converted markdown nodes
    const insEnd = resolveOp(baseState, {
      field: 'description',
      op: 'insert_block_after',
      position: 'end',
      markdown: '## Added section\n- item 1',
    });
    expect(insEnd.kind).toBe('insert');
    if (insEnd.kind === 'insert') {
      expect(insEnd.at).toBe(2);
      expect(insEnd.nodes.length).toBe(2);
    }

    const b0Ref = makeBlockRef(0, baseDoc.content[0]!);
    const insRef = resolveOp(baseState, {
      field: 'description',
      op: 'insert_block_after',
      afterBlockRef: b0Ref,
      markdown: 'After block 0',
    });
    expect(insRef).toMatchObject({ kind: 'insert', at: 1 });

    const insText = resolveOp(baseState, {
      field: 'description',
      op: 'insert_block_after',
      afterText: 'for assistance.',
      markdown: 'After text',
    });
    expect(insText).toMatchObject({ kind: 'insert', at: 2 });

    expect(() =>
      resolveOp(baseState, {
        field: 'description',
        op: 'insert_block_after',
        afterBlockRef: 'b0-00000000',
        markdown: 'x',
      })
    ).toThrowError();

    // delete_block by blockText & stale blockRef
    expect(
      resolveOp(baseState, { field: 'description', op: 'delete_block', blockText: 'for assistance.' })
    ).toEqual({ kind: 'delete', top: 1 });
    expect(() =>
      resolveOp(baseState, { field: 'description', op: 'delete_block', blockRef: 'b99-00000000' })
    ).toThrowError();
    expect(() =>
      resolveOp(baseState, { field: 'description', op: 'delete_block' })
    ).toThrowError();
  });

  it('E-A14 insert_block_after anchored inside a table cell or list item inserts at top level after the container', () => {
    const docWithListAndTable: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Nested list item line' }] }],
            },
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
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Inside table cell line' }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    const fs: FieldSet = { ...baseState, description: docWithListAndTable };
    const afterList = resolveOp(fs, {
      field: 'description',
      op: 'insert_block_after',
      afterText: 'Nested list item line',
      markdown: 'Top-level paragraph after list',
    });
    expect(afterList).toMatchObject({ kind: 'insert', at: 1 });

    const afterTable = resolveOp(fs, {
      field: 'description',
      op: 'insert_block_after',
      afterText: 'Inside table cell line',
      markdown: 'Top-level paragraph after table',
    });
    expect(afterTable).toMatchObject({ kind: 'insert', at: 2 });
  });

  it('E-A22 summary replace_text leaving empty or over 255 characters gives INVALID_INPUT', () => {
    const emptyState: FieldSet = { ...baseState, summary: 'Only' };
    expect(() =>
      resolveOp(emptyState, { field: 'summary', op: 'replace_text', find: 'Only', replace: '' })
    ).toThrowError(RedlineError);

    expect(() =>
      resolveOp(baseState, {
        field: 'summary',
        op: 'replace_text',
        find: 'Title',
        replace: 'X'.repeat(250),
      })
    ).toThrowError(RedlineError);
  });

  it('E-B03 description null is handled as empty doc with stable tokens and position inserts', () => {
    const nullState = {
      ...baseState,
      description: null as unknown as AdfDoc,
    };
    const t1 = tokenOf('description', nullState.description);
    const t2 = tokenOf('description', { version: 1, type: 'doc', content: [] });
    expect(t1).toBe(t2);

    const insStart = resolveOp(nullState, {
      field: 'description',
      op: 'insert_block_after',
      position: 'start',
      markdown: 'First block',
    });
    expect(insStart).toMatchObject({ kind: 'insert', at: 0 });
    const next = applyResolved(nullState, insStart);
    expect(next.description.content.length).toBe(1);
  });

  it('E-B11 near FIELD_MAX_BYTES (~2,000 blocks) finishes under 2s and truncates readView cleanly while tail anchors still resolve', () => {
    const blocks = Array.from({ length: 1900 }, (_, i) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: `Block ${String(i).padStart(4, '0')} ${'k'.repeat(28)}` }],
    }));
    const largeDoc: AdfDoc = { version: 1, type: 'doc', content: blocks };
    const serializedBytes = Buffer.byteLength(JSON.stringify(largeDoc), 'utf8');
    expect(serializedBytes).toBeLessThanOrEqual(FIELD_MAX_BYTES);
    expect(serializedBytes).toBeGreaterThan(150_000);

    const t0 = Date.now();
    const view = readViewOf(largeDoc);
    const readMs = Date.now() - t0;

    const fs: FieldSet = { ...baseState, description: largeDoc };
    const t1 = Date.now();
    const resolved = resolveOp(fs, {
      field: 'description',
      op: 'replace_text',
      find: 'Block 1899',
      replace: 'Tail 1899',
    });
    const resolveMs = Date.now() - t1;

    const t2 = Date.now();
    const next = applyResolved(fs, resolved);
    const applyMs = Date.now() - t2;

    const t3 = Date.now();
    const diffs = diffFields(fs, next);
    const diffMs = Date.now() - t3;

    const t4 = Date.now();
    const tok = tokenOf('description', next.description);
    const tokenMs = Date.now() - t4;

    expect(view.truncated).toBe(true);
    expect(view.blocks.length).toBeLessThan(blocks.length);
    expect(READ_TEXT_BUDGET_CHARS).toBeGreaterThan(0);
    expect(diffs.length).toBe(1);
    expect(tok).toMatch(/^[0-9a-f]{32}$/);
    expect(readMs).toBeLessThan(2000);
    expect(resolveMs).toBeLessThan(2000);
    expect(applyMs).toBeLessThan(2000);
    expect(diffMs).toBeLessThan(2000);
    expect(tokenMs).toBeLessThan(2000);
  });
});
