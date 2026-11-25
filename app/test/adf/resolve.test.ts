import { describe, expect, it } from 'vitest';
import { RedlineError } from '../../src/core/errors.js';
import type { AdfDoc, Change, FieldSet } from '../../src/core/types.js';
import { makeBlockRef } from '../../src/core/adf/blocks.js';
import { resolveOp } from '../../src/core/adf/resolve.js';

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
});
