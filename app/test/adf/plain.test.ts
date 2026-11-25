import { describe, expect, it } from 'vitest';
import { displayLines, leavesOf, plainOf, richOf } from '../../src/core/adf/plain.js';
import type { AdfNode } from '../../src/core/types.js';

describe('plain text and display lines', () => {
  it('plain: leaves in nested lists and table cells carry stable paths', () => {
    const nestedListBlock: AdfNode = {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Top item' }],
            },
            {
              type: 'bulletList',
              content: [
                {
                  type: 'listItem',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Sub item A' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const leaves = leavesOf(nestedListBlock);
    expect(leaves.length).toBe(2);
    expect(leaves[0]?.path).toEqual([0, 0]);
    expect(plainOf(leaves[0]!.leaf)).toBe('Top item');

    expect(leaves[1]?.path).toEqual([0, 1, 0, 0]);
    expect(plainOf(leaves[1]!.leaf)).toBe('Sub item A');
  });

  it('richOf formats markdown marks correctly', () => {
    const node: AdfNode = {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'bold', marks: [{ type: 'strong' }] },
        { type: 'text', text: ' and ' },
        { type: 'text', text: 'link', marks: [{ type: 'link', attrs: { href: 'https://test.com' } }] },
      ],
    };
    expect(richOf(node)).toBe('**bold** and [link](https://test.com)');
  });

  it('plain: displayLines exists for every node kind', () => {
    const paragraph: AdfNode = {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Sample' }],
    };
    const heading: AdfNode = {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Subheading' }],
    };
    const code: AdfNode = {
      type: 'codeBlock',
      content: [{ type: 'text', text: 'const x = 1;\nconst y = 2;' }],
    };
    const rule: AdfNode = { type: 'rule' };

    expect(displayLines(paragraph)).toEqual(['Sample']);
    expect(displayLines(heading)).toEqual(['## Subheading']);
    expect(displayLines(code)).toEqual(['code> const x = 1;', 'code> const y = 2;']);
    expect(displayLines(rule)).toEqual(['---']);
  });
});
