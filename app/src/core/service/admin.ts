import type {
  DiagnosticsRes,
  ExportHistoryRes,
  PurgeDataReq,
  PurgeDataRes,
} from '../api.js';
import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import { DEFAULT_RETENTION_DAYS } from '../limits.js';
import type { Deps } from '../ports.js';
import { PURGE_BUDGET } from '../safety/scan.js';
import type {
  Actor,
  Changeset,
  MetricsRecord,
  ProtRecord,
  SnapshotRecord,
  VersionRecord,
} from '../types.js';
import { CONTRACT_VERSION, SCHEMA } from '../version.js';
import { needProjectAdmin, readProjectConfig } from './authorize.js';
import { listAllByPrefix } from './lock.js';
import { countProtectedInProject } from './settings.js';

const MAX_EXPORT_BYTES = 2 * 1024 * 1024;
const DAY_MS = 86_400_000;
const encoder = new TextEncoder();

export async function exportHistory(
  deps: Deps,
  actor: Actor,
  projectKey: string
): Promise<ExportHistoryRes> {
  if (!deps.features.exportPurge) {
    throw new RedlineError('INVALID_INPUT', 'Export and purge are disabled');
  }
  await needProjectAdmin(deps, actor, projectKey);

  const [config, rawCs, rawVer] = await Promise.all([
    readProjectConfig(deps, projectKey),
    listAllByPrefix<Changeset>(deps, keys.prefix('cs'), 10_000),
    listAllByPrefix<VersionRecord>(deps, keys.prefix('ver'), 10_000),
  ]);

  const changesets = rawCs
    .map((item) => item.value)
    .filter((cs) => cs.projectKey === projectKey);
  const versions = rawVer
    .map((item) => item.value)
    .filter((ver) => ver.issueKey.split('-')[0] === projectKey);

  const payload = {
    exportVersion: 1,
    exportedAt: deps.clock.now().toISOString(),
    projectKey,
    config,
    changesets,
    versions,
  };

  const json = JSON.stringify(payload, null, 2);
  const bytes = encoder.encode(json).length;
  if (bytes > MAX_EXPORT_BYTES) {
    throw new RedlineError(
      'FIELD_TOO_LARGE',
      'Export exceeds 2 MB; export again after a purge',
      { details: { bytes, max: MAX_EXPORT_BYTES } }
    );
  }

  return {
    json,
    bytes,
    changesets: changesets.length,
    versions: versions.length,
  };
}

