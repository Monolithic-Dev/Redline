import { applyResolved } from '../adf/apply.js';
import { canonicalJson, sha256hex } from '../adf/canonical.js';
import { diffFields } from '../adf/diff.js';
import { preserveReport } from '../adf/preserve.js';
import { resolveOp } from '../adf/resolve.js';
import { assessRisk } from '../adf/risk.js';
import type { ProposeResult } from '../api.js';
import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import {
  FIELD_MAX_BYTES,
  MAX_CHANGESETS_PER_ISSUE,
  MAX_FIND_CHARS,
  MAX_MARKDOWN_CHARS,
  MAX_OPEN_PROPOSALS,
  MAX_OPS,
  MAX_RATIONALE_CHARS,
  MAX_REPLACE_CHARS,
} from '../limits.js';
import type { Deps } from '../ports.js';
import type {
  Actor,
  Change,
  Changeset,
  FieldName,
  Tokens,
  Via,
} from '../types.js';
import { SCHEMA } from '../version.js';
import { needView, readProjectConfig, recordMetric, stripControlChars } from './authorize.js';
import {
  acquireLock,
  claimRequest,
  completeRequest,
  issueToFieldSet,
  listAllByPrefix,
  releaseLock,
  releaseRequestClaim,
  tokensForFieldSet,
} from './lock.js';
import { merge } from './merge.js';
import { summaryLine } from './summary.js';

const MAX_AGENT_NAME_CHARS = 60;
const MAX_REQUEST_ID_CHARS = 80;
const MAX_CHANGES_JSON_BYTES = 100_000;
const REQUEST_ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;

export interface ProposeInput {
  issueKey: string;
  rationale: string;
  changesJson?: string;
  changes?: Change[];
  agent?: string;
  requestId?: string;
  baseTokensJson?: string;
}

export interface ProposeOptions {
  autoMergeFn?: (deps: Deps, actor: Actor, changesetId: string) => Promise<void>;
}

function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

function opTargetKey(op: Change): string {
  switch (op.op) {
    case 'replace_text':
      return op.field === 'description'
        ? `description:replace_text:${sha256hex(op.find).slice(0, 8)}`
        : 'summary:replace_text';
    case 'insert_block_after': {
      const anchor = op.afterText ?? op.afterBlockRef ?? op.position ?? '';
      return `description:insert_block_after:${sha256hex(anchor).slice(0, 8)}`;
    }
    case 'delete_block': {
      const anchor = op.blockText ?? op.blockRef ?? '';
      return `description:delete_block:${sha256hex(anchor).slice(0, 8)}`;
    }
    case 'set':
      return `${op.field}:set`;
    case 'add':
      return `labels:add:${op.value}`;
    case 'remove':
      return `labels:remove:${op.value}`;
  }
}

export function targetsCovered(oldOps: Change[], newOps: Change[]): boolean {
  if (oldOps.length === 0) return false;
  const newKeys = new Set(newOps.map(opTargetKey));
  return oldOps.every((op) => newKeys.has(opTargetKey(op)));
}

