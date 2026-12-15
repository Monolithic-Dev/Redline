import { keys } from '../keys.js';
import type { Deps, IssueSnapshot } from '../ports.js';
import type {
  Actor,
  AdfDoc,
  DamageFlag,
  FieldName,
  LastWrite,
  ProjectConfig,
  ProtRecord,
  SnapshotRecord,
  Tokens,
} from '../types.js';
import { readProjectConfig, recordMetric } from '../service/authorize.js';
import { issueToFieldSet, tokensForFieldSet } from '../service/lock.js';
import { detectDamage } from './damage.js';
import { FIELD_ORDER, recordVersion, tokensEqual, type VLastRecord } from './versions.js';

export interface ParsedUpdatedEvent {
  issueId?: string;
  issueKey?: string;
  actorId?: string;
  selfGenerated: boolean;
  jiraUpdated?: string;
}

function asObj(v: unknown): Record<string, unknown> | undefined {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : undefined;
}

function asStr(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
}

/**
 * Tolerant parser accepting all three avi:jira:updated:issue payload shapes
 * and gracefully tolerating missing keys (spikes/V9 & phase 5 T-E02).
 */
export function parseUpdatedEvent(raw: unknown): ParsedUpdatedEvent {
  const root = asObj(raw);
  if (!root) {
    return { selfGenerated: false };
  }

  const issueObj = asObj(root.issue);
  const fieldsObj = asObj(issueObj?.fields);
  const userObj = asObj(root.user);
  const actorObj = asObj(root.actor);
  const contextObj = asObj(root.context);
  const contextIssue = asObj(contextObj?.issue);

  let assocActorId: string | undefined;
  if (Array.isArray(root.associatedUsers) && root.associatedUsers.length > 0) {
    assocActorId = asStr(asObj(root.associatedUsers[0])?.accountId);
  }

  const issueId =
    asStr(issueObj?.id) ??
    asStr(root.issueId) ??
    asStr(contextIssue?.id) ??
    (typeof issueObj?.id === 'number' ? String(issueObj.id) : undefined);

  const issueKey =
    asStr(issueObj?.key) ?? asStr(root.issueKey) ?? asStr(contextIssue?.key);

  const actorId =
    asStr(root.atlassianId) ??
    asStr(userObj?.accountId) ??
    asStr(actorObj?.accountId) ??
    asStr(root.actorId) ??
    assocActorId;

  const selfGenerated = root.selfGenerated === true;
  const jiraUpdated =
    asStr(fieldsObj?.updated) ?? asStr(issueObj?.updated) ?? asStr(root.updated);

  return {
    ...(issueId ? { issueId } : {}),
    ...(issueKey ? { issueKey } : {}),
    ...(actorId ? { actorId } : {}),
    selfGenerated,
    ...(jiraUpdated ? { jiraUpdated } : {}),
  };
}

function matchesExpectedLastWrite(
  expected: Tokens,
  curTokens: Tokens,
  prevTokens: Tokens | undefined
): boolean {
  const expectedEntries = Object.entries(expected).filter(
    ([, val]) => typeof val === 'string' && val.length > 0
  ) as [FieldName, string][];

  if (expectedEntries.length === 0) return false;

  // Every expected field token must match current issue tokens
  for (const [f, tok] of expectedEntries) {
    if (curTokens[f] !== tok) return false;
  }

  // If lastwrite recorded all 4 fields, we already matched all 4.
  if (expectedEntries.length >= FIELD_ORDER.length) return true;

  // Otherwise ensure no untouched field changed independently of our last known version
  if (!prevTokens) return true;
  const expectedSet = new Set<FieldName>(expectedEntries.map(([f]) => f));
  return FIELD_ORDER.every((f) => expectedSet.has(f) || curTokens[f] === prevTokens[f]);
}

export interface RecordChangeOutcome {
  recorded: boolean;
  damaged: boolean;
  versionId?: string;
}

