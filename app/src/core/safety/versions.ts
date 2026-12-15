import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import { FIELD_MAX_BYTES, MAX_VERSIONS_PER_ISSUE } from '../limits.js';
import type { Deps, IssueSnapshot } from '../ports.js';
import type {
  Actor,
  AdfDoc,
  FieldName,
  FieldSet,
  ProtRecord,
  SnapshotRecord,
  Tokens,
  VersionRecord,
} from '../types.js';
import { SCHEMA } from '../version.js';
import { issueToFieldSet, listAllByPrefix, tokensForFieldSet } from '../service/lock.js';

export const FIELD_ORDER: readonly FieldName[] = ['description', 'summary', 'labels', 'priority'];
const MAX_TRANSACT_OPS = 25;
const ONE_DAY_MS = 86_400_000;
const encoder = new TextEncoder();

export interface VLastRecord {
  versionId: string;
  tokens: Tokens;
  at: string;
}

export type StoreTxOp =
  | { op: 'set'; key: string; value: unknown; ttlSeconds?: number }
  | { op: 'delete'; key: string };

export function tokensEqual(a: Tokens | undefined, b: Tokens | undefined): boolean {
  if (!a || !b) return false;
  return FIELD_ORDER.every((f) => a[f] === b[f]);
}

export function serializedFieldBytes(val: unknown): { valueJson: string; bytes: number } {
  const valueJson = JSON.stringify(val);
  return {
    valueJson,
    bytes: encoder.encode(valueJson).length,
  };
}

export function checkFieldSizes(fs: FieldSet): void {
  for (const field of FIELD_ORDER) {
    const { bytes } = serializedFieldBytes(fs[field]);
    if (bytes > FIELD_MAX_BYTES) {
      throw new RedlineError('FIELD_TOO_LARGE', {
        field,
        bytes,
        max: FIELD_MAX_BYTES,
      });
    }
  }
}

export interface RecordVersionInput {
  issue: IssueSnapshot;
  fs?: FieldSet;
  tokens?: Tokens;
  actor: Actor | null;
  source: VersionRecord['source'];
  changedFields?: FieldName[];
  changesetId?: string;
  damage?: VersionRecord['damage'];
  skipIfUnchanged?: boolean;
}

export interface PreparedVersionWrite {
  recorded: true;
  versionId: string;
  version: VersionRecord;
  previousVersionId?: string;
  previousTokens?: Tokens;
  coreOps: StoreTxOp[];
  newSnaps: SnapshotRecord[];
  refreshSnaps: SnapshotRecord[];
}

export type PrepareVersionOutcome =
  | { recorded: false; previousVersionId?: string; previousTokens?: Tokens }
  | PreparedVersionWrite;

export async function prepareVersionWrite(
  deps: Deps,
  input: RecordVersionInput
): Promise<PrepareVersionOutcome> {
  const fs = input.fs ?? issueToFieldSet(input.issue);
  const curTokens = input.tokens ?? tokensForFieldSet(fs);
  const last = await deps.store.get<VLastRecord>(keys.vlast(input.issue.id));

  if (input.skipIfUnchanged !== false && last && tokensEqual(last.tokens, curTokens)) {
    return {
      recorded: false,
      previousVersionId: last.versionId,
      previousTokens: last.tokens,
    };
  }

  checkFieldSizes(fs);

  const changedFields =
    input.changedFields ??
    (last ? FIELD_ORDER.filter((f) => last.tokens[f] !== curTokens[f]) : [...FIELD_ORDER]);

  const nowDate = deps.clock.now();
  const nowIso = nowDate.toISOString();
  const nowMs = nowDate.getTime();
  const versionId = deps.ids.ulid();

  const existingSnaps = await Promise.all(
    FIELD_ORDER.map(async (f) => {
      const tok = curTokens[f];
      if (!tok) return { field: f, tok: undefined, existing: undefined };
      const existing = await deps.store.get<SnapshotRecord>(keys.snap(tok));
      return { field: f, tok, existing };
    })
  );

  const newSnaps: SnapshotRecord[] = [];
  const refreshSnaps: SnapshotRecord[] = [];

  for (const { field, tok, existing } of existingSnaps) {
    if (!tok) continue;
    if (!existing) {
      const { valueJson, bytes } = serializedFieldBytes(fs[field]);
      newSnaps.push({
        token: tok,
        field,
        valueJson,
        bytes,
        createdAt: nowIso,
        lastRefAt: nowIso,
      });
    } else if (changedFields.includes(field) || nowMs - Date.parse(existing.lastRefAt) >= ONE_DAY_MS) {
      if (nowMs - Date.parse(existing.lastRefAt) >= ONE_DAY_MS) {
        refreshSnaps.push({ ...existing, lastRefAt: nowIso });
      }
    }
  }

  const version: VersionRecord = {
    schema: SCHEMA,
    versionId,
    issueId: input.issue.id,
    issueKey: input.issue.key,
    at: nowIso,
    jiraUpdated: input.issue.updated,
    tokens: curTokens,
    actor: input.actor,
    source: input.source,
    changedFields,
    ...(input.changesetId ? { changesetId: input.changesetId } : {}),
    ...(input.damage ? { damage: input.damage } : {}),
  };

  const vlastVal: VLastRecord = {
    versionId,
    tokens: curTokens,
    at: nowIso,
  };

  const coreOps: StoreTxOp[] = [
    { op: 'set', key: keys.ver(input.issue.id, versionId), value: version },
    { op: 'set', key: keys.vlast(input.issue.id), value: vlastVal },
  ];

  return {
    recorded: true,
    versionId,
    version,
    previousVersionId: last?.versionId,
    previousTokens: last?.tokens,
    coreOps,
    newSnaps,
    refreshSnaps,
  };
}

