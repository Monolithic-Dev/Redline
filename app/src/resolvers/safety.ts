import { z } from 'zod';
import { diffFields } from '../core/adf/diff.js';
import { preserveReport } from '../core/adf/preserve.js';
import type {
  DismissDamageReq,
  DismissDamageRes,
  GetVersionDiffReq,
  GetVersionDiffRes,
  ListVersionsReq,
  ListVersionsRes,
  ProtectReq,
  ProtectRes,
  RestoreReq,
  RestoreRes,
  ScanNowReq,
  ScanNowRes,
  VersionSummary,
} from '../core/api.js';
import { RedlineError } from '../core/errors.js';
import { keys } from '../core/keys.js';
import { KVS_PAGE, MAX_VERSIONS_PER_ISSUE } from '../core/limits.js';
import type { Deps } from '../core/ports.js';
import { backfillPage, scanIssue, scanProjects } from '../core/safety/scan.js';
import {
  ensureBaseline,
  FIELD_ORDER,
  loadVersionFields,
  tokensEqual,
} from '../core/safety/versions.js';
import {
  needEdit,
  needProjectAdmin,
  needView,
  readProjectConfig,
} from '../core/service/authorize.js';
import {
  EMPTY_ADF_DOC,
  issueToFieldSet,
  listAllByPrefix,
  tokensForFieldSet,
} from '../core/service/lock.js';
import { restoreVersion as restoreVersionService } from '../core/service/restore.js';
import type {
  Actor,
  DamageFlag,
  FieldSet,
  ProtRecord,
  SnapshotRecord,
  VersionRecord,
} from '../core/types.js';
import type { DepsFactory, GuardedHandler } from './guard.js';
import { guard } from './guard.js';

const fieldNameSchema = z.enum(['description', 'summary', 'labels', 'priority']);

export const protectIssueSchema = z.object({ issueKey: z.string().min(1) }).strict();

export const listVersionsSchema = z
  .object({
    issueKey: z.string().min(1),
    limit: z.number().int().min(1).max(100).optional(),
    cursor: z.string().optional(),
  })
  .strict();

export const getVersionDiffSchema = z
  .object({
    issueKey: z.string().min(1),
    versionId: z.string().min(1),
    against: z.enum(['previous', 'current']).optional(),
  })
  .strict();

export const restoreVersionSchema = z
  .object({
    issueKey: z.string().min(1),
    versionId: z.string().min(1),
    expectedCurrentTokens: z
      .object({
        description: z.string().optional(),
        summary: z.string().optional(),
        labels: z.string().optional(),
        priority: z.string().optional(),
      })
      .strict()
      .default({}),
    fields: z.array(fieldNameSchema).optional(),
  })
  .strict();

export const dismissDamageSchema = z.object({ issueKey: z.string().min(1) }).strict();

export const scanNowSchema = z.union([
  z.object({ issueKey: z.string().min(1) }).strict(),
  z
    .object({
      projectKey: z.string().min(1),
      mode: z.enum(['scan', 'backfill']),
    })
    .strict(),
]);

async function assertSafetyNetEnabled(deps: Deps, projectKey: string): Promise<void> {
  if (!deps.features.safetyNet) {
    throw new RedlineError('INVALID_INPUT', 'The safety net is off for this project');
  }
  const cfg = await readProjectConfig(deps, projectKey);
  if (!cfg.safetyNetEnabled) {
    throw new RedlineError('INVALID_INPUT', 'The safety net is off for this project');
  }
}

async function claimScanCooldown(deps: Deps, projectKey: string): Promise<void> {
  const rlKey = keys.req(`scan-rl:${projectKey}`);
  const acquired = await deps.store.putIfAbsent(
    rlKey,
    { state: 'done', inputHash: 'scan', at: deps.clock.now().toISOString() },
    { ttlSeconds: 10 }
  );
  if (!acquired) {
    throw new RedlineError('RATE_LIMITED', 'A scan ran on this project recently', {
      details: { reason: 'scan', retryAfterSec: 10 },
      retryAfterSec: 10,
    });
  }
}

async function isVersionRestorable(deps: Deps, version: VersionRecord): Promise<boolean> {
  for (const field of FIELD_ORDER) {
    const tok = version.tokens[field];
    if (!tok) return false;
    const snap = await deps.store.get<SnapshotRecord>(keys.snap(tok));
    if (!snap) return false;
  }
  return true;
}