export async function recordChangeAndDamage(
  deps: Deps,
  issue: IssueSnapshot,
  opts: {
    source: 'event' | 'scan';
    actor: Actor | null;
    projectConfig?: ProjectConfig;
  }
): Promise<RecordChangeOutcome> {
  const cfg = opts.projectConfig ?? (await readProjectConfig(deps, issue.projectKey));
  const fs = issueToFieldSet(issue);
  const curTokens = tokensForFieldSet(fs);
  const last = await deps.store.get<VLastRecord>(keys.vlast(issue.id));

  if (last && tokensEqual(last.tokens, curTokens)) {
    return { recorded: false, damaged: false };
  }

  let prevDoc: AdfDoc | null = null;
  if (last?.tokens.description) {
    const prevSnap = await deps.store.get<SnapshotRecord>(keys.snap(last.tokens.description));
    if (prevSnap) {
      prevDoc = JSON.parse(prevSnap.valueJson) as AdfDoc;
    }
  }

  const dmgResult =
    !last || last.tokens.description === curTokens.description
      ? null
      : detectDamage(prevDoc, fs.description, {
          thresholdPct: cfg.damageRemovedPct,
          attachments: issue.attachmentCount,
        });

  const rec = await recordVersion(deps, {
    issue,
    fs,
    tokens: curTokens,
    actor: opts.actor,
    source: opts.source,
    ...(dmgResult
      ? {
          damage: {
            fields: dmgResult.fields,
            lost: dmgResult.lost,
            removedPct: dmgResult.removedPct,
          },
        }
      : {}),
  });

  if (!rec.recorded) {
    return { recorded: false, damaged: false };
  }

  if (dmgResult && rec.previousVersionId) {
    const flag: DamageFlag = {
      issueId: issue.id,
      issueKey: issue.key,
      versionId: rec.versionId,
      previousVersionId: rec.previousVersionId,
      fields: dmgResult.fields,
      lost: dmgResult.lost,
      removedPct: dmgResult.removedPct,
      actor: opts.actor,
      createdAt: rec.version.at,
    };
    await deps.store.set(keys.dmg(issue.id), flag);
    await recordMetric(deps, 'safety.damage');
  }

  await recordMetric(deps, 'safety.versions');
  return {
    recorded: true,
    damaged: Boolean(dmgResult),
    versionId: rec.versionId,
  };
}

export interface HandleEventResult {
  handled: boolean;
  skipped?: string;
  recorded: boolean;
  damaged: boolean;
}

export async function handleIssueUpdated(
  deps: Deps,
  rawEvent: unknown
): Promise<HandleEventResult> {
  const startMs = deps.clock.now().getTime();
  let parsed: ParsedUpdatedEvent = { selfGenerated: false };

  try {
    if (!deps.features.safetyNet) {
      return { handled: false, skipped: 'feature_off', recorded: false, damaged: false };
    }

    parsed = parseUpdatedEvent(rawEvent);

    if (parsed.selfGenerated) {
      return { handled: true, skipped: 'self_generated', recorded: false, damaged: false };
    }

    let issue: IssueSnapshot | undefined;
    let issueId = parsed.issueId;

    if (!issueId) {
      if (!parsed.issueKey) {
        return { handled: false, skipped: 'missing_issue', recorded: false, damaged: false };
      }
      // Missing id: one asApp read resolves id cleanly before checking prot:{id}
      issue = await deps.jira.asApp().getIssue(parsed.issueKey);
      issueId = issue.id;
    }

    // 1. Check prot:{issueId} first: unprotected issues do zero further reads/writes
    const prot = await deps.store.get<ProtRecord>(keys.prot(issueId));
    if (!prot) {
      return { handled: true, skipped: 'unprotected', recorded: false, damaged: false };
    }

    // 2. Check project safetyNetEnabled
    const cfg = await readProjectConfig(deps, prot.projectKey);
    if (!cfg.safetyNetEnabled) {
      return { handled: true, skipped: 'disabled', recorded: false, damaged: false };
    }

    // 3. Self-write guards (lock & pending intent)
    const lock = await deps.store.get(keys.lock(issueId));
    if (lock) {
      return { handled: true, skipped: 'lock', recorded: false, damaged: false };
    }

    const lastWrite = await deps.store.get<LastWrite>(keys.lastwrite(issueId));
    if (lastWrite?.status === 'pending') {
      return { handled: true, skipped: 'lastwrite_pending', recorded: false, damaged: false };
    }

    // 4. Read asApp issue (unless already read when resolving id)
    if (!issue) {
      issue = await deps.jira.asApp().getIssue(issueId);
    }

    const fs = issueToFieldSet(issue);
    const curTokens = tokensForFieldSet(fs);
    const last = await deps.store.get<VLastRecord>(keys.vlast(issue.id));

    if (
      lastWrite?.expectedTokens &&
      matchesExpectedLastWrite(lastWrite.expectedTokens, curTokens, last?.tokens)
    ) {
      return { handled: true, skipped: 'lastwrite_tokens', recorded: false, damaged: false };
    }

    if (last && tokensEqual(last.tokens, curTokens)) {
      return { handled: true, skipped: 'unchanged', recorded: false, damaged: false };
    }

    const actor: Actor | null = parsed.actorId
      ? { accountId: parsed.actorId, kind: 'person' }
      : null;

    const outcome = await recordChangeAndDamage(deps, issue, {
      source: 'event',
      actor,
      projectConfig: cfg,
    });

    await recordMetric(deps, 'event.updated');
    deps.log.info({
      op: 'onIssueUpdated',
      issueId: issue.id,
      recorded: outcome.recorded,
      damaged: outcome.damaged,
      ms: deps.clock.now().getTime() - startMs,
    });

    return {
      handled: true,
      recorded: outcome.recorded,
      damaged: outcome.damaged,
    };
  } catch (err) {
    deps.log.error({
      op: 'onIssueUpdated',
      issueId: parsed.issueId ?? null,
      code: err instanceof Error ? err.name : 'UNKNOWN',
      ms: deps.clock.now().getTime() - startMs,
    });
    return { handled: false, skipped: 'error', recorded: false, damaged: false };
  }
}
