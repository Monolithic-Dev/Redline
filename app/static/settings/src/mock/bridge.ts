import type {
  ApiResult,
  DiagnosticsRes,
  ExportHistoryRes,
  GetSettingsRes,
  PurgeDataRes,
  ScanNowRes,
  SettingsView,
} from '../../../../src/core/api';

let currentScenario = '';
let settingsState: SettingsView = {
  reviewMode: 'review_all',
  allowSelfMerge: true,
  safetyNetEnabled: true,
  damageRemovedPct: 30,
  retentionDays: 90,
};
let backfillCalls = 0;
let protectedCount = 12;
let purgeCalls = 0;

function getParams(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

function resetIfScenarioChanged(): URLSearchParams {
  const params = getParams();
  const scen = params.get('scenario') ?? 'admin';
  if (scen !== currentScenario) {
    currentScenario = scen;
    settingsState = {
      reviewMode: 'review_all',
      allowSelfMerge: true,
      safetyNetEnabled: true,
      damageRemovedPct: 30,
      retentionDays: 90,
    };
    backfillCalls = 0;
    protectedCount = 12;
    purgeCalls = 0;
  }
  return params;
}

export async function invoke<T = unknown>(
  name: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  const params = resetIfScenarioChanged();
  const scen = params.get('scenario') ?? 'admin';
  const isAdmin = scen !== 'non-admin';
  await new Promise((r) => setTimeout(r, 10));

  switch (name) {
    case 'getSettings': {
      const res: ApiResult<GetSettingsRes> = {
        ok: true,
        data: {
          settings: settingsState,
          isAdmin,
          scan: { lastScanAt: '2026-12-03T10:00:00.000Z', backfilled: backfillCalls * 40, backfillDone: backfillCalls >= 2 },
          protectedCount,
        },
      };
      return res as T;
    }

    case 'saveSettings': {
      if (!isAdmin) {
        return {
          ok: false,
          error: { code: 'PERMISSION_DENIED', message: 'Only project admins can change these settings.', retryable: false },
        } as T;
      }
      const next = (payload.settings ?? {}) as SettingsView;
      const issues: { path: string; message: string }[] = [];
      if (!Number.isInteger(next.damageRemovedPct) || next.damageRemovedPct < 5 || next.damageRemovedPct > 100) {
        issues.push({ path: 'damageRemovedPct', message: 'Must be a whole number from 5 to 100.' });
      }
      if (!Number.isInteger(next.retentionDays) || next.retentionDays < 7 || next.retentionDays > 365) {
        issues.push({ path: 'retentionDays', message: 'Must be a whole number from 7 to 365.' });
      }
      if (issues.length > 0) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Check settings fields', retryable: false, details: { issues } },
        } as T;
      }
      settingsState = { ...next };
      return { ok: true, data: { settings: settingsState } } as T;
    }

    case 'scanNow': {
      if (!isAdmin) {
        return {
          ok: false,
          error: { code: 'PERMISSION_DENIED', message: 'Project admin required', retryable: false },
        } as T;
      }
      if (payload.mode === 'backfill') {
        backfillCalls++;
        const added = backfillCalls === 1 ? 40 : 12;
        protectedCount += added;
        const res: ApiResult<ScanNowRes> = {
          ok: true,
          data: {
            scanned: added,
            versionsRecorded: added,
            damageFlagged: 0,
            more: backfillCalls < 2,
            at: '2026-12-03T10:05:00.000Z',
          },
        };
        return res as T;
      }
      return {
        ok: true,
        data: { scanned: protectedCount, versionsRecorded: 1, damageFlagged: 0, more: false, at: '2026-12-03T10:06:00.000Z' },
      } as T;
    }

    case 'exportHistory': {
      if (scen === 'export-too-large') {
        return {
          ok: false,
          error: {
            code: 'FIELD_TOO_LARGE',
            message: 'Export exceeds 2 MB; export again after a purge',
            retryable: false,
          },
        } as T;
      }
      const sampleChangesets = [
        {
          schema: 1,
          id: 'cs_10012_01JHXAUDIT0000000000000001',
          issueId: '10012',
          issueKey: 'SW-12',
          projectKey: payload.projectKey ?? 'SW',
          status: 'merged',
          via: 'rovo',
          agentName: 'TrustedBot',
          proposedBy: { accountId: 'user-1', displayName: 'Rk' },
          rationale: 'Tighten repro steps',
          risk: { tier: 'medium', reasons: ['INSERTED_BLOCK'] },
          createdAt: '2026-12-10T09:00:00.000Z',
          updatedAt: '2026-12-10T09:05:00.000Z',
          merge: {
            by: { accountId: 'user-2', displayName: 'Alex Reviewer' },
            at: '2026-12-10T09:05:00.000Z',
          },
        },
        {
          schema: 1,
          id: 'cs_10013_01JHXAUDIT0000000000000002',
          issueId: '10013',
          issueKey: 'SW-13',
          projectKey: payload.projectKey ?? 'SW',
          status: 'reverted',
          via: 'mcp',
          agentName: 'HelperAgent',
          proposedBy: { accountId: 'user-3', displayName: 'Priya Dev' },
          rationale: 'Update priority',
          risk: { tier: 'low', reasons: [] },
          createdAt: '2026-12-11T11:00:00.000Z',
          updatedAt: '2026-12-11T11:15:00.000Z',
          merge: {
            by: { accountId: 'user-2', displayName: 'Alex Reviewer' },
            at: '2026-12-11T11:05:00.000Z',
          },
          revert: {
            by: { accountId: 'admin-1', displayName: 'Sam Lead' },
            at: '2026-12-11T11:15:00.000Z',
          },
        },
      ];
      const json = JSON.stringify(
        {
          exportVersion: 1,
          projectKey: payload.projectKey ?? 'SW',
          config: settingsState,
          changesets: sampleChangesets,
          versions: [],
        },
        null,
        2
      );
      const res: ApiResult<ExportHistoryRes> = {
        ok: true,
        data: { json, bytes: json.length, changesets: sampleChangesets.length, versions: 0 },
      };
      return res as T;
    }

    case 'purgeData': {
      if (payload.scope === 'all' && payload.confirm !== 'DELETE') {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Type DELETE to confirm', retryable: false },
        } as T;
      }
      purgeCalls++;
      const more = scen === 'purge-paged' && purgeCalls < 2;
      const res: ApiResult<PurgeDataRes> = {
        ok: true,
        data: { deleted: { changesets: 10, versions: 20, snapshots: 5, other: more ? 0 : 1 }, done: !more },
      };
      return res as T;
    }

    case 'getDiagnostics': {
      const res: ApiResult<DiagnosticsRes> = {
        ok: true,
        data: {
          app: { version: '1.0.0', contract: '1.0.0', schema: 1 },
          features: {
            safetyNet: true,
            partialMerge: true,
            autoMerge: true,
            reviewQueue: true,
            versionsUi: true,
            settingsPage: true,
            exportPurge: true,
            sample: true,
            homePage: true,
            rovoAgent: true,
            mcp: true,
            panelReview: true,
            revert: true,
            naiveLossCard: true,
            agentScorecard: true,
            guidedTour: true,
            prReviewShortcuts: true,
            auditReport: true,
          },
          checks: [
            { name: 'kvs', ok: true, ms: 4 },
            { name: 'jira-read', ok: true, ms: 18 },
            { name: 'permissions', ok: true, ms: 9 },
          ],
          counters: { proposed: 5, merged: 3 },
          lastScanAt: '2026-12-03T10:00:00.000Z',
          protectedCount,
          openChangesets: 1,
        },
      };
      return res as T;
    }

    default:
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: `Unknown settings mock ${name}`, retryable: false },
      } as T;
  }
}

export const view = {
  theme: {
    enable: async () => {
      const mode = getParams().get('theme') === 'dark' ? 'dark' : 'light';
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-color-mode', mode);
      }
    },
  },
  getContext: async () => {
    const params = getParams();
    return {
      accountId: params.get('scenario') === 'non-admin' ? 'viewer-1' : 'admin-1',
      moduleKey: 'redline-project-settings',
      theme: { colorMode: params.get('theme') === 'dark' ? 'dark' : 'light' },
      extension: { project: { key: 'SW' } },
    };
  },
};