export async function handleProtectIssue(
  req: ProtectReq,
  deps: Deps,
  actor: Actor
): Promise<ProtectRes> {
  const issue = await needView(deps, actor, req.issueKey);
  await needEdit(deps, actor, issue.key);
  await assertSafetyNetEnabled(deps, issue.projectKey);
  const res = await ensureBaseline(deps, issue, 'button', actor);
  return { protected: true, versionId: res.versionId };
}

export async function handleUnprotectIssue(
  req: ProtectReq,
  deps: Deps,
  actor: Actor
): Promise<ProtectRes> {
  const issue = await needView(deps, actor, req.issueKey);
  await needEdit(deps, actor, issue.key);
  await assertSafetyNetEnabled(deps, issue.projectKey);
  await deps.store.delete(keys.prot(issue.id));
  await deps.store.delete(keys.dmg(issue.id));
  return { protected: false };
}

export async function handleListVersions(
  req: ListVersionsReq,
  deps: Deps,
  actor: Actor
): Promise<ListVersionsRes> {
  const issue = await needView(deps, actor, req.issueKey);
  await assertSafetyNetEnabled(deps, issue.projectKey);

  const curTokens = tokensForFieldSet(issueToFieldSet(issue));
  const raw = await listAllByPrefix<VersionRecord>(
    deps,
    keys.prefix('ver', issue.id),
    MAX_VERSIONS_PER_ISSUE
  );
  const newestFirst = raw.map((item) => item.value).reverse();

  const limit = req.limit ?? KVS_PAGE;
  const offset = req.cursor ? Math.max(0, Number.parseInt(req.cursor, 10) || 0) : 0;
  const slice = newestFirst.slice(offset, offset + limit);

  const items: VersionSummary[] = await Promise.all(
    slice.map(async (v) => ({
      versionId: v.versionId,
      at: v.at,
      actor: v.actor,
      source: v.source,
      changedFields: v.changedFields,
      ...(v.changesetId ? { changesetId: v.changesetId } : {}),
      ...(v.damage ? { damage: v.damage } : {}),
      isCurrent: tokensEqual(v.tokens, curTokens),
      restorable: await isVersionRestorable(deps, v),
    }))
  );

  const nextCursor = offset + slice.length < newestFirst.length ? String(offset + slice.length) : undefined;
  return {
    items,
    ...(nextCursor ? { nextCursor } : {}),
  };
}

export async function handleGetVersionDiff(
  req: GetVersionDiffReq,
  deps: Deps,
  actor: Actor
): Promise<GetVersionDiffRes> {
  const issue = await needView(deps, actor, req.issueKey);
  await assertSafetyNetEnabled(deps, issue.projectKey);

  const curFs = issueToFieldSet(issue);
  const currentTokens = tokensForFieldSet(curFs);

  const version = await deps.store.get<VersionRecord>(keys.ver(issue.id, req.versionId));
  if (!version) {
    throw new RedlineError('INVALID_INPUT', 'Version not found', {
      details: { issues: [{ path: 'versionId', message: 'Version not found' }] },
    });
  }

  const targetLoaded = await loadVersionFields(deps, version);
  const restorable = targetLoaded.missing.length === 0;
  if (!restorable) {
    return {
      diff: [],
      preserve: preserveReport(EMPTY_ADF_DOC, EMPTY_ADF_DOC, issue.attachmentCount),
      currentTokens,
      restorable: false,
    };
  }

  const targetFs: FieldSet = {
    description: targetLoaded.fs.description ?? EMPTY_ADF_DOC,
    summary: targetLoaded.fs.summary ?? '',
    labels: targetLoaded.fs.labels ?? [],
    priority: targetLoaded.fs.priority ?? null,
  };

  if (req.against === 'current') {
    return {
      diff: diffFields(curFs, targetFs),
      preserve: preserveReport(curFs.description, targetFs.description, issue.attachmentCount),
      currentTokens,
      restorable: true,
    };
  }

  const allVersions = await listAllByPrefix<VersionRecord>(
    deps,
    keys.prefix('ver', issue.id),
    MAX_VERSIONS_PER_ISSUE
  );
  const idx = allVersions.findIndex((item) => item.value.versionId === version.versionId);
  const prevVersion = idx > 0 ? allVersions[idx - 1]?.value : undefined;

  if (!prevVersion) {
    return {
      diff: [],
      preserve: preserveReport(targetFs.description, targetFs.description, issue.attachmentCount),
      currentTokens,
      restorable: true,
    };
  }

  const prevLoaded = await loadVersionFields(deps, prevVersion);
  if (prevLoaded.missing.length > 0) {
    return {
      diff: [],
      preserve: preserveReport(targetFs.description, targetFs.description, issue.attachmentCount),
      currentTokens,
      restorable: true,
    };
  }

  const prevFs: FieldSet = {
    description: prevLoaded.fs.description ?? EMPTY_ADF_DOC,
    summary: prevLoaded.fs.summary ?? '',
    labels: prevLoaded.fs.labels ?? [],
    priority: prevLoaded.fs.priority ?? null,
  };

  return {
    diff: diffFields(prevFs, targetFs),
    preserve: preserveReport(prevFs.description, targetFs.description, issue.attachmentCount),
    currentTokens,
    restorable: true,
  };
}

