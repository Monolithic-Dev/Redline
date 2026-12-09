import { tokenOf } from '../adf/canonical.js';
import { verifyWrite } from '../adf/merge.js';
import { planRevert } from '../adf/patches.js';
import type { RevertReq, RevertRes } from '../api.js';
import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import { MAX_VERSIONS_PER_ISSUE } from '../limits.js';
import type { Deps, FieldWrite } from '../ports.js';
import type {
  Actor,
  Changeset,
  FieldName,
  FieldSet,
  LastWrite,
  ProtRecord,
  SnapshotRecord,
  Tokens,
  VersionRecord,
} from '../types.js';
import { SCHEMA } from '../version.js';
import { parseChangesetId, recordMetric } from './authorize.js';
import {
  acquireLock,
  clearIntent,
  issueToFieldSet,
  listAllByPrefix,
  releaseLock,
  tokensForFieldSet,
  writeIntent,
} from './lock.js';
import { summarize } from './summary.js';

function buildRevertWrite(
  cur: FieldSet,
  next: FieldSet
): { fieldWrite: FieldWrite; writtenFields: FieldName[] } {
  const fieldWrite: FieldWrite = {};
  const writtenFields: FieldName[] = [];

  if (tokenOf('description', cur.description) !== tokenOf('description', next.description)) {
    fieldWrite.description = next.description.content.length === 0 ? null : next.description;
    writtenFields.push('description');
  }
  if (cur.summary !== next.summary) {
    fieldWrite.summary = next.summary;
    writtenFields.push('summary');
  }
  if (cur.priority !== next.priority && next.priority !== null) {
    fieldWrite.priority = next.priority;
    writtenFields.push('priority');
  }
  const added = next.labels.filter((l) => !cur.labels.includes(l));
  const removed = cur.labels.filter((l) => !next.labels.includes(l));
  if (added.length > 0) fieldWrite.labelsAdd = added;
  if (removed.length > 0) fieldWrite.labelsRemove = removed;
  if (added.length > 0 || removed.length > 0) {
    writtenFields.push('labels');
  }

  return { fieldWrite, writtenFields };
}

