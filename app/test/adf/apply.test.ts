import { describe, expect, it } from 'vitest';
import { applyResolved } from '../../src/core/adf/apply.js';
import { resolveOp } from '../../src/core/adf/resolve.js';
import type { AdfDoc, Change, FieldSet } from '../../src/core/types.js';

describe('applyResolved and operations (T-A05)', () => {
  const initialDoc: AdfDoc = {
    version: 1,
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'First paragraph untouched.' }],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Second paragraph with ' },
          { type: 'text', text: 'bold content', marks: [{ type: 'strong' }] },
          { type: 'text', text: ' here.' },
        ],
      },
      {
        type: 'customUnknownContainer',
        attrs: { customData: 'safe' },
        content: [{ type: 'text', text: 'Unknown container text' }],
      },
    ],
  };

  const initialState: FieldSet = {
    description: initialDoc,
    summary: 'Initial Summary',
    labels: ['alpha', 'beta'],
    priority: 'Low',
  };

  it('apply: unknown nodes and attributes are untouched (I3)', () => {
    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'First paragraph untouched.',
      replace: 'First paragraph edited.',
    };

    const resolved = resolveOp(initialState, change);
    const nextState = applyResolved(initialState, resolved);

    expect(nextState.description.content[2]).toEqual(initialDoc.content[2]);
    expect(nextState.description.content[2]?.attrs).toEqual({ customData: 'safe' });
  });

  it('apply: a block no op targets is the same object before and after (I1)', () => {
    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'First paragraph untouched.',
      replace: 'First paragraph edited.',
    };

    const resolved = resolveOp(initialState, change);
    const nextState = applyResolved(initialState, resolved);

    // Block 1 and Block 2 are untouched
    expect(nextState.description.content[1]).toBe(initialState.description.content[1]);
    expect(nextState.description.content[2]).toBe(initialState.description.content[2]);
  });

  it('E-A20 apply: ops apply sequentially and each resolves against the previous result (I5)', () => {
    const change1: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'First paragraph untouched.',
      replace: 'Step one complete.',
    };
    const change2: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'Step one complete.',
      replace: 'Step two complete.',
    };

    const r1 = resolveOp(initialState, change1);
    const state1 = applyResolved(initialState, r1);

    const r2 = resolveOp(state1, change2);
    const state2 = applyResolved(state1, r2);

    expect(state2.description.content[0]?.content?.[0]?.text).toBe('Step two complete.');
  });

  it('E-A09 The match spans runs with different marks (bold then plain, or a link)', () => {
    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'bold content here',
      replace: 'all bold replacement',
    };

    const resolved = resolveOp(initialState, change);
    const nextState = applyResolved(initialState, resolved);

    const targetBlock = nextState.description.content[1];
    const runs = targetBlock?.content ?? [];
    // Replacement takes marks of the first run touched (strong)
    const replacedRun = runs.find((r) => r.text?.includes('all bold replacement'));
    expect(replacedRun?.marks?.[0]?.type).toBe('strong');
  });

  it('E-B10 Marks around a replacement', () => {
    const change: Change = {
      field: 'description',
      op: 'replace_text',
      find: 'content',
      replace: 'text',
    };

    const resolved = resolveOp(initialState, change);
    const nextState = applyResolved(initialState, resolved);

    const targetBlock = nextState.description.content[1];
    const runs = targetBlock?.content ?? [];
    // Bold 'bold ' and 'text' should merge since marks are equal
    const boldRun = runs.find((r) => r.marks?.[0]?.type === 'strong');
    expect(boldRun?.text).toBe('bold text');
  });
});
