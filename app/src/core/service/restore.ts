import { tokenOf } from '../adf/canonical.js';
import { verifyWrite } from '../adf/merge.js';
import { derivePatches } from '../adf/patches.js';
import { preserveReport } from '../adf/preserve.js';
import { assessRisk } from '../adf/risk.js';
import type { RestoreReq, RestoreRes } from '../api.js';
import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import type { Deps, FieldWrite } from '../ports.js';
import { FIELD_ORDER, loadVersionFields, recordVersion, type StoreTxOp } from '../safety/versions.js';
import type {
  Actor,
  Changeset,
  FieldName,
  FieldSet,
  LastWrite,
  ProtRecord,
  Tokens,
  VersionRecord,
} from '../types.js';
import { SCHEMA } from '../version.js';
import { needEdit, needView, readProjectConfig, recordMetric } from './authorize.js';
import {
  acquireLock,
  clearIntent,
  issueToFieldSet,
  releaseLock,
  tokensForFieldSet,
  writeIntent,
} from './lock.js';
import { summarize } from './summary.js';

function buildRestoreWrite(
  cur: FieldSet,
  target: FieldSet,
  fields: FieldName[]
): { fieldWrite: FieldWrite; writtenFields: FieldName[] } {
  const fieldWrite: FieldWrite = {};
  const writtenFields: FieldName[] = [];

  for (const field of fields) {
    if (tokenOf(field, cur[field]) === tokenOf(field, target[field])) {
      continue;
    }
    switch (field) {
      case 'description':
        fieldWrite.description = target.description.content.length === 0 ? null : target.description;
        writtenFields.push('description');
        break;
      case 'summary':
        fieldWrite.summary = target.summary;
        writtenFields.push('summary');
        break;
      case 'priority':
        if (target.priority !== null) {
          fieldWrite.priority = target.priority;
          writtenFields.push('priority');
        }
        break;
      case 'labels': {
        const curSet = new Set(cur.labels);
        const nextSet = new Set(target.labels);
        const labelsAdd = target.labels.filter((l) => !curSet.has(l));
        const labelsRemove = cur.labels.filter((l) => !nextSet.has(l));
        if (labelsAdd.length > 0) fieldWrite.labelsAdd = labelsAdd;
        if (labelsRemove.length > 0) fieldWrite.labelsRemove = labelsRemove;
        if (labelsAdd.length > 0 || labelsRemove.length > 0) writtenFields.push('labels');
        break;
      }
    }
  }

  return { fieldWrite, writtenFields };
}

