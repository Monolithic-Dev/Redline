import { z } from 'zod';
import type {
  DiagnosticsRes,
  ExportHistoryReq,
  ExportHistoryRes,
  GetDiagnosticsReq,
  GetSettingsReq,
  GetSettingsRes,
  PurgeDataReq,
  PurgeDataRes,
  SaveSettingsReq,
  SaveSettingsRes,
} from '../core/api.js';
import { exportHistory, getDiagnostics, purgeData } from '../core/service/admin.js';
import { getSettings, saveSettings } from '../core/service/settings.js';
import type { DepsFactory, GuardedHandler } from './guard.js';
import { guard } from './guard.js';

export const projectKeySchema = z.object({ projectKey: z.string().min(1) }).strict();

// Allow invalid inner field values through guard so saveSettings returns field paths cleanly
export const saveSettingsSchema = z
  .object({
    projectKey: z.string().min(1),
    settings: z
      .object({
        reviewMode: z.string(),
        allowSelfMerge: z.boolean(),
        safetyNetEnabled: z.boolean(),
        damageRemovedPct: z.number(),
        retentionDays: z.number(),
      })
      .strict(),
  })
  .strict();

export const purgeDataSchema = z
  .object({
    projectKey: z.string().min(1),
    scope: z.enum(['expired', 'all']),
    confirm: z.string().optional(),
  })
  .strict();

export interface AdminResolvers {
  getSettings: GuardedHandler<GetSettingsRes>;
  saveSettings: GuardedHandler<SaveSettingsRes>;
  exportHistory: GuardedHandler<ExportHistoryRes>;
  purgeData: GuardedHandler<PurgeDataRes>;
  getDiagnostics: GuardedHandler<DiagnosticsRes>;
}

export function makeAdminResolvers(depsFactory?: DepsFactory): AdminResolvers {
  return {
    getSettings: guard(
      'getSettings',
      projectKeySchema,
      (req: GetSettingsReq, { deps, actor }) => getSettings(deps, actor, req.projectKey),
      depsFactory
    ),
    saveSettings: guard(
      'saveSettings',
      saveSettingsSchema,
      (req, { deps, actor }) => saveSettings(deps, actor, req as SaveSettingsReq),
      depsFactory
    ),
    exportHistory: guard(
      'exportHistory',
      projectKeySchema,
      (req: ExportHistoryReq, { deps, actor }) => exportHistory(deps, actor, req.projectKey),
      depsFactory
    ),
    purgeData: guard(
      'purgeData',
      purgeDataSchema,
      (req: PurgeDataReq, { deps, actor }) => purgeData(deps, actor, req),
      depsFactory
    ),
    getDiagnostics: guard(
      'getDiagnostics',
      projectKeySchema,
      (req: GetDiagnosticsReq, { deps, actor }) => getDiagnostics(deps, actor, req.projectKey),
      depsFactory
    ),
  };
}
