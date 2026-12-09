import { tokenOf } from '../adf/canonical.js';
import type { ProposeResult } from '../api.js';
import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import { KVS_PAGE, LOCK_TTL_SECONDS, RECONCILE_AFTER_SECONDS } from '../limits.js';
import type { Deps, IssueSnapshot } from '../ports.js';
import type {
  AdfDoc,
  Changeset,
  FieldName,
  FieldSet,
  LastWrite,
  LockRecord,
  ReqRecord,
  Tokens,
} from '../types.js';
import { recordMetric } from './authorize.js';

export const EMPTY_ADF_DOC: AdfDoc = { type: 'doc', version: 1, content: [] };

export function issueToFieldSet(issue: IssueSnapshot): FieldSet {
  return {
    description: issue.description ?? { ...EMPTY_ADF_DOC, content: [] },
    summary: issue.summary,
    labels: [...new Set(issue.labels)].sort(),
    priority: issue.priority,
  };
}

export function tokensForFieldSet(fs: FieldSet, fields?: FieldName[]): Tokens {
  const target: FieldName[] = fields ?? ['description', 'summary', 'labels', 'priority'];
  const tokens: Tokens = {};
  for (const f of target) {
    tokens[f] = tokenOf(f, fs[f]);
  }
  return tokens;
}

