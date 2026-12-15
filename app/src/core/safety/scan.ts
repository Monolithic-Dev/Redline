import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import { DEFAULT_RETENTION_DAYS, RECONCILE_AFTER_SECONDS } from '../limits.js';
import type { Deps, IssueSnapshot } from '../ports.js';
import type {
  Actor,
  Changeset,
  LastWrite,
  ProjectConfig,
  ProtRecord,
  SnapshotRecord,
  VersionRecord,
} from '../types.js';
import { readProjectConfig } from '../service/authorize.js';
import { listAllByPrefix, reconcile } from '../service/lock.js';
import { recordChangeAndDamage } from './events.js';
import { ensureBaseline } from './versions.js';

export const SCAN_BATCH = 40;
export const BACKFILL_CAP = 200;
export const PURGE_BUDGET = 100;
const DAY_MS = 86_400_000;

export interface ScanBatchResult {
  scanned: number;
  versionsRecorded: number;
  damageFlagged: number;
  more: boolean;
  at: string;
}

export async function scanIssue(
  deps: Deps,
  issueOrKey: IssueSnapshot | string,
  opts?: {
    asUser?: boolean;
    projectConfig?: ProjectConfig;
    updateConfigTimestamp?: boolean;
  }
): Promise<{
  scanned: boolean;
  recorded: boolean;
  damaged: boolean;
  missing?: boolean;
}> {
  let issue: IssueSnapshot;
  try {
    issue =
      typeof issueOrKey === 'string'
        ? await (opts?.asUser ? deps.jira.asUser() : deps.jira.asApp()).getIssue(issueOrKey)
        : issueOrKey;
  } catch (err) {
    if (err instanceof RedlineError && err.code === 'ISSUE_NOT_FOUND') {
      deps.log.info({
        op: 'scanIssue',
        issue: typeof issueOrKey === 'string' ? issueOrKey : issueOrKey.id,
        code: 'ISSUE_NOT_FOUND',
      });
      return { scanned: false, recorded: false, damaged: false, missing: true };
    }
    throw err;
  }

  const prot = await deps.store.get<ProtRecord>(keys.prot(issue.id));
  if (!prot) {
    return { scanned: false, recorded: false, damaged: false };
  }

  const cfg = opts?.projectConfig ?? (await readProjectConfig(deps, prot.projectKey));
  if (!cfg.safetyNetEnabled) {
    return { scanned: false, recorded: false, damaged: false };
  }

  const res = await recordChangeAndDamage(deps, issue, {
    source: 'scan',
    actor: null,
    projectConfig: cfg,
  });

  const nowIso = deps.clock.now().toISOString();
  await deps.store.set(keys.prot(issue.id), { ...prot, lastScanAt: nowIso } satisfies ProtRecord);

  if (opts?.updateConfigTimestamp) {
    await deps.store.set(keys.cfg(cfg.projectKey), {
      ...cfg,
      scan: { ...cfg.scan, lastScanAt: nowIso },
      updatedAt: nowIso,
    } satisfies ProjectConfig);
  }

  return {
    scanned: true,
    recorded: res.recorded,
    damaged: res.damaged,
  };
}

