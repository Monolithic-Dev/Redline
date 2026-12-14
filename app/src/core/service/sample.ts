import type { CreateSampleReq, CreateSampleRes } from '../api.js';
import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import type { Deps } from '../ports.js';
import type { Actor, AdfDoc, Change, Changeset } from '../types.js';
import { needEdit, needView } from './authorize.js';
import { issueToFieldSet, tokensForFieldSet } from './lock.js';
import { merge } from './merge.js';
import { propose } from './propose.js';
import { view } from './view.js';

export const SAMPLE_SUMMARY = 'Checkout fails on Safari (Redline sample)';
export const SAMPLE_LABEL = 'redline-sample';

export function buildSampleDoc(accountId: string, displayName?: string): AdfDoc {
  const mentionText = displayName ? `@${displayName.replace(/^@/, '')}` : '@colleague';
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Customers on Safari cannot complete checkout.' }],
      },
      {
        type: 'panel',
        attrs: { panelType: 'info' },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Reported by ' },
              {
                type: 'mention',
                attrs: { id: accountId, text: mentionText, accessLevel: '' },
              },
              { type: 'text', text: '. Also seen on iOS.' },
            ],
          },
        ],
      },
      {
        type: 'table',
        attrs: { isNumberColumnEnabled: false, layout: 'default' },
        content: [
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableHeader',
                attrs: {},
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Browser' }] }],
              },
              {
                type: 'tableHeader',
                attrs: {},
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Result' }] }],
              },
            ],
          },
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableCell',
                attrs: {},
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Safari 17' }] }],
              },
              {
                type: 'tableCell',
                attrs: {},
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hangs after 5 s' }] }],
              },
            ],
          },
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableCell',
                attrs: {},
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Chrome 120' }] }],
              },
              {
                type: 'tableCell',
                attrs: {},
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Works' }] }],
              },
            ],
          },
        ],
      },
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Steps to reproduce' }],
      },
      {
        type: 'orderedList',
        attrs: { order: 1 },
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Open the store in Safari 17' }] }],
          },
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Add any item to the cart' }] }],
          },
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Click on the clck button, checkout hangs' }],
              },
            ],
          },
        ],
      },
      {
        type: 'codeBlock',
        attrs: { language: 'text' },
        content: [
          {
            type: 'text',
            text: "TypeError: undefined is not an object (evaluating 'payment.token')",
          },
        ],
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Notes' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Workaround: use Chrome until this is fixed.' }],
      },
    ],
  };
}

export const SAMPLE_BASIC_OPS: Change[] = [
  {
    field: 'description',
    op: 'replace_text',
    find: 'Click on the clck button, checkout hangs',
    replace: 'Click the Pay button. Checkout hangs after 5 s',
  },
  {
    field: 'description',
    op: 'insert_block_after',
    position: 'end',
    markdown:
      '## Acceptance criteria\n- Pay completes in under 5 s\n- No console errors on Safari 17\n- Works on Chrome 120',
  },
  { field: 'labels', op: 'add', value: 'needs-qa' },
];

export const SAMPLE_RATIONALE = 'Fix the typo in step 3 and add acceptance criteria';

export async function createSample(
  deps: Deps,
  actor: Actor,
  req: CreateSampleReq
): Promise<CreateSampleRes> {
  if ('projectKey' in req) {
    const perms = await deps.jira.asUser().getProjectPermissions(req.projectKey);
    if (!perms.create) {
      throw new RedlineError('PERMISSION_DENIED', 'You need permission to create issues in this project', {
        details: { needs: 'create', projectKey: req.projectKey },
      });
    }

    const user = actor.accountId
      ? await deps.jira.asUser().getUser(actor.accountId)
      : { accountId: actor.accountId, displayName: actor.displayName, kind: 'person' as const };

    const created = await deps.jira.asUser().createIssue(req.projectKey, {
      summary: SAMPLE_SUMMARY,
      description: buildSampleDoc(actor.accountId, user.displayName),
      labels: [SAMPLE_LABEL],
    });

    try {
      const pRes = await propose(deps, actor, 'panel', {
        issueKey: created.key,
        rationale: SAMPLE_RATIONALE,
        changes: SAMPLE_BASIC_OPS,
        agent: 'Sample agent',
      });

      return {
        issueKey: created.key,
        changesetId: pRes.changesetId,
        note: `Created ${created.key} with a proposal from Sample agent.`,
      };
    } catch (err) {
      if (err instanceof RedlineError) {
        throw new RedlineError(err.code, err.message, {
          details: { ...(err.details ?? {}), issueKey: created.key },
          retryAfterSec: err.retryAfterSec,
        });
      }
      throw err;
    }
  }

  // Scenario on existing redline-sample issue
  const issue = await needView(deps, actor, req.issueKey);
  await needEdit(deps, actor, issue.key);

  if (!issue.labels.includes(SAMPLE_LABEL)) {
    throw new RedlineError('INVALID_INPUT', 'Not a Redline sample issue', {
      details: { issues: [{ path: 'issueKey', message: 'Not a Redline sample issue' }] },
    });
  }

  if (req.scenario === 'basic') {
    const pRes = await propose(deps, actor, 'panel', {
      issueKey: issue.key,
      rationale: SAMPLE_RATIONALE,
      changes: SAMPLE_BASIC_OPS,
      agent: 'Sample agent',
    });
    return {
      issueKey: issue.key,
      changesetId: pRes.changesetId,
      note: `Proposed basic edits on ${issue.key}.`,
    };
  }

  const scenarioOp: Change =
    req.scenario === 'rebase'
      ? {
          field: 'description',
          op: 'replace_text',
          find: 'Workaround: use Chrome until this is fixed.',
          replace: 'Workaround: use Chrome 120 until this is fixed (QA-77).',
        }
      : {
          field: 'description',
          op: 'replace_text',
          find: 'Click on the clck button, checkout hangs',
          replace: 'Click Pay, then wait 5 s for the hang',
        };

  const rationale =
    req.scenario === 'rebase'
      ? 'Simulated colleague update to Notes paragraph (non-overlapping)'
      : 'Simulated colleague rewrite of step 3 (conflicting)';

  const pRes = await propose(deps, actor, 'panel', {
    issueKey: issue.key,
    rationale,
    changes: [scenarioOp],
    agent: 'Simulated colleague',
  });

  const cs = await deps.store.get<Changeset>(keys.cs(issue.id, pRes.changesetId));
  if (!cs) {
    throw new RedlineError('INVALID_INPUT', {
      issues: [{ path: 'changesetId', message: 'Simulated changeset missing' }],
    });
  }

  if (cs.status === 'proposed') {
    const curFs = issueToFieldSet(issue);
    const v = await view(deps, actor, cs, issue, true);
    await merge(deps, actor, {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: tokensForFieldSet(curFs, ['description']),
      expectedResultTokens: v.resultTokens,
    });
  }

  return {
    issueKey: issue.key,
    changesetId: pRes.changesetId,
    note:
      req.scenario === 'rebase'
        ? `Simulated a non-overlapping colleague edit on ${issue.key} (written as you).`
        : `Simulated a conflicting colleague edit on ${issue.key} (written as you).`,
  };
}

