import { describe, expect, it } from 'vitest';
import { blocksOf, fp8, makeBlockRef, parseBlockRef } from '../../src/core/adf/blocks.js';
import type { AdfDoc, AdfNode } from '../../src/core/types.js';

describe('block model and fingerprints', () => {
  it('blocks: makeBlockRef and parseBlockRef round-trip, and the ref changes when the block changes (P9)', () => {
    const blockA: AdfNode = {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Original paragraph content' }],
    };
    const blockB: AdfNode = {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Modified paragraph content' }],
    };

    const refA = makeBlockRef(0, blockA);
    const parsedA = parseBlockRef(refA);

    expect(parsedA).not.toBeNull();
    expect(parsedA?.index).toBe(0);
    expect(parsedA?.fp).toBe(fp8(blockA));

    const refB = makeBlockRef(0, blockB);
    expect(refA).not.toBe(refB);
  });

  it('blocks: parseBlockRef rejects a malformed ref', () => {
    expect(parseBlockRef('')).toBeNull();
    expect(parseBlockRef('invalid-ref')).toBeNull();
    expect(parseBlockRef('b0-123')).toBeNull(); // too short hex
    expect(parseBlockRef('b-1-abcdef01')).toBeNull();
    expect(parseBlockRef('b0-ghijklmn')).toBeNull(); // non-hex
  });

  it('blocksOf returns blocks for a multi-block document', () => {
    const doc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'First' }] },
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] },
      ],
    };

    const blocks = blocksOf(doc);
    expect(blocks.length).toBe(2);
    expect(blocks[0]?.index).toBe(0);
    expect(blocks[0]?.type).toBe('paragraph');
    expect(blocks[1]?.index).toBe(1);
    expect(blocks[1]?.type).toBe('heading');
  });
});