export async function scanProjects(
  deps: Deps,
  opts?: { projectKey?: string; deadlineMs?: number; maxBatches?: number }
): Promise<ScanBatchResult> {
  const startMs = deps.clock.now().getTime();
  const at = deps.clock.now().toISOString();
  const cfgEntries = opts?.projectKey
    ? [{ key: keys.cfg(opts.projectKey), value: await readProjectConfig(deps, opts.projectKey) }]
    : await listAllByPrefix<ProjectConfig>(deps, keys.prefix('cfg'), 500);

  const enabledProjects = new Map<string, ProjectConfig>();
  for (const entry of cfgEntries) {
    if (entry.value.safetyNetEnabled) {
      enabledProjects.set(entry.value.projectKey, entry.value);
    }
  }

  if (enabledProjects.size === 0 || !deps.features.safetyNet) {
    return { scanned: 0, versionsRecorded: 0, damageFlagged: 0, more: false, at };
  }

  const allProt = await listAllByPrefix<ProtRecord>(deps, keys.prefix('prot'), 1000);
  const candidates = allProt
    .map((p) => p.value)
    .filter((p) => enabledProjects.has(p.projectKey))
    .sort((a, b) => {
      if (a.lastScanAt === b.lastScanAt) return a.protectedAt.localeCompare(b.protectedAt);
      if (a.lastScanAt === null) return -1;
      if (b.lastScanAt === null) return 1;
      return a.lastScanAt.localeCompare(b.lastScanAt);
    });

  if (candidates.length === 0) {
    return { scanned: 0, versionsRecorded: 0, damageFlagged: 0, more: false, at };
  }

  let scanned = 0;
  let versionsRecorded = 0;
  let damageFlagged = 0;
  let offset = 0;
  const maxBatches = opts?.maxBatches ?? 10;
  let batches = 0;

  while (offset < candidates.length && batches < maxBatches) {
    if (opts?.deadlineMs !== undefined && deps.clock.now().getTime() - startMs >= opts.deadlineMs) {
      break;
    }

    const slice = candidates.slice(offset, offset + SCAN_BATCH);
    offset += slice.length;
    batches++;

    const keyList = slice.map((p) => p.issueKey).join(',');
    const searchRes = await deps.jira
      .asApp()
      .searchIssues(`issuekey in (${keyList})`, { limit: SCAN_BATCH });

    const byId = new Map<string, IssueSnapshot>();
    const byKey = new Map<string, IssueSnapshot>();
    for (const iss of searchRes.issues) {
      byId.set(iss.id, iss);
      byKey.set(iss.key, iss);
    }

    for (const prot of slice) {
      const cfg = enabledProjects.get(prot.projectKey);
      if (!cfg) continue;

      const found = byId.get(prot.issueId) ?? byKey.get(prot.issueKey);
      if (!found) {
        // Issue missing from JQL result: verify if deleted/moved (E-G14)
        try {
          const single = await deps.jira.asApp().getIssue(prot.issueId);
          const out = await scanIssue(deps, single, { projectConfig: cfg });
          if (out.scanned) {
            scanned++;
            if (out.recorded) versionsRecorded++;
            if (out.damaged) damageFlagged++;
          }
        } catch (err) {
          if (err instanceof RedlineError && err.code === 'ISSUE_NOT_FOUND') {
            deps.log.info({ op: 'scanProjects', code: 'ISSUE_NOT_FOUND', issueId: prot.issueId });
          } else {
            throw err;
          }
        }
        continue;
      }

      const out = await scanIssue(deps, found, { projectConfig: cfg });
      if (out.scanned) {
        scanned++;
        if (out.recorded) versionsRecorded++;
        if (out.damaged) damageFlagged++;
      }
    }
  }

  const finishIso = deps.clock.now().toISOString();
  for (const cfg of enabledProjects.values()) {
    await deps.store.set(keys.cfg(cfg.projectKey), {
      ...cfg,
      scan: { ...cfg.scan, lastScanAt: finishIso },
      updatedAt: finishIso,
    } satisfies ProjectConfig);
  }

  return {
    scanned,
    versionsRecorded,
    damageFlagged,
    more: offset < candidates.length,
    at: finishIso,
  };
}