export async function enforceVersionCap(deps: Deps, issueId: string): Promise<number> {
  const versions = await listAllByPrefix<VersionRecord>(deps, keys.prefix('ver', issueId), 250);
  if (versions.length <= MAX_VERSIONS_PER_ISSUE) {
    return 0;
  }
  const excess = versions.slice(0, versions.length - MAX_VERSIONS_PER_ISSUE);
  for (const oldVer of excess) {
    await deps.store.delete(oldVer.key);
  }
  return excess.length;
}

export type RecordVersionOutcome =
  | { recorded: false; previousVersionId?: string; previousTokens?: Tokens }
  | {
      recorded: true;
      versionId: string;
      version: VersionRecord;
      previousVersionId?: string;
      previousTokens?: Tokens;
    };

export async function recordVersion(
  deps: Deps,
  input: RecordVersionInput,
  atomicOps: StoreTxOp[] = []
): Promise<RecordVersionOutcome> {
  const prep = await prepareVersionWrite(deps, input);
  if (!prep.recorded) {
    if (atomicOps.length > 0) {
      await deps.store.transact(atomicOps);
    }
    return prep;
  }

  const snapSetOps: StoreTxOp[] = prep.newSnaps.map((snap) => ({
    op: 'set',
    key: keys.snap(snap.token),
    value: snap,
  }));

  const combinedCore = [...atomicOps, ...prep.coreOps];

  if (combinedCore.length + snapSetOps.length <= MAX_TRANSACT_OPS) {
    await deps.store.transact([...combinedCore, ...snapSetOps]);
  } else {
    // Write snapshots first so a crash never leaves a version missing its snapshot
    for (const snap of prep.newSnaps) {
      await deps.store.putIfAbsent(keys.snap(snap.token), snap);
    }
    await deps.store.transact(combinedCore);
  }

  for (const refSnap of prep.refreshSnaps) {
    await deps.store.set(keys.snap(refSnap.token), refSnap);
  }

  await enforceVersionCap(deps, input.issue.id);

  return {
    recorded: true,
    versionId: prep.versionId,
    version: prep.version,
    previousVersionId: prep.previousVersionId,
    previousTokens: prep.previousTokens,
  };
}

export async function ensureBaseline(
  deps: Deps,
  issue: IssueSnapshot,
  source: ProtRecord['source'],
  actor: Actor | null
): Promise<{ protected: true; versionId: string; created: boolean }> {
  const existingProt = await deps.store.get<ProtRecord>(keys.prot(issue.id));
  const existingLast = await deps.store.get<VLastRecord>(keys.vlast(issue.id));
  if (existingProt && existingLast) {
    return { protected: true, versionId: existingLast.versionId, created: false };
  }

  const fs = issueToFieldSet(issue);
  checkFieldSizes(fs);

  const nowIso = deps.clock.now().toISOString();
  const protRecord: ProtRecord = existingProt ?? {
    issueId: issue.id,
    issueKey: issue.key,
    projectKey: issue.projectKey,
    source,
    by: actor,
    protectedAt: nowIso,
    lastScanAt: null,
  };

  if (existingLast && !existingProt) {
    await deps.store.set(keys.prot(issue.id), protRecord);
    return { protected: true, versionId: existingLast.versionId, created: false };
  }

  const res = await recordVersion(
    deps,
    {
      issue,
      fs,
      actor: null,
      source: 'baseline',
      changedFields: [...FIELD_ORDER],
      skipIfUnchanged: false,
    },
    [{ op: 'set', key: keys.prot(issue.id), value: protRecord }]
  );

  if (!res.recorded) {
    return { protected: true, versionId: existingLast?.versionId ?? '', created: false };
  }

  return { protected: true, versionId: res.versionId, created: true };
}

export async function loadVersionFields(
  deps: Deps,
  version: VersionRecord,
  fields?: FieldName[]
): Promise<{ fs: Partial<FieldSet>; missing: FieldName[] }> {
  const target = fields ?? [...FIELD_ORDER];
  const fs: Partial<FieldSet> = {};
  const missing: FieldName[] = [];

  for (const field of target) {
    const tok = version.tokens[field];
    if (!tok) {
      missing.push(field);
      continue;
    }
    const snap = await deps.store.get<SnapshotRecord>(keys.snap(tok));
    if (!snap) {
      missing.push(field);
      continue;
    }
    const parsed = JSON.parse(snap.valueJson) as unknown;
    switch (field) {
      case 'description':
        fs.description = parsed as AdfDoc;
        break;
      case 'summary':
        fs.summary = parsed as string;
        break;
      case 'labels':
        fs.labels = parsed as string[];
        break;
      case 'priority':
        fs.priority = parsed as string | null;
        break;
    }
  }

  return { fs, missing };
}
