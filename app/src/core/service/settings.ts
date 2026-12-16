import { z } from 'zod';
import type { GetSettingsRes, SaveSettingsReq, SaveSettingsRes, SettingsView } from '../api.js';
import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import type { Deps } from '../ports.js';
import type { Actor, ProjectConfig, ProtRecord } from '../types.js';
import { SCHEMA } from '../version.js';
import { defaultProjectConfig, needProjectAdmin, readProjectConfig } from './authorize.js';
import { listAllByPrefix } from './lock.js';

const PROTECTED_COUNT_CAP = 500;

export const settingsViewSchema = z
  .object({
    reviewMode: z.enum(['review_all', 'auto_merge_low']),
    allowSelfMerge: z.boolean(),
    safetyNetEnabled: z.boolean(),
    damageRemovedPct: z.number().int().min(5).max(100),
    retentionDays: z.number().int().min(7).max(365),
  })
  .strict();

export function defaultConfig(projectKey: string, clockIso: string): ProjectConfig {
  return defaultProjectConfig(projectKey, clockIso);
}

export function toSettingsView(cfg: ProjectConfig): SettingsView {
  return {
    reviewMode: cfg.reviewMode,
    allowSelfMerge: cfg.allowSelfMerge,
    safetyNetEnabled: cfg.safetyNetEnabled,
    damageRemovedPct: cfg.damageRemovedPct,
    retentionDays: cfg.retentionDays,
  };
}

export async function countProtectedInProject(deps: Deps, projectKey: string): Promise<number> {
  const all = await listAllByPrefix<ProtRecord>(deps, keys.prefix('prot'), 2000);
  let count = 0;
  for (const item of all) {
    if (item.value.projectKey === projectKey) {
      count++;
      if (count >= PROTECTED_COUNT_CAP) break;
    }
  }
  return count;
}

export async function getSettings(
  deps: Deps,
  _actor: Actor,
  projectKey: string
): Promise<GetSettingsRes> {
  if (!deps.features.settingsPage) {
    throw new RedlineError('INVALID_INPUT', 'Settings page is disabled');
  }
  const perms = await deps.jira.asUser().getProjectPermissions(projectKey);
  if (!perms.browse) {
    throw new RedlineError('INVALID_INPUT', 'Project not found or not accessible', {
      details: { issues: [{ path: 'projectKey', message: 'Cannot browse project' }] },
    });
  }

  const [cfg, protectedCount] = await Promise.all([
    readProjectConfig(deps, projectKey),
    countProtectedInProject(deps, projectKey),
  ]);

  return {
    settings: toSettingsView(cfg),
    isAdmin: perms.admin,
    scan: cfg.scan,
    protectedCount,
  };
}

export async function saveSettings(
  deps: Deps,
  actor: Actor,
  req: SaveSettingsReq
): Promise<SaveSettingsRes> {
  if (!deps.features.settingsPage) {
    throw new RedlineError('INVALID_INPUT', 'Settings page is disabled');
  }
  await needProjectAdmin(deps, actor, req.projectKey);

  const parsed = settingsViewSchema.safeParse(req.settings);
  if (!parsed.success) {
    throw new RedlineError('INVALID_INPUT', {
      issues: parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
  }

  const existing = await readProjectConfig(deps, req.projectKey);
  const nowIso = deps.clock.now().toISOString();
  const next: ProjectConfig = {
    schema: SCHEMA,
    projectKey: req.projectKey,
    reviewMode: parsed.data.reviewMode,
    allowSelfMerge: parsed.data.allowSelfMerge,
    safetyNetEnabled: parsed.data.safetyNetEnabled,
    damageRemovedPct: parsed.data.damageRemovedPct,
    retentionDays: parsed.data.retentionDays,
    updatedAt: nowIso,
    updatedBy: actor,
    scan: existing.scan,
  };

  await deps.store.set(keys.cfg(req.projectKey), next);
  return { settings: toSettingsView(next) };
}