export async function purgeData(
  deps: Deps,
  actor: Actor,
  req: PurgeDataReq
): Promise<PurgeDataRes> {
  if (!deps.features.exportPurge) {
    throw new RedlineError('INVALID_INPUT', 'Export and purge are disabled');
  }
  await needProjectAdmin(deps, actor, req.projectKey);

  if (req.scope === 'all' && req.confirm !== 'DELETE') {
    throw new RedlineError('INVALID_INPUT', 'Confirmation must equal DELETE', {
      details: { issues: [{ path: 'confirm', message: 'Type DELETE to confirm' }] },
    });
  }

  const deleted = { changesets: 0, versions: 0, snapshots: 0, other: 0 };
  let totalDeleted = 0;

  const tryDelete = async (key: string, bucket: keyof typeof deleted): Promise<boolean> => {
    if (totalDeleted >= PURGE_BUDGET) return false;
    await deps.store.delete(key);
    deleted[bucket]++;
    totalDeleted++;
    return true;
  };

  if (req.scope === 'expired') {
    const cfg = await readProjectConfig(deps, req.projectKey);
    const retentionDays = cfg.retentionDays ?? DEFAULT_RETENTION_DAYS;
    const nowMs = deps.clock.now().getTime();

    const allCs = await listAllByPrefix<Changeset>(deps, keys.prefix('cs'), 10_000);
    for (const item of allCs) {
      if (item.value.projectKey !== req.projectKey) continue;
      if (nowMs - Date.parse(item.value.updatedAt) < retentionDays * DAY_MS) continue;
      if (!(await tryDelete(item.key, 'changesets'))) {
        return { deleted, done: false };
      }
      if (item.value.status === 'proposed' || item.value.status === 'failed') {
        const qKey = keys.q(item.value.projectKey, item.value.status, item.value.id);
        if (await deps.store.get(qKey)) {
          if (!(await tryDelete(qKey, 'other'))) {
            return { deleted, done: false };
          }
        }
      }
    }

    const allVer = await listAllByPrefix<VersionRecord>(deps, keys.prefix('ver'), 10_000);
    const expiredTokens = new Set<string>();
    for (const item of allVer) {
      if (item.value.issueKey.split('-')[0] !== req.projectKey) continue;
      if (nowMs - Date.parse(item.value.at) < retentionDays * DAY_MS) continue;
      for (const tok of Object.values(item.value.tokens)) {
        if (tok) expiredTokens.add(tok);
      }
    }

    for (const tok of expiredTokens) {
      const snapKey = keys.snap(tok);
      const snap = await deps.store.get<SnapshotRecord>(snapKey);
      if (snap && nowMs - Date.parse(snap.lastRefAt) >= retentionDays * DAY_MS) {
        if (!(await tryDelete(snapKey, 'snapshots'))) {
          return { deleted, done: false };
        }
      }
    }

    for (const item of allVer) {
      if (item.value.issueKey.split('-')[0] !== req.projectKey) continue;
      if (nowMs - Date.parse(item.value.at) < retentionDays * DAY_MS) continue;
      if (!(await tryDelete(item.key, 'versions'))) {
        return { deleted, done: false };
      }
    }

    return { deleted, done: true };
  }

  // scope === 'all'
  const [allVer, allProt, allCs, allQ] = await Promise.all([
    listAllByPrefix<VersionRecord>(deps, keys.prefix('ver'), 10_000),
    listAllByPrefix<ProtRecord>(deps, keys.prefix('prot'), 10_000),
    listAllByPrefix<Changeset>(deps, keys.prefix('cs'), 10_000),
    listAllByPrefix<unknown>(deps, keys.prefix('q', req.projectKey), 10_000),
  ]);

  const projectVers = allVer.filter((v) => v.value.issueKey.split('-')[0] === req.projectKey);
  const projectProts = allProt.filter((p) => p.value.projectKey === req.projectKey);
  const projectCs = allCs.filter((c) => c.value.projectKey === req.projectKey);

  const issueIds = new Set<string>();
  const snapTokens = new Set<string>();
  for (const v of projectVers) {
    issueIds.add(v.value.issueId);
    for (const tok of Object.values(v.value.tokens)) {
      if (tok) snapTokens.add(tok);
    }
  }
  for (const p of projectProts) issueIds.add(p.value.issueId);
  for (const c of projectCs) issueIds.add(c.value.issueId);

  // 1. Delete snapshots BEFORE versions so unfinished batches keep snapshot token references discoverable
  for (const tok of snapTokens) {
    const snapKey = keys.snap(tok);
    if (await deps.store.get(snapKey)) {
      if (!(await tryDelete(snapKey, 'snapshots'))) {
        return { deleted, done: false };
      }
    }
  }

  // 2. Delete versions
  for (const v of projectVers) {
    if (!(await tryDelete(v.key, 'versions'))) {
      return { deleted, done: false };
    }
  }

  // 3. Delete per-issue safety records (prot, vlast, dmg)
  for (const id of issueIds) {
    for (const key of [keys.prot(id), keys.vlast(id), keys.dmg(id)]) {
      if (await deps.store.get(key)) {
        if (!(await tryDelete(key, 'other'))) {
          return { deleted, done: false };
        }
      }
    }
  }

  // 4. Delete changesets & queue entries
  for (const c of projectCs) {
    if (!(await tryDelete(c.key, 'changesets'))) {
      return { deleted, done: false };
    }
  }
  for (const q of allQ) {
    if (!(await tryDelete(q.key, 'other'))) {
      return { deleted, done: false };
    }
  }

  // 5. Finally delete cfg:{projectKey}
  const cfgKey = keys.cfg(req.projectKey);
  if (await deps.store.get(cfgKey)) {
    if (!(await tryDelete(cfgKey, 'other'))) {
      return { deleted, done: false };
    }
  }

  return { deleted, done: true };
}

