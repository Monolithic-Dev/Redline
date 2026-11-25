import { describe, expect, it } from 'vitest';
import { tokenOf } from '../../src/core/adf/canonical.js';
import { readViewOf } from '../../src/core/adf/readview.js';
import type { AdfDoc } from '../../src/core/types.js';

describe('readViewOf', () => {
  it('readview: stops at READ_TEXT_BUDGET_CHARS and marks the truncation', () => {
    const longText = 'A'.repeat(100);
    const doc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: longText }] },
        { type: 'paragraph', content: [{ type: 'text', text: longText }] },
        { type: 'paragraph', content: [{ type: 'text', text: longText }] },
      ],
    };

    // Budget of 150 chars should truncate after 1st block
    const view = readViewOf(doc, 150);
    expect(view.blocks.length).toBe(1);
    expect(view.truncated).toBe(true);
  });

  it('readview: reading twice gives equal tokens', () => {
    const doc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Stable content read test.' },
          ],
        },
      ],
    };

    const token1 = tokenOf('description', doc);
    const token2 = tokenOf('description', doc);
    expect(token1).toBe(token2);
  });
});
