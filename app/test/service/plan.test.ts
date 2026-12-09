import { describe, expect, it } from 'vitest';
import { tokenOf } from '../../src/core/adf/canonical.js';
import { planMerge } from '../../src/core/service/plan.js';
import { docOf, issueWith } from '../support/builders.js';
import { issueToFieldSet } from '../../src/core/service/lock.js';
import type { Change } from '../../src/core/types.js';

describe('planMerge (T-B03)', () => {
  it('E-C01 The issue is unchanged since the proposal', () => {
    const issue = issueWith({});
    const fs = issueToFieldSet({
      id: '10012',
      key: 'SW-12',
      projectKey: 'SW',
      updated: '2026-12-01T10:00:00.000Z',
      summary: issue.summary!,
      description: issue.description!,
      labels: issue.labels!,
      priority: issue.priority!,
      attachmentCount: 0,
    });
    const baseTokens = { description: tokenOf('description', fs.description) };
    const ops: Change[] = [
      {
        field: 'description',
        op: 'replace_text',
        find: 'Click on the clck button, checkout hangs.',
        replace: 'Click the Pay button, checkout hangs.',
      },
    ];

    const plan = planMerge(fs, ops, baseTokens);
    expect(plan.stale).toBe(false);
    expect(plan.conflict).toBe(false);
    expect(plan.applied).toEqual([0]);
    expect(plan.opStates).toEqual([{ index: 0, state: 'ready' }]);
  });

  it('E-C02 A colleague edited a different block since the proposal', () => {
    const baseDoc = docOf([
      'Paragraph one.',
      'Click on the clck button.',
      'Notes: unchanged.',
    ]);
    const currentDoc = docOf([
      'Paragraph one.',
      'Click on the clck button.',
      'Notes: edited by colleague.',
    ]);
    const curFs = {
      description: currentDoc,
      summary: 'Checkout fails',
      labels: [],
      priority: 'Medium',
    };
    const baseTokens = { description: tokenOf('description', baseDoc) };
    const ops: Change[] = [
      {
        field: 'description',
        op: 'replace_text',
        find: 'Click on the clck button.',
        replace: 'Click the Pay button.',
      },
    ];

    const plan = planMerge(curFs, ops, baseTokens);
    expect(plan.stale).toBe(true);
    expect(plan.conflict).toBe(false);
    expect(plan.applied).toEqual([0]);
    const txt = JSON.stringify(plan.result.description);
    expect(txt).toContain('Click the Pay button.');
    expect(txt).toContain('Notes: edited by colleague.');
  });

  it('E-C03 A colleague edited the same sentence', () => {
    const curFs = {
      description: docOf(['Colleague rewrote this line completely.', 'Workaround stays here.']),
      summary: 'Checkout fails',
      labels: ['bug'],
      priority: 'Medium',
    };
    const ops: Change[] = [
      {
        field: 'description',
        op: 'replace_text',
        find: 'Click on the clck button.',
        replace: 'Click the Pay button.',
      },
      {
        field: 'labels',
        op: 'add',
        value: 'needs-qa',
      },
    ];

    const plan = planMerge(curFs, ops);
    expect(plan.conflict).toBe(true);
    expect(plan.opStates[0]?.state).toBe('conflict');
    expect(plan.opStates[1]?.state).toBe('ready');
    expect(plan.applied).toEqual([1]);
    expect(plan.result.labels).toContain('needs-qa');
  });

  it('E-C04 The colleague already made the same change', () => {
    const curFs = {
      description: docOf(['Click the Pay button.', 'Other text.']),
      summary: 'Checkout fails',
      labels: ['bug', 'needs-qa'],
      priority: 'Medium',
    };
    const ops: Change[] = [
      {
        field: 'description',
        op: 'replace_text',
        find: 'Click on the clck button.',
        replace: 'Click the Pay button.',
      },
      {
        field: 'labels',
        op: 'add',
        value: 'needs-qa',
      },
    ];

    const plan = planMerge(curFs, ops);
    expect(plan.conflict).toBe(false);
    expect(plan.allApplied).toBe(true);
    expect(plan.opStates.map((s) => s.state)).toEqual(['already-applied', 'already-applied']);
  });

  it('E-C05 Every op conflicts and partial is true', () => {
    const curFs = {
      description: docOf(['Something completely different.']),
      summary: 'Checkout fails',
      labels: [],
      priority: 'Medium',
    };
    const ops: Change[] = [
      {
        field: 'description',
        op: 'replace_text',
        find: 'Missing phrase 1',
        replace: 'New phrase 1',
      },
      {
        field: 'description',
        op: 'replace_text',
        find: 'Missing phrase 2',
        replace: 'New phrase 2',
      },
    ];

    const plan = planMerge(curFs, ops);
    expect(plan.allConflict).toBe(true);
    expect(plan.applied).toEqual([]);
  });

  it('E-C07 A colleague changes labels or priority while a description-only proposal waits', () => {
    const desc = docOf(['Stable description text.']);
    const curFs = {
      description: desc,
      summary: 'Checkout fails',
      labels: ['new-colleague-label'],
      priority: 'Highest',
    };
    const baseTokens = { description: tokenOf('description', desc) };
    const ops: Change[] = [
      {
        field: 'description',
        op: 'replace_text',
        find: 'Stable description text.',
        replace: 'Updated description text.',
      },
    ];

    const plan = planMerge(curFs, ops, baseTokens);
    expect(plan.stale).toBe(false);
    expect(plan.conflict).toBe(false);
    expect(plan.touchedFields).toEqual(['description']);
  });
});
