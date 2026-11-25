import { describe, expect, it } from 'vitest';
import { planMerge, verifyWrite } from '../../src/core/adf/merge.js';
import type { AdfDoc, Change, FieldSet } from '../../src/core/types.js';

describe('planMerge and verifyWrite (T-A07)', () => {
  const baseDoc: AdfDoc = {
    version: 1,
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Step 1: Start process.' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Step 2: Continue process.' }],
      },
    ],
  };

  const baseState: FieldSet = {
    description: baseDoc,
    summary: 'Original Task Title',
    labels: ['backend'],
    priority: 'Medium',
  };

  it('planMerge applies non-conflicting ops in sequence', () => {
    const ops: Change[] = [
      {
        field: 'description',
        op: 'replace_text',
        find: 'Start process',
        replace: 'Initiate pipeline',
      },
      {
        field: 'labels',
        op: 'add',
        value: 'automated',
      },
    ];

    const plan = planMerge(baseState, ops);
    expect(plan.applied).toEqual([0, 1]);
    expect(plan.skippedOps.length).toBe(0);
    expect(plan.opStates[0]?.state).toBe('ready');
    expect(plan.opStates[1]?.state).toBe('ready');
    expect(plan.result.labels).toContain('automated');
  });

  it('planMerge reports conflict when anchor is missing but allows other ops', () => {
    const ops: Change[] = [
      {
        field: 'description',
        op: 'replace_text',
        find: 'Nonexistent text',
        replace: 'New text',
      },
      {
        field: 'labels',
        op: 'add',
        value: 'triage',
      },
    ];

    const plan = planMerge(baseState, ops);
    expect(plan.applied).toEqual([1]);
    expect(plan.skippedOps).toEqual([0]);
    expect(plan.opStates[0]?.state).toBe('conflict');
    expect(plan.opStates[1]?.state).toBe('ready');
  });

  it('verifyWrite detects match and falls back to structural comparison on Jira normalization', () => {
    const expected = baseState;
    // Identical
    const res1 = verifyWrite(expected, expected);
    expect(res1.ok).toBe(true);
    expect(res1.normalizedByJira).toBeUndefined();

    // With Jira generated volatile attrs (normalizedByJira)
    const backWithAttrs: FieldSet = {
      ...expected,
      description: {
        version: 1,
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { localId: 'jira-id-1' },
            content: [{ type: 'text', text: 'Step 1: Start process.' }],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Step 2: Continue process.' }],
          },
        ],
      },
    };

    const res2 = verifyWrite(expected, backWithAttrs);
    expect(res2.ok).toBe(true);
  });
});