function validateRawChangeItem(raw: unknown, idx: number, issues: { path: string; message: string }[]): Change | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    issues.push({ path: `changes[${idx}]`, message: 'Change must be an object' });
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const field = obj.field;
  const op = obj.op;

  if (field !== 'description' && field !== 'summary' && field !== 'labels' && field !== 'priority') {
    throw new RedlineError('UNSUPPORTED_FIELD', `Unsupported field: ${String(field)}`, {
      details: { field: String(field), opIndex: idx },
    });
  }

  const validPairs: Record<FieldName, string[]> = {
    description: ['replace_text', 'insert_block_after', 'delete_block'],
    summary: ['set', 'replace_text'],
    priority: ['set'],
    labels: ['add', 'remove'],
  };

  if (typeof op !== 'string' || !validPairs[field].includes(op)) {
    throw new RedlineError('UNSUPPORTED_FIELD', `Operation ${String(op)} is not supported on ${field}`, {
      details: { field, op: String(op), opIndex: idx },
    });
  }

  if (op === 'replace_text') {
    if (typeof obj.find !== 'string' || obj.find.length === 0) {
      issues.push({ path: `changes[${idx}].find`, message: 'find must be a non-empty string' });
    } else if (obj.find.length > MAX_FIND_CHARS) {
      issues.push({ path: `changes[${idx}].find`, message: `find exceeds ${MAX_FIND_CHARS} chars` });
    }
    if (typeof obj.replace !== 'string') {
      issues.push({ path: `changes[${idx}].replace`, message: 'replace must be a string' });
    } else if (obj.replace.length > MAX_REPLACE_CHARS) {
      issues.push({ path: `changes[${idx}].replace`, message: `replace exceeds ${MAX_REPLACE_CHARS} chars` });
    }
    if (typeof obj.find === 'string' && typeof obj.replace === 'string' && obj.find === obj.replace) {
      issues.push({ path: `changes[${idx}].replace`, message: 'find and replace must differ' });
    }
    if (field === 'summary' && typeof obj.replace === 'string' && /[\r\n]/.test(obj.replace)) {
      issues.push({ path: `changes[${idx}].replace`, message: 'summary cannot contain newlines' });
    }
  } else if (op === 'insert_block_after') {
    if (typeof obj.markdown !== 'string' || obj.markdown.length === 0) {
      issues.push({ path: `changes[${idx}].markdown`, message: 'markdown must be a non-empty string' });
    } else if (obj.markdown.length > MAX_MARKDOWN_CHARS) {
      issues.push({ path: `changes[${idx}].markdown`, message: `markdown exceeds ${MAX_MARKDOWN_CHARS} chars` });
    }
    const hasAnchor =
      obj.afterText !== undefined || obj.afterBlockRef !== undefined || obj.position !== undefined;
    if (!hasAnchor) {
      issues.push({
        path: `changes[${idx}]`,
        message: 'insert_block_after requires afterText, afterBlockRef, or position',
      });
    }
    if (obj.afterText !== undefined && (typeof obj.afterText !== 'string' || obj.afterText.length === 0 || obj.afterText.length > MAX_FIND_CHARS)) {
      issues.push({ path: `changes[${idx}].afterText`, message: 'afterText out of range' });
    }
    if (obj.position !== undefined && obj.position !== 'start' && obj.position !== 'end') {
      issues.push({ path: `changes[${idx}].position`, message: 'position must be start or end' });
    }
  } else if (op === 'delete_block') {
    if (obj.blockText === undefined && obj.blockRef === undefined) {
      issues.push({ path: `changes[${idx}]`, message: 'delete_block requires blockText or blockRef' });
    }
    if (obj.blockText !== undefined && (typeof obj.blockText !== 'string' || obj.blockText.length === 0 || obj.blockText.length > MAX_FIND_CHARS)) {
      issues.push({ path: `changes[${idx}].blockText`, message: 'blockText out of range' });
    }
  } else if (op === 'set') {
    if (typeof obj.value !== 'string' || obj.value.trim().length === 0) {
      issues.push({ path: `changes[${idx}].value`, message: 'value must be a non-empty string' });
    } else if (field === 'summary') {
      if (obj.value.length > 255) {
        issues.push({ path: `changes[${idx}].value`, message: 'summary exceeds 255 characters' });
      }
      if (/[\r\n]/.test(obj.value)) {
        issues.push({ path: `changes[${idx}].value`, message: 'summary cannot contain newlines' });
      }
    } else if (obj.value.length > 100) {
      issues.push({ path: `changes[${idx}].value`, message: 'priority exceeds 100 characters' });
    }
  } else if (op === 'add' || op === 'remove') {
    if (typeof obj.value !== 'string' || obj.value.length === 0) {
      issues.push({ path: `changes[${idx}].value`, message: 'label must be non-empty' });
    } else {
      if (op === 'add' && /\s/.test(obj.value)) {
        issues.push({ path: `changes[${idx}].value`, message: 'label cannot contain spaces' });
      }
      if (obj.value.length > 255) {
        issues.push({ path: `changes[${idx}].value`, message: 'label exceeds 255 characters' });
      }
    }
  }

  return raw as Change;
}

export function deriveRequestId(
  accountId: string,
  issueKey: string,
  ops: Change[],
  nowMs: number
): string {
  const bucket = Math.floor(nowMs / (5 * 60 * 1000));
  const digest = sha256hex(
    canonicalJson({ accountId, issueKey, ops, bucket })
  ).slice(0, 16);
  return `rovo:${digest}`;
}

