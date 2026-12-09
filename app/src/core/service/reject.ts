import type { RejectReq, StatusRes, WithdrawReq } from '../api.js';
import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import { MAX_COMMENT_CHARS } from '../limits.js';
import type { Deps } from '../ports.js';
import type { Actor, Changeset } from '../types.js';
import { needEdit, needView, parseChangesetId, recordMetric, stripControlChars } from './authorize.js';
import { acquireLock, releaseLock } from './lock.js';
import { summarize } from './summary.js';

export async function reject(
  deps: Deps,
  actor: Actor,
  req: RejectReq
): Promise<StatusRes> {
  const { issueId } = parseChangesetId(req.changesetId);
  const comment = typeof req.comment === 'string' ? stripControlChars(req.comment) : '';
  if (!comment || comment.length > MAX_COMMENT_CHARS) {
    throw new RedlineError('INVALID_INPUT', {
      issues: [
        {
          path: 'comment',
          message: `Comment must be between 1 and ${MAX_COMMENT_CHARS} characters`,
        },
      ],
    });
  }

  await needView(deps, actor, issueId);
  await needEdit(deps, actor, issueId);

  const lockHolder = `${req.changesetId}:reject:${deps.ids.ulid()}`;
  await acquireLock(deps, issueId, lockHolder);
  try {
    const csKey = keys.cs(issueId, req.changesetId);
    const cs = await deps.store.get<Changeset>(csKey);
    if (!cs) {
      throw new RedlineError('INVALID_INPUT', {
        issues: [{ path: 'changesetId', message: 'Changeset not found' }],
      });
    }
    if (cs.status !== 'proposed' && cs.status !== 'failed') {
      throw new RedlineError('NOT_PROPOSED', { status: cs.status });
    }

    const nowIso = deps.clock.now().toISOString();
    const updated: Changeset = {
      ...cs,
      status: 'rejected',
      updatedAt: nowIso,
      review: { by: actor, at: nowIso, comment },
      events: [...cs.events, { at: nowIso, type: 'rejected', by: actor, note: comment }],
    };

    await deps.store.transact([
      { op: 'set', key: csKey, value: updated },
      { op: 'delete', key: keys.q(cs.projectKey, cs.status, cs.id) },
    ]);
    await recordMetric(deps, 'rejected');

    return { changeset: summarize(updated) };
  } finally {
    await releaseLock(deps, issueId, lockHolder);
  }
}

export async function withdraw(
  deps: Deps,
  actor: Actor,
  req: WithdrawReq
): Promise<StatusRes> {
  const { issueId } = parseChangesetId(req.changesetId);
  await needView(deps, actor, issueId);

  const lockHolder = `${req.changesetId}:withdraw:${deps.ids.ulid()}`;
  await acquireLock(deps, issueId, lockHolder);
  try {
    const csKey = keys.cs(issueId, req.changesetId);
    const cs = await deps.store.get<Changeset>(csKey);
    if (!cs) {
      throw new RedlineError('INVALID_INPUT', {
        issues: [{ path: 'changesetId', message: 'Changeset not found' }],
      });
    }
    if (cs.status !== 'proposed' && cs.status !== 'failed') {
      throw new RedlineError('NOT_PROPOSED', { status: cs.status });
    }
    if (cs.proposedBy.accountId !== actor.accountId) {
      throw new RedlineError('PERMISSION_DENIED', { needs: 'proposer' });
    }

    const nowIso = deps.clock.now().toISOString();
    const updated: Changeset = {
      ...cs,
      status: 'withdrawn',
      updatedAt: nowIso,
      events: [...cs.events, { at: nowIso, type: 'withdrawn', by: actor }],
    };

    await deps.store.transact([
      { op: 'set', key: csKey, value: updated },
      { op: 'delete', key: keys.q(cs.projectKey, cs.status, cs.id) },
    ]);
    await recordMetric(deps, 'withdrawn');

    return { changeset: summarize(updated) };
  } finally {
    await releaseLock(deps, issueId, lockHolder);
  }
}

export async function supersede(
  deps: Deps,
  actor: Actor,
  oldChangesetId: string,
  newChangesetId: string
): Promise<StatusRes> {
  const { issueId } = parseChangesetId(oldChangesetId);
  const lockHolder = `${oldChangesetId}:supersede:${deps.ids.ulid()}`;
  await acquireLock(deps, issueId, lockHolder);
  try {
    const csKey = keys.cs(issueId, oldChangesetId);
    const cs = await deps.store.get<Changeset>(csKey);
    if (!cs) {
      throw new RedlineError('INVALID_INPUT', {
        issues: [{ path: 'changesetId', message: 'Changeset not found' }],
      });
    }
    if (cs.status !== 'proposed' && cs.status !== 'failed') {
      throw new RedlineError('NOT_PROPOSED', { status: cs.status });
    }

    const nowIso = deps.clock.now().toISOString();
    const updated: Changeset = {
      ...cs,
      status: 'superseded',
      updatedAt: nowIso,
      supersededBy: newChangesetId,
      events: [
        ...cs.events,
        { at: nowIso, type: 'superseded', by: actor, note: newChangesetId },
      ],
    };

    await deps.store.transact([
      { op: 'set', key: csKey, value: updated },
      { op: 'delete', key: keys.q(cs.projectKey, cs.status, cs.id) },
    ]);

    return { changeset: summarize(updated) };
  } finally {
    await releaseLock(deps, issueId, lockHolder);
  }
}
