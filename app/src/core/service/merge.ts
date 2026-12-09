import { canonicalJson, tokenOf } from '../adf/canonical.js';
import { verifyWrite } from '../adf/merge.js';
import { derivePatches } from '../adf/patches.js';
import { preserveReport } from '../adf/preserve.js';
import { assessRisk } from '../adf/risk.js';
import type { MergeReq, MergeRes } from '../api.js';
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
import { parseChangesetId, readProjectConfig, recordMetric } from './authorize.js';
import {
  acquireLock,
  clearIntent,
  issueToFieldSet,
  listAllByPrefix,
  releaseLock,
  tokensForFieldSet,
  writeIntent,
} from './lock.js';
import { planMerge } from './plan.js';
import { summarize } from './summary.js';

export interface MergeOptions {
  auto?: boolean;
}

function buildFieldWrite(
  cur: FieldSet,
  next: FieldSet,
  touchedFields: FieldName[]
): { fieldWrite: FieldWrite; writtenFields: FieldName[] } {
  const fieldWrite: FieldWrite = {};
  const writtenFields: FieldName[] = [];

  for (const f of touchedFields) {
    if (f === 'description') {
      if (tokenOf('description', cur.description) !== tokenOf('description', next.description)) {
        fieldWrite.description = next.description.content.length === 0 ? null : next.description;
        writtenFields.push('description');
      }
    } else if (f === 'summary') {
      if (cur.summary !== next.summary) {
        fieldWrite.summary = next.summary;
        writtenFields.push('summary');
      }
    } else if (f === 'priority') {
      if (cur.priority !== next.priority && next.priority !== null) {
        fieldWrite.priority = next.priority;
        writtenFields.push('priority');
      }
    } else if (f === 'labels') {
      const added = next.labels.filter((l) => !cur.labels.includes(l));
      const removed = cur.labels.filter((l) => !next.labels.includes(l));
      if (added.length > 0) fieldWrite.labelsAdd = added;
      if (removed.length > 0) fieldWrite.labelsRemove = removed;
      if (added.length > 0 || removed.length > 0) {
        writtenFields.push('labels');
      }
    }
  }

  return { fieldWrite, writtenFields };
}

function assertPreserveInvariant(
  deps: Deps,
  cur: FieldSet,
  result: FieldSet,
  patches: ReturnType<typeof derivePatches>,
  ops: Changeset['ops']
): void {
  const blockPatches = patches.description ?? [];
  const untouchedBeforeCount = cur.description.content.length -
    blockPatches.filter((p) => p.kind === 'replace' || p.kind === 'delete').length;
  const untouchedAfterCount = result.description.content.length -
    blockPatches.filter((p) => p.kind === 'replace' || p.kind === 'insert').length;

  if (untouchedBeforeCount !== untouchedAfterCount) {
    deps.log.error({ op: 'merge', code: 'PRESERVE_VIOLATION', reason: 'block_count_mismatch' });
    throw new RedlineError('PRESERVE_VIOLATION');
  }

  const preserve = preserveReport(cur.description, result.description);
  const hadDeleteBlock = ops.some((o) => o.field === 'description' && o.op === 'delete_block');
  const hadUnknownLoss = !hadDeleteBlock && (preserve.lost.unknown ?? 0) > 0;
  if (hadUnknownLoss) {
    deps.log.error({ op: 'merge', code: 'PRESERVE_VIOLATION', reason: 'unknown_node_lost' });
    throw new RedlineError('PRESERVE_VIOLATION');
  }

  for (const node of result.description.content) {
    if (canonicalJson(node).length === 0) {
      throw new RedlineError('PRESERVE_VIOLATION');
    }
  }
}