export async function listAllByPrefix<T>(
  deps: Deps,
  prefix: string,
  maxItems = 500
): Promise<{ key: string; value: T }[]> {
  const out: { key: string; value: T }[] = [];
  let cursor: string | undefined;
  do {
    const page = await deps.store.list<T>(prefix, { limit: KVS_PAGE, cursor });
    for (const item of page.items) {
      out.push(item);
      if (out.length >= maxItems) return out;
    }
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

export async function acquireLock(deps: Deps, issueId: string, holder: string): Promise<void> {
  const at = deps.clock.now().toISOString();
  const acquired = await deps.store.putIfAbsent(
    keys.lock(issueId),
    { holder, at } satisfies LockRecord,
    { ttlSeconds: LOCK_TTL_SECONDS }
  );
  if (!acquired) {
    throw new RedlineError('RATE_LIMITED', 'Issue write lock is held', {
      details: { reason: 'lock', retryAfterSec: 2 },
      retryAfterSec: 2,
    });
  }
}

export async function releaseLock(deps: Deps, issueId: string, holder: string): Promise<void> {
  try {
    const cur = await deps.store.get<LockRecord>(keys.lock(issueId));
    if (cur && cur.holder === holder) {
      await deps.store.delete(keys.lock(issueId));
    }
  } catch {
    // Best effort release in finally
  }
}

export async function writeIntent(
  deps: Deps,
  issueId: string,
  intent: Omit<LastWrite, 'status' | 'startedAt'>
): Promise<void> {
  const startedAt = deps.clock.now().toISOString();
  await deps.store.set(
    keys.lastwrite(issueId),
    {
      ...intent,
      status: 'pending',
      startedAt,
    } satisfies LastWrite,
    { ttlSeconds: 3600 }
  );
}

export async function clearIntent(deps: Deps, issueId: string): Promise<void> {
  try {
    await deps.store.delete(keys.lastwrite(issueId));
  } catch {
    // Best effort cleanup
  }
}

export type ClaimOutcome =
  | { claimed: true }
  | { claimed: false; result: ProposeResult; changesetId: string };

export async function claimRequest(
  deps: Deps,
  requestId: string,
  inputHash: string
): Promise<ClaimOutcome> {
  const key = keys.req(requestId);
  const nowIso = deps.clock.now().toISOString();
  const created = await deps.store.putIfAbsent(
    key,
    { state: 'claimed', inputHash, at: nowIso } satisfies ReqRecord,
    { ttlSeconds: 86400 }
  );

  if (created) {
    return { claimed: true };
  }

  const existing = await deps.store.get<ReqRecord>(key);
  if (!existing) {
    // Expired/deleted right between putIfAbsent and get; retry claim once
    const retry = await deps.store.putIfAbsent(
      key,
      { state: 'claimed', inputHash, at: nowIso } satisfies ReqRecord,
      { ttlSeconds: 86400 }
    );
    if (retry) return { claimed: true };
    throw new RedlineError('RATE_LIMITED', 'Request is already in flight', {
      details: { reason: 'in-flight', retryAfterSec: 2 },
      retryAfterSec: 2,
    });
  }

  if (existing.inputHash !== inputHash) {
    throw new RedlineError('REQUEST_ID_REUSED', {
      changesetId: existing.changesetId ?? null,
    });
  }

  if (existing.state === 'done' && existing.result && existing.changesetId) {
    return {
      claimed: false,
      changesetId: existing.changesetId,
      result: existing.result as ProposeResult,
    };
  }

  // State is claimed with matching hash: check if abandoned (> LOCK_TTL_SECONDS)
  const ageSec = (deps.clock.now().getTime() - Date.parse(existing.at)) / 1000;
  if (ageSec > LOCK_TTL_SECONDS) {
    await deps.store.set(
      key,
      { state: 'claimed', inputHash, at: nowIso } satisfies ReqRecord,
      { ttlSeconds: 86400 }
    );
    return { claimed: true };
  }

  throw new RedlineError('RATE_LIMITED', 'Duplicate request is currently in flight', {
    details: { reason: 'in-flight', retryAfterSec: 2 },
    retryAfterSec: 2,
  });
}

export async function completeRequest(
  deps: Deps,
  requestId: string,
  inputHash: string,
  changesetId: string,
  result: ProposeResult
): Promise<void> {
  await deps.store.set(
    keys.req(requestId),
    {
      state: 'done',
      changesetId,
      inputHash,
      result,
      at: deps.clock.now().toISOString(),
    } satisfies ReqRecord,
    { ttlSeconds: 86400 }
  );
}

export async function releaseRequestClaim(deps: Deps, requestId: string): Promise<void> {
  try {
    await deps.store.delete(keys.req(requestId));
  } catch {
    // Best effort cleanup
  }
}

export async function reconcile(
  deps: Deps,
  issueId: string,
  useAppClient = false
): Promise<{ reconciled: boolean; outcome?: 'recovered' | 'dropped' }> {
  const lwKey = keys.lastwrite(issueId);
  const lw = await deps.store.get<LastWrite>(lwKey);
  if (!lw || lw.status !== 'pending') {
    return { reconciled: false };
  }

  const lk = await deps.store.get<LockRecord>(keys.lock(issueId));
  if (lk) {
    return { reconciled: false };
  }

  const ageSec = (deps.clock.now().getTime() - Date.parse(lw.startedAt)) / 1000;
  if (ageSec < RECONCILE_AFTER_SECONDS) {
    return { reconciled: false };
  }

  const client = useAppClient ? deps.jira.asApp() : deps.jira.asUser();
  const issue = await client.getIssue(issueId);
  const fs = issueToFieldSet(issue);
  const fieldsToCheck = Object.keys(lw.expectedTokens) as FieldName[];
  const actualTokens = tokensForFieldSet(fs, fieldsToCheck);

  const tokensMatch =
    fieldsToCheck.length > 0 &&
    fieldsToCheck.every((f) => actualTokens[f] === lw.expectedTokens[f]);

  if (!tokensMatch) {
    await deps.store.delete(lwKey);
    return { reconciled: true, outcome: 'dropped' };
  }

  const csKey = keys.cs(issueId, lw.changesetId);
  const cs = await deps.store.get<Changeset>(csKey);
  const nowIso = deps.clock.now().toISOString();

  if (cs) {
    const oldQueueKey = keys.q(cs.projectKey, cs.status, cs.id);
    if (lw.kind === 'merge' && (cs.status === 'proposed' || cs.status === 'failed')) {
      const updated: Changeset = {
        ...cs,
        status: 'merged',
        updatedAt: nowIso,
        merge: cs.merge ?? {
          by: cs.proposedBy,
          at: nowIso,
          auto: false,
          partial: false,
          appliedOps: cs.ops.map((_, idx) => idx),
          skippedOps: [],
          resultTokens: lw.expectedTokens,
          risk: cs.risk,
          preserve: cs.preserve,
          verification: {
            ok: true,
            normalizedByJira: false,
            interleaved: false,
            checkedAt: nowIso,
          },
          patches: {},
          recovered: true,
        },
        events: [
          ...cs.events,
          { at: nowIso, type: 'recovered', note: 'Reconciled pending write' },
        ],
      };
      if (updated.merge) {
        updated.merge = { ...updated.merge, recovered: true };
      }
      await deps.store.transact([
        { op: 'set', key: csKey, value: updated },
        { op: 'delete', key: oldQueueKey },
      ]);
    } else if (lw.kind === 'revert' && cs.status === 'merged') {
      const updated: Changeset = {
        ...cs,
        status: 'reverted',
        updatedAt: nowIso,
        revert: cs.revert ?? {
          by: cs.proposedBy,
          at: nowIso,
          partial: false,
          skipped: [],
          resultTokens: lw.expectedTokens,
          verification: {
            ok: true,
            normalizedByJira: false,
            interleaved: false,
            checkedAt: nowIso,
          },
        },
        events: [
          ...cs.events,
          { at: nowIso, type: 'recovered', note: 'Reconciled pending revert' },
        ],
      };
      await deps.store.set(csKey, updated);
    }
  }

  await deps.store.set(
    lwKey,
    { ...lw, status: 'done', finishedAt: nowIso } satisfies LastWrite,
    { ttlSeconds: 3600 }
  );
  await recordMetric(deps, 'reconcile_recovered');
  return { reconciled: true, outcome: 'recovered' };
}
