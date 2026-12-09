import { z } from 'zod';
import type {
  GetChangesetRes,
  ListChangesetsRes,
  MergeRes,
  ProposeFromPanelRes,
  RevertRes,
  StatusRes,
} from '../core/api.js';
import { RedlineError } from '../core/errors.js';
import { keys } from '../core/keys.js';
import { needEdit, needView, parseChangesetId } from '../core/service/authorize.js';
import { listAllByPrefix, reconcile } from '../core/service/lock.js';
import { merge } from '../core/service/merge.js';
import { propose } from '../core/service/propose.js';
import { reject, withdraw } from '../core/service/reject.js';
import { revert } from '../core/service/revert.js';
import { toPublicChangeset } from '../core/service/summary.js';
import { view, viewList } from '../core/service/view.js';
import type { Change, Changeset } from '../core/types.js';
import { SCHEMA } from '../core/version.js';
import type { DepsFactory, GuardedHandler } from './guard.js';
import { guard } from './guard.js';

const statusEnum = z.enum([
  'proposed',
  'merged',
  'rejected',
  'withdrawn',
  'superseded',
  'reverted',
  'failed',
]);

const tokensSchema = z
  .object({
    description: z.string().optional(),
    summary: z.string().optional(),
    labels: z.string().optional(),
    priority: z.string().optional(),
  })
  .strict();

export const listChangesetsSchema = z
  .object({
    issueKey: z.string().min(1),
    status: statusEnum.optional(),
    limit: z.number().int().min(1).max(50).optional(),
    cursor: z.string().optional(),
  })
  .strict();

export const getChangesetSchema = z
  .object({
    changesetId: z.string().min(1),
  })
  .strict();

export const proposeFromPanelSchema = z
  .object({
    issueKey: z.string().min(1),
    rationale: z.string().min(1),
    changes: z.array(z.record(z.string(), z.unknown())).min(1),
    requestId: z.string().optional(),
  })
  .strict();

export const mergeChangesetSchema = z
  .object({
    changesetId: z.string().min(1),
    expectedCurrentTokens: tokensSchema,
    expectedResultTokens: tokensSchema,
    partial: z.boolean().optional(),
  })
  .strict();

export const rejectChangesetSchema = z
  .object({
    changesetId: z.string().min(1),
    comment: z.string(),
  })
  .strict();

export const withdrawChangesetSchema = z
  .object({
    changesetId: z.string().min(1),
  })
  .strict();

export const revertChangesetSchema = z
  .object({
    changesetId: z.string().min(1),
    expectedCurrentTokens: tokensSchema,
    expectedResultTokens: tokensSchema,
    resolutions: z.record(z.string(), z.enum(['keep-current', 'force-revert'])).optional(),
  })
  .strict();

export function makeChangesetResolvers(depsFactory?: DepsFactory): {
  listChangesets: GuardedHandler<ListChangesetsRes>;
  getChangeset: GuardedHandler<GetChangesetRes>;
  proposeFromPanel: GuardedHandler<ProposeFromPanelRes>;
  mergeChangeset: GuardedHandler<MergeRes>;
  rejectChangeset: GuardedHandler<StatusRes>;
  withdrawChangeset: GuardedHandler<StatusRes>;
  revertChangeset: GuardedHandler<RevertRes>;
} {
  return {
    listChangesets: guard(
      'listChangesets',
      listChangesetsSchema,
      async (req, { deps, actor }) => {
        const issue = await needView(deps, actor, req.issueKey);
        const raw = await listAllByPrefix<Changeset>(deps, keys.prefix('cs', issue.id), 100);
        const filtered = raw
          .map((r) => r.value)
          .filter((cs) => cs.schema === SCHEMA && (!req.status || cs.status === req.status));
        const sorted = viewList(filtered);

        const limit = req.limit ?? 20;
        const offset = req.cursor ? Number.parseInt(req.cursor, 10) : 0;
        const start = Number.isFinite(offset) && offset >= 0 ? offset : 0;
        const items = sorted.slice(start, start + limit);
        const nextIdx = start + items.length;
        const nextCursor = nextIdx < sorted.length ? String(nextIdx) : undefined;

        return { items, ...(nextCursor !== undefined ? { nextCursor } : {}) };
      },
      depsFactory
    ),

    getChangeset: guard(
      'getChangeset',
      getChangesetSchema,
      async (req, { deps, actor }) => {
        const { issueId } = parseChangesetId(req.changesetId);
        const issue = await needView(deps, actor, issueId);
        await reconcile(deps, issue.id);

        const cs = await deps.store.get<Changeset>(keys.cs(issue.id, req.changesetId));
        if (!cs) {
          throw new RedlineError('INVALID_INPUT', {
            issues: [{ path: 'changesetId', message: 'Changeset not found' }],
          });
        }

        const perms = await deps.jira.asUser().getPermissions(issue.key);
        const csView = await view(deps, actor, cs, issue, perms.edit);
        return {
          changeset: toPublicChangeset(cs),
          view: csView,
        };
      },
      depsFactory
    ),

    proposeFromPanel: guard(
      'proposeFromPanel',
      proposeFromPanelSchema,
      async (req, { deps, actor }) => {
        await needView(deps, actor, req.issueKey);
        await needEdit(deps, actor, req.issueKey);
        return propose(deps, actor, 'panel', {
          issueKey: req.issueKey,
          rationale: req.rationale,
          changes: req.changes as unknown as Change[],
          requestId: req.requestId,
        });
      },
      depsFactory
    ),

    mergeChangeset: guard(
      'mergeChangeset',
      mergeChangesetSchema,
      (req, { deps, actor }) => merge(deps, actor, req),
      depsFactory
    ),

    rejectChangeset: guard(
      'rejectChangeset',
      rejectChangesetSchema,
      (req, { deps, actor }) => reject(deps, actor, req),
      depsFactory
    ),

    withdrawChangeset: guard(
      'withdrawChangeset',
      withdrawChangesetSchema,
      (req, { deps, actor }) => withdraw(deps, actor, req),
      depsFactory
    ),

    revertChangeset: guard(
      'revertChangeset',
      revertChangesetSchema,
      (req, { deps, actor }) => revert(deps, actor, req),
      depsFactory
    ),
  };
}