export async function getDiagnostics(
  deps: Deps,
  actor: Actor,
  projectKey: string
): Promise<DiagnosticsRes> {
  if (!deps.features.settingsPage) {
    throw new RedlineError('INVALID_INPUT', 'Diagnostics are disabled');
  }
  await needProjectAdmin(deps, actor, projectKey);

  const checks: DiagnosticsRes['checks'] = [];

  // Check 1: KVS probe (write, read, delete)
  const kvsStart = deps.clock.now().getTime();
  try {
    const probeKey = keys.req(`diag-probe-${deps.ids.ulid()}`);
    await deps.store.set(probeKey, { probe: true }, { ttlSeconds: 60 });
    const got = await deps.store.get<{ probe: boolean }>(probeKey);
    await deps.store.delete(probeKey);
    checks.push({
      name: 'kvs',
      ok: Boolean(got?.probe),
      ms: deps.clock.now().getTime() - kvsStart,
    });
  } catch (err) {
    checks.push({
      name: 'kvs',
      ok: false,
      ms: deps.clock.now().getTime() - kvsStart,
      detail: err instanceof Error ? err.name : 'KVS error',
    });
  }

  // Check 2: Jira issue read (newest open changeset or project issue)
  const qItems = await listAllByPrefix<{ issueKey: string }>(
    deps,
    keys.prefix('q', projectKey, 'proposed'),
    200
  );
  const readStart = deps.clock.now().getTime();
  try {
    let targetKey = qItems[0]?.value.issueKey;
    if (!targetKey) {
      const search = await deps.jira
        .asUser()
        .searchIssues(`project = ${projectKey} ORDER BY updated DESC`, { limit: 1 });
      targetKey = search.issues[0]?.key;
    }
    if (!targetKey) {
      checks.push({
        name: 'jira-read',
        ok: true,
        ms: deps.clock.now().getTime() - readStart,
        detail: 'no issue',
      });
    } else {
      await deps.jira.asUser().getIssue(targetKey, ['summary']);
      checks.push({
        name: 'jira-read',
        ok: true,
        ms: deps.clock.now().getTime() - readStart,
      });
    }
  } catch (err) {
    checks.push({
      name: 'jira-read',
      ok: false,
      ms: deps.clock.now().getTime() - readStart,
      detail: err instanceof Error ? err.name : 'Jira read error',
    });
  }

  // Check 3: Permissions probe
  const permStart = deps.clock.now().getTime();
  try {
    const perms = await deps.jira.asUser().getProjectPermissions(projectKey);
    checks.push({
      name: 'permissions',
      ok: perms.browse && perms.admin,
      ms: deps.clock.now().getTime() - permStart,
    });
  } catch (err) {
    checks.push({
      name: 'permissions',
      ok: false,
      ms: deps.clock.now().getTime() - permStart,
      detail: err instanceof Error ? err.name : 'Permissions error',
    });
  }

  // Sum metrics counters for today & yesterday
  const nowDate = deps.clock.now();
  const yestDate = new Date(nowDate.getTime() - DAY_MS);
  const dayKeys = [nowDate, yestDate].map((d) =>
    d.toISOString().slice(0, 10).replace(/-/g, '')
  );
  const [mToday, mYest, cfg, protectedCount] = await Promise.all([
    deps.store.get<MetricsRecord>(keys.metrics(dayKeys[0]!)),
    deps.store.get<MetricsRecord>(keys.metrics(dayKeys[1]!)),
    readProjectConfig(deps, projectKey),
    countProtectedInProject(deps, projectKey),
  ]);

  const counters: Record<string, number> = {};
  for (const m of [mToday, mYest]) {
    if (!m) continue;
    for (const [k, v] of Object.entries(m.counters)) {
      counters[k] = (counters[k] ?? 0) + v;
    }
  }

  return {
    app: { version: CONTRACT_VERSION, contract: CONTRACT_VERSION, schema: SCHEMA },
    features: deps.features,
    checks,
    counters,
    ...(cfg.scan.lastScanAt ? { lastScanAt: cfg.scan.lastScanAt } : {}),
    protectedCount,
    openChangesets: qItems.length,
  };
}