export async function revert(
  deps: Deps,
  actor: Actor,
  req: RevertReq
): Promise<RevertRes> {
  const { issueId } = parseChangesetId(req.changesetId);

  // Step 1: Authorize
  const perms = await deps.jira.asUser().getPermissions(issueId);
  if (!perms.browse) {
    throw new RedlineError('ISSUE_NOT_FOUND');
  }
  if (!perms.edit) {
    throw new RedlineError('PERMISSION_DENIED', { needs: 'edit' });
  }

  const lockHolder = `${req.changesetId}:revert:${deps.ids.ulid()}`;
  await acquireLock(deps, issueId, lockHolder);

  try {
    const csKey = keys.cs(issueId, req.changesetId);
    const cs = await deps.store.get<Changeset>(csKey);
    if (!cs) {
      throw new RedlineError('INVALID_INPUT', {
        issues: [{ path: 'changesetId', message: 'Changeset not found' }],
      });
    }
    if (cs.status !== 'merged' || !cs.merge) {
      throw new RedlineError('NOT_PROPOSED', { status: cs.status });
    }

    // Step 3: Read issue
    const curIssue = await deps.jira.asUser().getIssue(issueId);
    const t0 = curIssue.updated;
    const curFs = issueToFieldSet(curIssue);
    const allCurTokens = tokensForFieldSet(curFs);

    for (const [field, expected] of Object.entries(req.expectedCurrentTokens) as [
      FieldName,
      string | undefined,
    ][]) {
      if (expected !== undefined && allCurTokens[field] !== expected) {
        throw new RedlineError('STALE_VIEW', {
          field,
          expected,
          actual: allCurTokens[field],
        });
      }
    }

    // Step 4: Plan revert
    const patches = cs.merge.patches;
    const revPlan = planRevert(curFs, patches, req.resolutions);
    const resFs: FieldSet = {
      ...revPlan.result,
      labels: [...revPlan.result.labels],
    };

    const conflictOps: Array<{ index: number; key: string; reason: string; detail: string }> = [];
    const skipped: number[] = [];

    for (const ps of revPlan.patchStates) {
      if (ps.state === 'conflict') {
        conflictOps.push({
          index: ps.index,
          key: `description:${ps.index}`,
          reason: 'CONFLICT',
          detail: 'The block was edited after this change was merged',
        });
      } else if (ps.note === 'keep-current') {
        skipped.push(ps.index);
      }
    }

    let nextIdx = (patches.description ?? []).length;
    if (patches.summary) {
      if (curFs.summary !== patches.summary.after && curFs.summary !== patches.summary.before) {
        const resChoice = req.resolutions?.summary;
        if (resChoice === 'force-revert') {
          resFs.summary = patches.summary.before;
        } else if (resChoice === 'keep-current') {
          skipped.push(nextIdx);
        } else {
          conflictOps.push({
            index: nextIdx,
            key: 'summary',
            reason: 'CONFLICT',
            detail: 'Summary was edited after this change was merged',
          });
        }
      }
      nextIdx++;
    }

    if (patches.priority) {
      if (curFs.priority !== patches.priority.after && curFs.priority !== patches.priority.before) {
        const resChoice = req.resolutions?.priority;
        if (resChoice === 'force-revert') {
          resFs.priority = patches.priority.before;
        } else if (resChoice === 'keep-current') {
          skipped.push(nextIdx);
        } else {
          conflictOps.push({
            index: nextIdx,
            key: 'priority',
            reason: 'CONFLICT',
            detail: 'Priority was changed after this change was merged',
          });
        }
      }
    }

    if (conflictOps.length > 0) {
      throw new RedlineError('CONFLICT', { ops: conflictOps });
    }

    const { fieldWrite, writtenFields } = buildRevertWrite(curFs, resFs);
    if (writtenFields.length === 0) {
      throw new RedlineError('ALREADY_APPLIED');
    }

    const expectedResTokens = tokensForFieldSet(resFs, writtenFields);
    for (const f of writtenFields) {
      const exp = req.expectedResultTokens[f];
      if (exp !== undefined && exp !== expectedResTokens[f]) {
        throw new RedlineError('STALE_VIEW', {
          field: f,
          expected: exp,
          actual: expectedResTokens[f],
        });
      }
    }

    // Step 5: Write intent
    await writeIntent(deps, issueId, {
      kind: 'revert',
      changesetId: cs.id,
      expectedTokens: expectedResTokens,
    });

    // Step 6: Pre-write updated check
    const preWriteUpdated = await deps.jira.asUser().getUpdated(issueId);
    if (preWriteUpdated !== t0) {
      await clearIntent(deps, issueId);
      throw new RedlineError('INTERLEAVED');
    }

    // Step 7: Write to Jira (failed revert keeps status merged!)
    let timedOut = false;
    try {
      await deps.jira.asUser().putFields(issueId, fieldWrite);
    } catch (err) {
      if (err instanceof RedlineError && err.code === 'RATE_LIMITED') {
        await clearIntent(deps, issueId);
        throw err;
      }
      if (
        err instanceof RedlineError &&
        (err.code === 'JIRA_WRITE_FAILED' || err.code === 'PERMISSION_DENIED')
      ) {
        const failIso = deps.clock.now().toISOString();
        const finalErr =
          err.code === 'PERMISSION_DENIED'
            ? new RedlineError('JIRA_WRITE_FAILED', err.message, {
                details: { status: 403, messages: [err.message] },
              })
            : err;
        const withFailEvent: Changeset = {
          ...cs,
          updatedAt: failIso,
          events: [
            ...cs.events,
            { at: failIso, type: 'failed', by: actor, note: `Revert failed: ${finalErr.message}` },
          ],
        };
        await deps.store.set(csKey, withFailEvent);
        await clearIntent(deps, issueId);
        throw finalErr;
      }
      timedOut = true;
    }

    // Step 8: Read back & verify
    const backIssue = await deps.jira.asUser().getIssue(issueId);
    const backFs = issueToFieldSet(backIssue);
    const verCheck = verifyWrite(resFs, backFs, writtenFields);

    if (timedOut && !verCheck.ok) {
      const failIso = deps.clock.now().toISOString();
      const msg = 'Revert write timed out and Jira does not match expected fields';
      await deps.store.set(csKey, {
        ...cs,
        updatedAt: failIso,
        events: [...cs.events, { at: failIso, type: 'failed', by: actor, note: msg }],
      } satisfies Changeset);
      await clearIntent(deps, issueId);
      throw new RedlineError('JIRA_WRITE_FAILED', msg, {
        details: { status: 504, messages: [msg] },
      });
    }

    const changelog = await deps.jira.asUser().getChangelogSince(issueId, t0);
    const writtenSet = new Set<string>(writtenFields);
    const interleaved =
      changelog.filter((entry) => entry.fields.some((f) => writtenSet.has(f))).length > 1;

    const nowIso = deps.clock.now().toISOString();
    const verification = {
      ok: verCheck.ok,
      normalizedByJira: Boolean(verCheck.normalizedByJira),
      interleaved,
      checkedAt: nowIso,
    };

    const actualResultTokens: Tokens = tokensForFieldSet(backFs, writtenFields);
    const isPartial = skipped.length > 0;

    const revertedCs: Changeset = {
      ...cs,
      status: 'reverted',
      updatedAt: nowIso,
      revert: {
        by: actor,
        at: nowIso,
        partial: isPartial,
        skipped,
        resultTokens: actualResultTokens,
        verification,
      },
      events: [
        ...cs.events,
        { at: nowIso, type: 'reverted', by: actor },
        ...(interleaved ? [{ at: nowIso, type: 'flagged' as const, note: 'Interleaved during revert' }] : []),
      ],
    };

    // Step 9: Finalize
    const txOps: Array<
      { op: 'set'; key: string; value: unknown; ttlSeconds?: number } | { op: 'delete'; key: string }
    > = [{ op: 'set', key: csKey, value: revertedCs }];

    const prot = await deps.store.get<ProtRecord>(keys.prot(issueId));
    if (prot) {
      const versionId = deps.ids.ulid();
      const allBackTokens = tokensForFieldSet(backFs);
      const verRecord: VersionRecord = {
        schema: SCHEMA,
        versionId,
        issueId,
        issueKey: backIssue.key,
        at: nowIso,
        jiraUpdated: backIssue.updated,
        tokens: allBackTokens,
        actor,
        source: 'redline-revert',
        changedFields: writtenFields,
        changesetId: cs.id,
      };
      txOps.push({ op: 'set', key: keys.ver(issueId, versionId), value: verRecord });
      txOps.push({
        op: 'set',
        key: keys.vlast(issueId),
        value: { versionId, tokens: allBackTokens, at: nowIso },
      });

      for (const f of writtenFields) {
        const tok = allBackTokens[f];
        if (!tok) continue;
        const valueJson = JSON.stringify(backFs[f]);
        const bytes = new TextEncoder().encode(valueJson).length;
        const snap: SnapshotRecord = {
          token: tok,
          field: f,
          valueJson,
          bytes,
          createdAt: nowIso,
          lastRefAt: nowIso,
        };
        txOps.push({ op: 'set', key: keys.snap(tok), value: snap });
      }
    }

    await deps.store.transact(txOps);

    if (prot) {
      const versions = await listAllByPrefix<VersionRecord>(deps, keys.prefix('ver', issueId), 200);
      if (versions.length > MAX_VERSIONS_PER_ISSUE) {
        const excess = versions.slice(0, versions.length - MAX_VERSIONS_PER_ISSUE);
        for (const oldVer of excess) {
          await deps.store.delete(oldVer.key);
        }
      }
    }

    await deps.store.set(
      keys.lastwrite(issueId),
      {
        kind: 'revert',
        changesetId: cs.id,
        expectedTokens: expectedResTokens,
        status: 'done',
        startedAt: nowIso,
        finishedAt: nowIso,
      } satisfies LastWrite,
      { ttlSeconds: 3600 }
    );
    await recordMetric(deps, 'reverted');

    return {
      changeset: summarize(revertedCs),
      revertedFields: writtenFields,
      partial: isPartial,
      skipped,
      verification,
    };
  } finally {
    await releaseLock(deps, issueId, lockHolder);
  }
}
