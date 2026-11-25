import { describe, expect, it } from 'vitest';
import { diffFields } from '../../src/core/adf/diff.js';
import type { AdfDoc, FieldSet } from '../../src/core/types.js';

describe('diffFields (T-A06)', () => {
  const baseDoc: AdfDoc = {
    version: 1,
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Original line one.' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Original line two.' }],
      },
    ],
  };

  const baseState: FieldSet = {
    description: baseDoc,
    summary: 'Initial Summary',
    labels: ['bug', 'triage'],
    priority: 'Low',
  };

  it('diff: word diffs run only inside changed block pairs', () => {
    const editedDoc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Original line one edited.' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Original line two.' }],
        },
      ],
    };
    const nextState: FieldSet = { ...baseState, description: editedDoc };

    const diffs = diffFields(baseState, nextState);
    expect(diffs.length).toBe(1);
    const descDiff = diffs[0];
    expect(descDiff?.field).toBe('description');
    expect(descDiff?.blocks?.length).toBe(2);

    const changedBlock = descDiff?.blocks?.[0];
    expect(changedBlock?.kind).toBe('changed');

    const unchangedBlock = descDiff?.blocks?.[1];
    expect(unchangedBlock?.kind).toBe('unchanged');
  });

  it('diff: detects label additions and removals', () => {
    const nextState: FieldSet = {
      ...baseState,
      labels: ['bug', 'urgent'], // triage removed, urgent added
    };

    const diffs = diffFields(baseState, nextState);
    expect(diffs.length).toBe(1);
    const labelDiff = diffs[0];
    expect(labelDiff?.field).toBe('labels');
    expect(labelDiff?.added).toEqual(['urgent']);
    expect(labelDiff?.removed).toEqual(['triage']);
  });

  it('diff: summary changes show segments', () => {
    const nextState: FieldSet = {
      ...baseState,
      summary: 'Updated Summary',
    };

    const diffs = diffFields(baseState, nextState);
    expect(diffs.length).toBe(1);
    expect(diffs[0]?.field).toBe('summary');
    expect(diffs[0]?.segments?.length).toBeGreaterThan(0);
  });
});