export async function propose(
  deps: Deps,
  actor: Actor,
  via: Via,
  input: ProposeInput,
  options?: ProposeOptions
): Promise<ProposeResult> {
  const issues: { path: string; message: string }[] = [];

  if (!input.issueKey || typeof input.issueKey !== 'string' || !input.issueKey.trim()) {
    issues.push({ path: 'issueKey', message: 'issueKey is required' });
  }

  const rawRationale = typeof input.rationale === 'string' ? stripControlChars(input.rationale) : '';
  if (!rawRationale) {
    issues.push({ path: 'rationale', message: 'rationale is required' });
  } else if (rawRationale.length > MAX_RATIONALE_CHARS) {
    issues.push({ path: 'rationale', message: `rationale exceeds ${MAX_RATIONALE_CHARS} characters` });
  }

  const agentName =
    input.agent && typeof input.agent === 'string'
      ? stripControlChars(input.agent).slice(0, MAX_AGENT_NAME_CHARS) || null
      : null;

  if (input.requestId !== undefined) {
    if (
      typeof input.requestId !== 'string' ||
      input.requestId.length > MAX_REQUEST_ID_CHARS ||
      !REQUEST_ID_RE.test(input.requestId)
    ) {
      issues.push({
        path: 'requestId',
        message: 'requestId must match ^[A-Za-z0-9._:-]{1,80}$',
      });
    }
  }

  let rawChanges: unknown[] = [];
  if (input.changes !== undefined) {
    if (!Array.isArray(input.changes)) {
      issues.push({ path: 'changes', message: 'changes must be an array' });
    } else {
      rawChanges = input.changes;
    }
  } else if (input.changesJson !== undefined) {
    if (typeof input.changesJson !== 'string') {
      issues.push({ path: 'changesJson', message: 'Send changesJson as a string containing a JSON array' });
    } else if (byteLength(input.changesJson) > MAX_CHANGES_JSON_BYTES) {
      issues.push({ path: 'changesJson', message: `changesJson exceeds ${MAX_CHANGES_JSON_BYTES} bytes` });
    } else {
      try {
        const parsed: unknown = JSON.parse(input.changesJson);
        if (!Array.isArray(parsed)) {
          issues.push({
            path: 'changesJson',
            message: 'changesJson must be a string containing a JSON array',
          });
        } else {
          rawChanges = parsed;
        }
      } catch {
        issues.push({
          path: 'changesJson',
          message: 'changesJson is not valid JSON. Send a string containing a JSON array',
        });
      }
    }
  } else {
    issues.push({ path: 'changesJson', message: 'changesJson is required' });
  }

  if (issues.length > 0) {
    throw new RedlineError('INVALID_INPUT', { issues });
  }

  if (rawChanges.length === 0) {
    issues.push({ path: 'changesJson', message: 'At least one change is required' });
  } else if (rawChanges.length > MAX_OPS) {
    issues.push({ path: 'changesJson', message: `At most ${MAX_OPS} operations allowed per changeset` });
  }

  const ops: Change[] = [];
  for (let i = 0; i < rawChanges.length; i++) {
    const validated = validateRawChangeItem(rawChanges[i], i, issues);
    if (validated) ops.push(validated);
  }

  if (issues.length > 0) {
    throw new RedlineError('INVALID_INPUT', { issues });
  }

  let parsedBaseTokens: Tokens | undefined;
  if (input.baseTokensJson !== undefined && input.baseTokensJson.trim().length > 0) {
    try {
      const bt: unknown = JSON.parse(input.baseTokensJson);
      if (typeof bt === 'object' && bt !== null && !Array.isArray(bt)) {
        parsedBaseTokens = bt as Tokens;
      }
    } catch {
      throw new RedlineError('INVALID_INPUT', {
        issues: [{ path: 'baseTokensJson', message: 'baseTokensJson must be a JSON object' }],
      });
    }
  }

  // 2. Request idempotency claim
  const inputHash = sha256hex(
    canonicalJson({ issueKey: input.issueKey, rationale: rawRationale, changes: ops, agent: agentName })
  ).slice(0, 32);

  const effectiveRequestId =
    input.requestId ?? deriveRequestId(actor.accountId, input.issueKey, ops, deps.clock.now().getTime());

  const claim = await claimRequest(deps, effectiveRequestId, inputHash);
  if (!claim.claimed) {
    const { issueId } = (() => {
      const m = /^cs_(\d{1,12})_/.exec(claim.changesetId);
      return { issueId: m?.[1] ?? '' };
    })();
    const liveCs = issueId
      ? await deps.store.get<Changeset>(keys.cs(issueId, claim.changesetId))
      : undefined;
    return {
      ...claim.result,
      status: liveCs?.status ?? claim.result.status,
      idempotent: true,
    };
  }

  let finalizedClaim = false;
  try {
    // 3. Need view & read issue
    const issue = await needView(deps, actor, input.issueKey);
    const baseFs = issueToFieldSet(issue);
    const touchedSet = new Set<FieldName>();
    for (const op of ops) touchedSet.add(op.field);
    const touchedFields = Array.from(touchedSet);
    const baseTokens = tokensForFieldSet(baseFs, touchedFields);

    // 4. Resolve and apply ops sequentially on working copy
    let working = baseFs;
    let insertedBlocksCount = 0;
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i]!;
      try {
        const resolved = resolveOp(working, op, i);
        if (resolved.kind === 'insert') {
          insertedBlocksCount += resolved.nodes.length;
        }
        working = applyResolved(working, resolved);
      } catch (err) {
        if (err instanceof RedlineError && (!err.details || err.details.opIndex === undefined)) {
          throw new RedlineError(err.code, err.message, {
            details: { ...(err.details ?? {}), opIndex: i },
            retryAfterSec: err.retryAfterSec,
          });
        }
        throw err;
      }
    }

    // Validate resulting field constraints & sizes
    if (working.summary.trim().length === 0 || working.summary.length > 255) {
      throw new RedlineError('INVALID_INPUT', {
        issues: [{ path: 'summary', message: 'Resulting summary must be 1..255 characters' }],
      });
    }

    for (const f of touchedFields) {
      const serialized = f === 'description' && working.description.content.length === 0
        ? 'null'
        : JSON.stringify(working[f]);
      const bytes = byteLength(serialized);
      if (bytes > FIELD_MAX_BYTES) {
        throw new RedlineError('FIELD_TOO_LARGE', {
          field: f,
          bytes,
          max: FIELD_MAX_BYTES,
        });
      }
    }

    // 5. Diff, preserve report, risk
    const diff = diffFields(baseFs, working);
    const preserve = preserveReport(baseFs.description, working.description, issue.attachmentCount);

    const descDiff = diff.find((d) => d.field === 'description');
    const blocksTouched = descDiff?.blocks
      ? descDiff.blocks.filter((b) => b.kind !== 'unchanged').length
      : 0;

    const risk = assessRisk({
      ops,
      preserve,
      blocksTouched,
      insertedBlocks: insertedBlocksCount,
      summaryChanged: working.summary !== baseFs.summary,
    });

    // 6. Check caps on this issue
    const existingList = await listAllByPrefix<Changeset>(
      deps,
      keys.prefix('cs', issue.id),
      MAX_CHANGESETS_PER_ISSUE + 1
    );
    const totalCount = existingList.length;
    const openCandidates = existingList.filter(
      (item) => item.value.status === 'proposed' || item.value.status === 'failed'
    );
    if (totalCount >= MAX_CHANGESETS_PER_ISSUE) {
      throw new RedlineError(
        'RATE_LIMITED',
        `Issue has reached the ${MAX_CHANGESETS_PER_ISSUE} total changeset cap`,
        { details: { reason: 'cap', cap: MAX_CHANGESETS_PER_ISSUE, retryAfterSec: 60 }, retryAfterSec: 60 }
      );
    }
    if (openCandidates.length >= MAX_OPEN_PROPOSALS) {
      throw new RedlineError(
        'RATE_LIMITED',
        `Issue has reached the ${MAX_OPEN_PROPOSALS} open proposal cap`,
        { details: { reason: 'cap', cap: MAX_OPEN_PROPOSALS, retryAfterSec: 60 }, retryAfterSec: 60 }
      );
    }

    // Build Changeset record
    const nowIso = deps.clock.now().toISOString();
    const csId = `cs_${issue.id}_${deps.ids.ulid()}`;
    const newCs: Changeset = {
      schema: SCHEMA,
      id: csId,
      issueId: issue.id,
      issueKey: issue.key,
      projectKey: issue.projectKey,
      status: 'proposed',
      via,
      agentName,
      proposedBy: actor,
      rationale: rawRationale,
      requestId: effectiveRequestId,
      inputHash,
      createdAt: nowIso,
      updatedAt: nowIso,
      ops,
      baseTokens,
      risk,
      preserve,
      flags: {},
      events: [{ at: nowIso, type: 'proposed', by: actor }],
    };

    const csBytes = byteLength(JSON.stringify(newCs));
    if (csBytes > FIELD_MAX_BYTES) {
      throw new RedlineError('FIELD_TOO_LARGE', {
        field: 'changeset',
        bytes: csBytes,
        max: FIELD_MAX_BYTES,
      });
    }

    // 7. Supersede older open proposals by same agent & person whose targets are covered
    const toSupersede = openCandidates.filter(
      (item) =>
        item.value.status === 'proposed' &&
        item.value.proposedBy.accountId === actor.accountId &&
        (item.value.agentName ?? null) === agentName &&
        targetsCovered(item.value.ops, ops)
    );

    const writeChangesetAndQueue = async () => {
      const txOps: Array<
        { op: 'set'; key: string; value: unknown; ttlSeconds?: number } | { op: 'delete'; key: string }
      > = [
        { op: 'set', key: keys.cs(issue.id, csId), value: newCs },
        {
          op: 'set',
          key: keys.q(issue.projectKey, 'proposed', csId),
          value: {
            changesetId: csId,
            issueId: issue.id,
            issueKey: issue.key,
            createdAt: nowIso,
          },
        },
      ];

      if (toSupersede.length > 0) {
        for (const cand of toSupersede) {
          const fresh = await deps.store.get<Changeset>(cand.key);
          if (fresh && fresh.status === 'proposed') {
            const supersededRecord: Changeset = {
              ...fresh,
              status: 'superseded',
              updatedAt: nowIso,
              supersededBy: csId,
              events: [
                ...fresh.events,
                { at: nowIso, type: 'superseded', by: actor, note: csId },
              ],
            };
            txOps.push({ op: 'set', key: cand.key, value: supersededRecord });
            txOps.push({ op: 'delete', key: keys.q(fresh.projectKey, 'proposed', fresh.id) });
          }
        }
      }

      // Guard against > 25 transact ops
      if (txOps.length <= 25) {
        await deps.store.transact(txOps);
      } else {
        await deps.store.transact(txOps.slice(0, 2));
        for (let idx = 2; idx < txOps.length; idx += 25) {
          await deps.store.transact(txOps.slice(idx, idx + 25));
        }
      }
    };

    if (toSupersede.length > 0) {
      await acquireLock(deps, issue.id, csId);
      try {
        await writeChangesetAndQueue();
      } finally {
        await releaseLock(deps, issue.id, csId);
      }
    } else {
      await writeChangesetAndQueue();
    }

    // Compute stale baseTokens note
    let changedSinceRead = false;
    if (parsedBaseTokens) {
      for (const f of touchedFields) {
        if (parsedBaseTokens[f] !== undefined && parsedBaseTokens[f] !== baseTokens[f]) {
          changedSinceRead = true;
          break;
        }
      }
    }

    const line = summaryLine(ops);
    const stalePrefix = changedSinceRead ? 'The issue changed since you read it. ' : '';
    let result: ProposeResult = {
      changesetId: csId,
      status: 'proposed',
      riskTier: risk.tier,
      riskReasons: risk.reasons,
      summary: line,
      idempotent: false,
      autoMerged: false,
      nextStep: `${stalePrefix}Nothing has changed in Jira. A person must open ${issue.key} and merge this in the Redline panel. Use get_changeset to check the status.`,
    };

    // Complete idempotency record
    await completeRequest(deps, effectiveRequestId, inputHash, csId, result);
    finalizedClaim = true;
    await recordMetric(deps, 'proposed');

    // Auto-merge policy (T-E05 / E-C20): only Low risk + auto_merge_low + Edit + allowSelfMerge
    if (deps.features.autoMerge) {
      if (options?.autoMergeFn) {
        await options.autoMergeFn(deps, actor, csId);
      } else if (risk.tier === 'low') {
        const cfg = await readProjectConfig(deps, issue.projectKey);
        if (cfg.reviewMode === 'auto_merge_low' && cfg.allowSelfMerge) {
          const perms = await deps.jira.asUser().getPermissions(issue.key);
          if (perms.edit) {
            try {
              await merge(
                deps,
                actor,
                {
                  changesetId: csId,
                  expectedCurrentTokens: baseTokens,
                  expectedResultTokens: tokensForFieldSet(working, touchedFields),
                },
                { auto: true }
              );
            } catch {
              // Auto-merge failure still leaves the proposal saved cleanly as proposed
            }
          }
        }
      }

      const afterAuto = await deps.store.get<Changeset>(keys.cs(issue.id, csId));
      if (afterAuto && afterAuto.status === 'merged') {
        result = {
          ...result,
          status: 'merged',
          autoMerged: true,
          nextStep: `${stalePrefix}Auto-merged low-risk change on ${issue.key}.`,
        };
        await completeRequest(deps, effectiveRequestId, inputHash, csId, result);
      }
    }

    return result;
  } catch (err) {
    if (!finalizedClaim) {
      await releaseRequestClaim(deps, effectiveRequestId);
    }
    throw err;
  }
}