export async function restoreVersion(
  deps: Deps,
  actor: Actor,
  req: RestoreReq
): Promise<RestoreRes> {
  const issue = await needView(deps, actor, req.issueKey);
  await needEdit(deps, actor, issue.key);
  const cfg = await readProjectConfig(deps, issue.projectKey);
  if (!deps.features.safetyNet || !cfg.safetyNetEnabled) {
    throw new RedlineError('INVALID_INPUT', 'The safety net is off for this project');
  }

  const issueId = issue.id;
  const changesetId = `cs_${issueId}_${deps.ids.ulid()}`;

  await acquireLock(deps, issueId, changesetId);
  try {
    const curIssue = await deps.jira.asUser().getIssue(issueId);
    const t0 = curIssue.updated;
    const curFs = issueToFieldSet(curIssue);
    const curTokens = tokensForFieldSet(curFs);

    for (const [field, expected] of Object.entries(req.expectedCurrentTokens) as [
      FieldName,
      string | undefined,
    ][]) {
      if (expected !== undefined && curTokens[field] !== expected) {
        throw new RedlineError('STALE_VIEW', {
          field,
          expected,
          actual: curTokens[field],
        });
      }
    }

    const version = await deps.store.get<VersionRecord>(keys.ver(issueId, req.versionId));
    if (!version) {
      throw new RedlineError('INVALID_INPUT', 'Version not found', {
        details: { issues: [{ path: 'versionId', message: 'Version not found' }] },
      });
    }

    const requestedFields =
      req.fields && req.fields.length > 0
        ? req.fields
        : FIELD_ORDER.filter((f) => curTokens[f] !== version.tokens[f]);

    if (requestedFields.length === 0) {
      throw new RedlineError('ALREADY_APPLIED');
    }

    const loaded = await loadVersionFields(deps, version, requestedFields);
    if (loaded.missing.length > 0) {
      throw new RedlineError('INVALID_INPUT', 'That version can no longer be restored');
    }

    const resFs: FieldSet = {
      description: loaded.fs.description ?? curFs.description,
      summary: loaded.fs.summary ?? curFs.summary,
      labels: loaded.fs.labels ?? curFs.labels,
      priority: loaded.fs.priority !== undefined ? loaded.fs.priority : curFs.priority,
    };

    const { fieldWrite, writtenFields } = buildRestoreWrite(curFs, resFs, requestedFields);
    if (writtenFields.length === 0) {
      throw new RedlineError('ALREADY_APPLIED');
    }

    const patches = derivePatches(curFs, resFs);
    const preserve = preserveReport(curFs.description, resFs.description, curIssue.attachmentCount);
    const descPatches = patches.description ?? [];
    const risk = assessRisk({
      ops: [],
      preserve,
      blocksTouched: descPatches.length,
      insertedBlocks: descPatches.filter((p) => p.kind === 'insert').length,
      summaryChanged: writtenFields.includes('summary'),
    });

    const expectedResultTokens: Tokens = tokensForFieldSet(resFs, writtenFields);

    await writeIntent(deps, issueId, {
      kind: 'restore',
      changesetId,
      expectedTokens: expectedResultTokens,
    });

    const preWriteUpdated = await deps.jira.asUser().getUpdated(issueId);
    if (preWriteUpdated !== t0) {
      await clearIntent(deps, issueId);
      throw new RedlineError('INTERLEAVED');
    }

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
        await clearIntent(deps, issueId);
        throw err.code === 'PERMISSION_DENIED'
          ? new RedlineError('JIRA_WRITE_FAILED', err.message, {
              details: { status: 403, messages: [err.message] },
            })
          : err;
      }
      timedOut = true;
    }

    const backIssue = await deps.jira.asUser().getIssue(issueId);
    const backFs = issueToFieldSet(backIssue);
    const verCheck = verifyWrite(resFs, backFs, writtenFields);

    if (timedOut && !verCheck.ok) {
      const msg = 'Restore write timed out and Jira does not match expected fields';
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

    const restoreChangeset: Changeset = {
      schema: SCHEMA,
      id: changesetId,
      issueId,
      issueKey: backIssue.key,
      projectKey: backIssue.projectKey,
      status: 'merged',
      via: 'safety-net',
      agentName: null,
      proposedBy: actor,
      rationale: `Restore version from ${version.at}`,
      requestId: null,
      inputHash: tokenOf('summary', `${changesetId}:${req.versionId}`),
      createdAt: nowIso,
      updatedAt: nowIso,
      ops: [],
      baseTokens: tokensForFieldSet(curFs, writtenFields),
      risk,
      preserve,
      restore: {
        versionId: version.versionId,
        fields: writtenFields,
      },
      merge: {
        by: actor,
        at: nowIso,
        auto: false,
        partial: false,
        appliedOps: [],
        skippedOps: [],
        resultTokens: tokensForFieldSet(backFs, writtenFields),
        risk,
        preserve,
        verification,
        patches,
      },
      flags: interleaved ? { interleaved: true } : {},
      events: [
        { at: nowIso, type: 'merged', by: actor, note: `Restored version from ${version.at}` },
        ...(interleaved
          ? [{ at: nowIso, type: 'flagged' as const, note: 'Interleaved during restore' }]
          : []),
      ],
    };

    const txOps: StoreTxOp[] = [
      { op: 'set', key: keys.cs(issueId, changesetId), value: restoreChangeset },
    ];

    const prot = await deps.store.get<ProtRecord>(keys.prot(issueId));
    if (prot) {
      await recordVersion(
        deps,
        {
          issue: backIssue,
          fs: backFs,
          actor,
          source: 'restore',
          changedFields: writtenFields,
          changesetId,
          skipIfUnchanged: false,
        },
        txOps
      );
    } else {
      await deps.store.transact(txOps);
    }

    await deps.store.set(
      keys.lastwrite(issueId),
      {
        kind: 'restore',
        changesetId,
        expectedTokens: expectedResultTokens,
        status: 'done',
        startedAt: nowIso,
        finishedAt: nowIso,
      } satisfies LastWrite,
      { ttlSeconds: 3600 }
    );
    await recordMetric(deps, 'restored');

    return {
      changeset: summarize(restoreChangeset),
      restoredFields: writtenFields,
      verification,
    };
  } finally {
    await releaseLock(deps, issueId, changesetId);
  }
}