export async function handleDismissDamage(
  req: DismissDamageReq,
  deps: Deps,
  actor: Actor
): Promise<DismissDamageRes> {
  const issue = await needView(deps, actor, req.issueKey);
  await needEdit(deps, actor, issue.key);
  await assertSafetyNetEnabled(deps, issue.projectKey);

  const dmgKey = keys.dmg(issue.id);
  const existing = await deps.store.get<DamageFlag>(dmgKey);
  if (!existing) {
    return { dismissed: false };
  }

  await deps.store.set(dmgKey, {
    ...existing,
    dismissedAt: deps.clock.now().toISOString(),
    dismissedBy: actor,
  } satisfies DamageFlag);

  return { dismissed: true };
}

export async function handleScanNow(
  req: ScanNowReq,
  deps: Deps,
  actor: Actor
): Promise<ScanNowRes> {
  if ('issueKey' in req) {
    const issue = await needView(deps, actor, req.issueKey);
    await needEdit(deps, actor, issue.key);
    await assertSafetyNetEnabled(deps, issue.projectKey);

    const prot = await deps.store.get<ProtRecord>(keys.prot(issue.id));
    if (!prot) {
      throw new RedlineError('INVALID_INPUT', 'This issue is not protected by the safety net');
    }

    await claimScanCooldown(deps, issue.projectKey);
    const out = await scanIssue(deps, issue, {
      asUser: true,
      updateConfigTimestamp: true,
    });
    return {
      scanned: out.scanned ? 1 : 0,
      versionsRecorded: out.recorded ? 1 : 0,
      damageFlagged: out.damaged ? 1 : 0,
      more: false,
      at: deps.clock.now().toISOString(),
    };
  }

  await needProjectAdmin(deps, actor, req.projectKey);
  await assertSafetyNetEnabled(deps, req.projectKey);
  await claimScanCooldown(deps, req.projectKey);

  if (req.mode === 'backfill') {
    return backfillPage(deps, actor, req.projectKey);
  }
  return scanProjects(deps, { projectKey: req.projectKey, maxBatches: 1 });
}

export interface SafetyResolvers {
  protectIssue: GuardedHandler<ProtectRes>;
  unprotectIssue: GuardedHandler<ProtectRes>;
  listVersions: GuardedHandler<ListVersionsRes>;
  getVersionDiff: GuardedHandler<GetVersionDiffRes>;
  restoreVersion: GuardedHandler<RestoreRes>;
  dismissDamage: GuardedHandler<DismissDamageRes>;
  scanNow: GuardedHandler<ScanNowRes>;
}

export function makeSafetyResolvers(depsFactory?: DepsFactory): SafetyResolvers {
  return {
    protectIssue: guard(
      'protectIssue',
      protectIssueSchema,
      (req, { deps, actor }) => handleProtectIssue(req, deps, actor),
      depsFactory
    ),
    unprotectIssue: guard(
      'unprotectIssue',
      protectIssueSchema,
      (req, { deps, actor }) => handleUnprotectIssue(req, deps, actor),
      depsFactory
    ),
    listVersions: guard(
      'listVersions',
      listVersionsSchema,
      (req, { deps, actor }) => handleListVersions(req, deps, actor),
      depsFactory
    ),
    getVersionDiff: guard(
      'getVersionDiff',
      getVersionDiffSchema,
      (req, { deps, actor }) => handleGetVersionDiff(req, deps, actor),
      depsFactory
    ),
    restoreVersion: guard(
      'restoreVersion',
      restoreVersionSchema,
      (req: RestoreReq, { deps, actor }) => restoreVersionService(deps, actor, req),
      depsFactory
    ),
    dismissDamage: guard(
      'dismissDamage',
      dismissDamageSchema,
      (req, { deps, actor }) => handleDismissDamage(req, deps, actor),
      depsFactory
    ),
    scanNow: guard(
      'scanNow',
      scanNowSchema,
      (req: ScanNowReq, { deps, actor }) => handleScanNow(req, deps, actor),
      depsFactory
    ),
  };
}