export async function backfillPage(
  deps: Deps,
  actor: Actor | null,
  projectKey: string
): Promise<ScanBatchResult> {
  const at = deps.clock.now().toISOString();
  const cfg = await readProjectConfig(deps, projectKey);
  if (!deps.features.safetyNet || !cfg.safetyNetEnabled) {
    throw new RedlineError('INVALID_INPUT', 'The safety net is off for this project');
  }

  const alreadyBackfilled = cfg.scan.backfilled ?? 0;
  if (alreadyBackfilled >= BACKFILL_CAP) {
    await deps.store.set(keys.cfg(cfg.projectKey), {
      ...cfg,
      scan: { ...cfg.scan, backfillDone: true, lastScanAt: at },
      updatedAt: at,
    } satisfies ProjectConfig);
    return { scanned: 0, versionsRecorded: 0, damageFlagged: 0, more: false, at };
  }

  const allowance = Math.min(SCAN_BATCH, BACKFILL_CAP - alreadyBackfilled);
  let protectedNow = 0;
  let evaluated = 0;
  let pageToken: string | undefined;
  let reachedEndOfProject = false;

  while (protectedNow < allowance) {
    const search = await deps.jira
      .asUser()
      .searchIssues(`project = ${projectKey} ORDER BY updated DESC`, {
        limit: SCAN_BATCH,
        ...(pageToken ? { pageToken } : {}),
      });

    if (search.issues.length === 0) {
      reachedEndOfProject = true;
      break;
    }

    let stoppedEarly = false;
    for (const issue of search.issues) {
      if (protectedNow >= allowance) {
        stoppedEarly = true;
        break;
      }
      evaluated++;
      const existing = await deps.store.get<ProtRecord>(keys.prot(issue.id));
      if (existing) continue;

      try {
        await ensureBaseline(deps, issue, 'backfill', actor);
        protectedNow++;
      } catch (err) {
        if (err instanceof RedlineError && err.code === 'FIELD_TOO_LARGE') {
          deps.log.info({
            op: 'backfillPage',
            issueId: issue.id,
            code: 'FIELD_TOO_LARGE',
          });
          continue;
        }
        throw err;
      }
    }

    if (!search.nextPageToken && !stoppedEarly) {
      reachedEndOfProject = true;
    }
    if (!search.nextPageToken || protectedNow >= allowance) {
      break;
    }
    pageToken = search.nextPageToken;
  }

  const nextBackfilled = alreadyBackfilled + protectedNow;
  const backfillDone = reachedEndOfProject || nextBackfilled >= BACKFILL_CAP;
  const finishIso = deps.clock.now().toISOString();

  await deps.store.set(keys.cfg(cfg.projectKey), {
    ...cfg,
    scan: {
      ...cfg.scan,
      backfilled: nextBackfilled,
      backfillDone,
      lastScanAt: finishIso,
    },
    updatedAt: finishIso,
  } satisfies ProjectConfig);

  return {
    scanned: evaluated,
    versionsRecorded: protectedNow,
    damageFlagged: 0,
    more: !backfillDone,
    at: finishIso,
  };
}