async function markChangesetFailed(
  deps: Deps,
  cs: Changeset,
  code: RedlineError['code'],
  message: string
): Promise<void> {
  const nowIso = deps.clock.now().toISOString();
  const failedCs: Changeset = {
    ...cs,
    status: 'failed',
    updatedAt: nowIso,
    failure: { at: nowIso, code, message },
    events: [...cs.events, { at: nowIso, type: 'failed', note: `${code}: ${message}` }],
  };

  const txOps: Array<
    { op: 'set'; key: string; value: unknown; ttlSeconds?: number } | { op: 'delete'; key: string }
  > = [
    { op: 'set', key: keys.cs(cs.issueId, cs.id), value: failedCs },
    {
      op: 'set',
      key: keys.q(cs.projectKey, 'failed', cs.id),
      value: {
        changesetId: cs.id,
        issueId: cs.issueId,
        issueKey: cs.issueKey,
        createdAt: cs.createdAt,
      },
    },
  ];
  if (cs.status === 'proposed') {
    txOps.push({ op: 'delete', key: keys.q(cs.projectKey, 'proposed', cs.id) });
  }
  await deps.store.transact(txOps);
}

export async function merge(
  deps: Deps,
  actor: Actor,
  req: MergeReq,
  options?: MergeOptions
): Promise<MergeRes> {
  const { issueId } = parseChangesetId(req.changesetId);

  // Step 1: Authorize BEFORE acquiring lock
  const perms = await deps.jira.asUser().getPermissions(issueId);
  if (!perms.browse) {
    throw new RedlineError('ISSUE_NOT_FOUND');
  }
  if (!perms.edit) {
    throw new RedlineError('PERMISSION_DENIED', { needs: 'edit' });
  }

  const lockHolder = `${req.changesetId}:${deps.ids.ulid()}`;
  // Step 2: Acquire per-issue mutex
  await acquireLock(deps, issueId, lockHolder);

  try {
    // Re-read changeset inside lock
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

    const cfg = await readProjectConfig(deps, cs.projectKey);
    if (!cfg.allowSelfMerge && cs.proposedBy.accountId === actor.accountId) {
      throw new RedlineError('SELF_MERGE_BLOCKED');
    }

    if (req.partial && !deps.features.partialMerge) {
      throw new RedlineError('INVALID_INPUT', {
        issues: [{ path: 'partial', message: 'Partial merge feature is disabled' }],
      });
    }

    // Step 3: Read current issue as user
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

    // Step 4: Plan merge against current content
    const plan = planMerge(curFs, cs.ops, cs.baseTokens);

    if (plan.allApplied) {
      throw new RedlineError('ALREADY_APPLIED');
    }

    if (plan.conflict && (!req.partial || plan.applied.length === 0)) {
      throw new RedlineError('CONFLICT', {
        ops: plan.opStates
          .filter((s) => s.state === 'conflict')
          .map((s) => ({ index: s.index, reason: s.reason, detail: s.detail })),
      });
    }

    for (const f of plan.touchedFields) {
      const expRes = req.expectedResultTokens[f];
      if (expRes !== undefined && expRes !== plan.resultTokens[f]) {
        throw new RedlineError('STALE_VIEW', {
          field: f,
          expected: expRes,
          actual: plan.resultTokens[f],
        });
      }
    }

    const patches = derivePatches(curFs, plan.result);
    assertPreserveInvariant(deps, curFs, plan.result, patches, cs.ops);

    const { fieldWrite, writtenFields } = buildFieldWrite(curFs, plan.result, plan.touchedFields);
    if (writtenFields.length === 0) {
      throw new RedlineError('ALREADY_APPLIED');
    }

    // Compute planned preserve & risk for the actual merged changes
    const preserve = preserveReport(curFs.description, plan.result.description, curIssue.attachmentCount);
    const appliedOpsList = plan.applied.map((idx) => cs.ops[idx]!).filter(Boolean);
    const descPatches = patches.description ?? [];
    const blocksTouched = descPatches.length;
    const insertedBlocks = descPatches.filter((p) => p.kind === 'insert').length;
    const risk = assessRisk({
      ops: appliedOpsList,
      preserve,
      blocksTouched,
      insertedBlocks,
      summaryChanged: writtenFields.includes('summary'),
    });

    // Step 5: Write intent
    await writeIntent(deps, issueId, {
      kind: 'merge',
      changesetId: cs.id,
      expectedTokens: plan.resultTokens,
    });

    // Step 6: Pre-write updated timestamp check
    const preWriteUpdated = await deps.jira.asUser().getUpdated(issueId);
    if (preWriteUpdated !== t0) {
      await clearIntent(deps, issueId);
      throw new RedlineError('INTERLEAVED');
    }

    // Step 7: Write touched fields to Jira (asUser ONLY; never retry PUT)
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
        const finalErr =
          err.code === 'PERMISSION_DENIED'
            ? new RedlineError('JIRA_WRITE_FAILED', err.message, {
                details: { status: 403, messages: [err.message] },
              })
            : err;
        await markChangesetFailed(deps, cs, 'JIRA_WRITE_FAILED', finalErr.message);
        await clearIntent(deps, issueId);
        throw finalErr;
      }
      // Network/timeout: fall through to step 8 read-back check
      timedOut = true;
    }

    // Step 8: Read back & verify
    const backIssue = await deps.jira.asUser().getIssue(issueId);
    const backFs = issueToFieldSet(backIssue);
    const verCheck = verifyWrite(plan.result, backFs, writtenFields);

    if (timedOut && !verCheck.ok) {
      const msg = 'Write call timed out and Jira does not show expected changes';
      const timeoutErr = new RedlineError('JIRA_WRITE_FAILED', msg, {
        details: { status: 504, messages: [msg] },
      });
      await markChangesetFailed(deps, cs, 'JIRA_WRITE_FAILED', msg);
      await clearIntent(deps, issueId);
      throw timeoutErr;
    }

    const changelog = await deps.jira.asUser().getChangelogSince(issueId, t0);
    const writtenSet = new Set<string>(writtenFields);
    const competingEntries = changelog.filter((entry) =>
      entry.fields.some((f) => writtenSet.has(f))
    );
    const interleaved = competingEntries.length > 1;

    const checkedAt = deps.clock.now().toISOString();
    const verification = {
      ok: verCheck.ok,
      normalizedByJira: Boolean(verCheck.normalizedByJira),
      interleaved,
      checkedAt,
    };

    const actualResultTokens: Tokens = { ...plan.resultTokens };
    for (const f of writtenFields) {
      actualResultTokens[f] = tokenOf(f, backFs[f]);
    }

    const isPartial = Boolean(req.partial && plan.skipped.length > 0);
    const nowIso = deps.clock.now().toISOString();

    const events = [
      ...cs.events,
      { at: nowIso, type: 'merged' as const, by: actor },
      ...(interleaved
        ? [{ at: nowIso, type: 'flagged' as const, note: 'Interleaved changelog entries detected' }]
        : []),
    ];

    const mergedCs: Changeset = {
      ...cs,
      status: 'merged',
      updatedAt: nowIso,
      merge: {
        by: actor,
        at: nowIso,
        auto: Boolean(options?.auto),
        partial: isPartial,
        appliedOps: plan.applied,
        skippedOps: plan.skipped.map((s) => ({ index: s.index, reason: s.reason })),
        resultTokens: plan.resultTokens,
        risk,
        preserve,
        verification,
        patches,
      },
      flags: {
        ...cs.flags,
        ...(interleaved ? { interleaved: true } : {}),
      },
      events,
    };

    // Step 9: Finalize in one transact
    const oldQueueKey = keys.q(cs.projectKey, cs.status, cs.id);
    const txOps: Array<
      { op: 'set'; key: string; value: unknown; ttlSeconds?: number } | { op: 'delete'; key: string }
    > = [
      { op: 'set', key: csKey, value: mergedCs },
      { op: 'delete', key: oldQueueKey },
    ];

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
        source: 'redline-merge',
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

    const doneIntent: LastWrite = {
      kind: 'merge',
      changesetId: cs.id,
      expectedTokens: plan.resultTokens,
      status: 'done',
      startedAt: nowIso,
      finishedAt: nowIso,
    };
    await deps.store.set(keys.lastwrite(issueId), doneIntent, { ttlSeconds: 3600 });
    await recordMetric(deps, 'merged');

    return {
      changeset: summarize(mergedCs),
      mergedFields: writtenFields,
      partial: isPartial,
      skipped: plan.skipped.map((s) => ({ index: s.index, reason: s.reason })),
      verification,
    };
  } finally {
    await releaseLock(deps, issueId, lockHolder);
  }
}
