import { blocksOf } from '../adf/blocks';
import { leavesOf, plainOf } from '../adf/plain';
import type { CreateSampleReq, CreateSampleRes } from '../api';
import { RedlineError } from '../errors';
import { keys } from '../keys';
import type { Deps } from '../ports';
import type { Actor, AdfDoc, Change, Changeset } from '../types';
import { needEdit, needView } from './authorize';
import { issueToFieldSet, listAllByPrefix, tokensForFieldSet } from './lock';
import { merge } from './merge';
import { propose } from './propose';
import { view } from './view';

function countExactMatches(doc: AdfDoc | null | undefined, needle: string): number {
  let count = 0;
  for (const b of blocksOf(doc)) {
    for (const l of leavesOf(b.node)) {
      const hay = plainOf(l.leaf);
      let idx = hay.indexOf(needle);
      while (idx !== -1) {
        count++;
        idx = hay.indexOf(needle, idx + 1);
      }
    }
  }
  return count;
}

function pickUniqueLeafText(
  doc: AdfDoc | null | undefined,
  avoidSubstrings: string[] = []
): string | null {
  for (const b of blocksOf(doc)) {
    for (const l of leavesOf(b.node)) {
      const txt = plainOf(l.leaf).trim();
      if (txt.length < 8) continue;
      if (avoidSubstrings.some((s) => txt.includes(s) || s.includes(txt))) continue;
      if (countExactMatches(doc, txt) === 1) return txt;
    }
  }
  return null;
}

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
    const initialAnchor = 'Click on the clck button, checkout hangs';
    let rationale = SAMPLE_RATIONALE;
    let ops: Change[] = SAMPLE_BASIC_OPS;

    if (countExactMatches(issue.description, initialAnchor) !== 1) {
      const mergedAnchor = 'Click the Pay button. Checkout hangs after 5 s';
      const introAnchor = 'Customers on Safari cannot complete checkout.';
      let find: string | null = null;
      let replace = '';

      if (countExactMatches(issue.description, mergedAnchor) === 1) {
        find = mergedAnchor;
        replace = 'Click the Pay button. Checkout times out after 5 s on Safari 17.';
        rationale = 'Clarify Safari 17 checkout timeout behavior';
      } else if (countExactMatches(issue.description, introAnchor) === 1) {
        find = introAnchor;
        replace = 'Customers on Safari 17 cannot complete checkout reliably.';
        rationale = 'Specify Safari 17 in issue summary paragraph';
      } else {
        const dynamicLeaf = pickUniqueLeafText(issue.description);
        if (dynamicLeaf) {
          find = dynamicLeaf;
          replace = dynamicLeaf.endsWith(' [sample]')
            ? dynamicLeaf.replace(/ \[sample\]$/, '')
            : `${dynamicLeaf} [sample]`;
          rationale = 'Propose follow-up text refinement on sample issue';
        }
      }

      if (!find) {
        throw new RedlineError(
          'INVALID_INPUT',
          'No unique text left on this sample issue for a follow-up proposal. Undo an earlier merge or create a fresh sample issue from Redline Home.',
          { details: { issues: [{ path: 'issueKey', message: 'No unique text line in description' }] } }
        );
      }

      ops = [{ field: 'description', op: 'replace_text', find, replace }];
    }

    const pRes = await propose(deps, actor, 'panel', {
      issueKey: issue.key,
      rationale,
      changes: ops,
      agent: 'Sample agent',
    });
    return {
      issueKey: issue.key,
      changesetId: pRes.changesetId,
      note: `Proposed sample edits on ${issue.key}.`,
    };
  }

  let scenarioOp: Change;
  if (req.scenario === 'rebase') {
    const defaultFind = 'Workaround: use Chrome until this is fixed.';
    if (countExactMatches(issue.description, defaultFind) === 1) {
      scenarioOp = {
        field: 'description',
        op: 'replace_text',
        find: defaultFind,
        replace: 'Workaround: use Chrome 120 until this is fixed (QA-77).',
      };
    } else {
      const openCs = (await listAllByPrefix<Changeset>(deps, keys.prefix('cs', issue.id), 50))
        .map((r) => r.value)
        .filter((c) => c.status === 'proposed');
      const avoid = openCs.flatMap((c) =>
        c.ops.flatMap((o) => ('find' in o && typeof o.find === 'string' ? [o.find] : []))
      );
      const safeLeaf = pickUniqueLeafText(issue.description, avoid);
      if (!safeLeaf) {
        throw new RedlineError(
          'INVALID_INPUT',
          'No non-overlapping text paragraph available to simulate a colleague edit.',
          { details: { issues: [{ path: 'scenario', message: 'No non-overlapping block available' }] } }
        );
      }
      scenarioOp = {
        field: 'description',
        op: 'replace_text',
        find: safeLeaf,
        replace: `${safeLeaf} (QA note)`,
      };
    }
  } else {
    const defaultFind = 'Click on the clck button, checkout hangs';
    if (countExactMatches(issue.description, defaultFind) === 1) {
      scenarioOp = {
        field: 'description',
        op: 'replace_text',
        find: defaultFind,
        replace: 'Click Pay, then wait 5 s for the hang',
      };
    } else {
      const openCs = (await listAllByPrefix<Changeset>(deps, keys.prefix('cs', issue.id), 50))
        .map((r) => r.value)
        .filter((c) => c.status === 'proposed')
        .sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
      let conflictTarget: string | null = null;
      for (const c of openCs) {
        for (const op of c.ops) {
          if (op.field === 'description' && op.op === 'replace_text') {
            if (countExactMatches(issue.description, op.find) === 1) {
              conflictTarget = op.find;
              break;
            }
          }
        }
        if (conflictTarget) break;
      }
      if (!conflictTarget) {
        throw new RedlineError(
          'INVALID_INPUT',
          'Click "Try a sample proposal" first (or Undo a merged proposal) so there is an open proposal to conflict with.',
          { details: { issues: [{ path: 'scenario', message: 'No open replace_text proposal found' }] } }
        );
      }
      const colleagueReplacement =
        conflictTarget === 'Colleague rewrote this section directly.'
          ? 'Colleague updated this line independently.'
          : 'Colleague rewrote this section directly.';
      scenarioOp = {
        field: 'description',
        op: 'replace_text',
        find: conflictTarget,
        replace: colleagueReplacement,
      };
    }
  }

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