export async function purgeExpired(
  deps: Deps,
  opts?: { budget?: number; deadlineMs?: number }
): Promise<{ deleted: number; stoppedByBudget: boolean }> {
  const startMs = deps.clock.now().getTime();
  const budget = opts?.budget ?? PURGE_BUDGET;
  const nowMs = startMs;

  const cfgs = await listAllByPrefix<ProjectConfig>(deps, keys.prefix('cfg'), 500);
  const retentionByProject = new Map<string, number>();
  for (const c of cfgs) {
    retentionByProject.set(c.value.projectKey, c.value.retentionDays ?? DEFAULT_RETENTION_DAYS);
  }

  let deleted = 0;

  const isPastDeadline = () =>
    opts?.deadlineMs !== undefined && deps.clock.now().getTime() - startMs >= opts.deadlineMs;

  // 1. Expired changesets and their queue entries
  const changesets = await listAllByPrefix<Changeset>(deps, keys.prefix('cs'), 1000);
  for (const item of changesets) {
    if (deleted >= budget || isPastDeadline()) {
      return { deleted, stoppedByBudget: deleted >= budget };
    }
    const retDays = retentionByProject.get(item.value.projectKey) ?? DEFAULT_RETENTION_DAYS;
    if (nowMs - Date.parse(item.value.updatedAt) >= retDays * DAY_MS) {
      await deps.store.delete(item.key);
      deleted++;
      if (deleted < budget && (item.value.status === 'proposed' || item.value.status === 'failed')) {
        const qKey = keys.q(item.value.projectKey, item.value.status, item.value.id);
        if (await deps.store.get(qKey)) {
          await deps.store.delete(qKey);
          deleted++;
        }
      }
    }
  }

  // 2. Expired versions
  const versions = await listAllByPrefix<VersionRecord>(deps, keys.prefix('ver'), 1000);
  for (const item of versions) {
    if (deleted >= budget || isPastDeadline()) {
      return { deleted, stoppedByBudget: deleted >= budget };
    }
    const projKey = item.value.issueKey.split('-')[0] ?? '';
    const retDays = retentionByProject.get(projKey) ?? DEFAULT_RETENTION_DAYS;
    if (nowMs - Date.parse(item.value.at) >= retDays * DAY_MS) {
      await deps.store.delete(item.key);
      deleted++;
    }
  }

  // 3. Expired unreferenced snapshots (based on lastRefAt)
  let maxRetention = DEFAULT_RETENTION_DAYS;
  for (const r of retentionByProject.values()) {
    if (r > maxRetention) maxRetention = r;
  }
  const snapshots = await listAllByPrefix<SnapshotRecord>(deps, keys.prefix('snap'), 1000);
  for (const item of snapshots) {
    if (deleted >= budget || isPastDeadline()) {
      return { deleted, stoppedByBudget: deleted >= budget };
    }
    if (nowMs - Date.parse(item.value.lastRefAt) >= maxRetention * DAY_MS) {
      await deps.store.delete(item.key);
      deleted++;
    }
  }

  return { deleted, stoppedByBudget: false };
}

export async function runScheduledMaintenance(
  deps: Deps,
  opts?: { totalDeadlineMs?: number }
): Promise<{ statusCode: 204; reconciled: number; scanned: number; purged: number }> {
  const startMs = deps.clock.now().getTime();
  const totalDeadlineMs = opts?.totalDeadlineMs ?? 20_000;
  let reconciled = 0;

  // Step 1: Reconcile stale pending lastwrite entries
  const intents = await listAllByPrefix<LastWrite>(deps, keys.prefix('lastwrite'), 200);
  for (const item of intents) {
    if (deps.clock.now().getTime() - startMs >= totalDeadlineMs / 3) break;
    if (item.value.status !== 'pending') continue;
    const ageSec = (deps.clock.now().getTime() - Date.parse(item.value.startedAt)) / 1000;
    if (ageSec <= RECONCILE_AFTER_SECONDS) continue;

    const issueId = item.key.slice('lastwrite:'.length);
    const lock = await deps.store.get(keys.lock(issueId));
    if (lock) continue;

    const didReconcile = await reconcile(deps, issueId);
    if (didReconcile) reconciled++;
  }

  // Step 2: Hourly scan of protected issues
  const remainingAfterReconcile = Math.max(1000, totalDeadlineMs - (deps.clock.now().getTime() - startMs));
  const scanRes = await scanProjects(deps, {
    deadlineMs: Math.floor(remainingAfterReconcile * 0.6),
    maxBatches: 1,
  });

  // Step 3: Bounded purge of expired records
  const remainingAfterScan = Math.max(500, totalDeadlineMs - (deps.clock.now().getTime() - startMs));
  const purgeRes = await purgeExpired(deps, {
    budget: PURGE_BUDGET,
    deadlineMs: remainingAfterScan,
  });

  deps.log.info({
    op: 'scheduledScan',
    reconciled,
    scanned: scanRes.scanned,
    versionsRecorded: scanRes.versionsRecorded,
    damageFlagged: scanRes.damageFlagged,
    purged: purgeRes.deleted,
    ms: deps.clock.now().getTime() - startMs,
  });

  return {
    statusCode: 204,
    reconciled,
    scanned: scanRes.scanned,
    purged: purgeRes.deleted,
  };
}
