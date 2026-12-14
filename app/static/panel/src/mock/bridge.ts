import { buildScenario, type MockScenarioData } from './fixtures';

let currentScenarioName = '';
let state: MockScenarioData | null = null;
let loadErrorConsumed = false;

function getSearchParams(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

function ensureState(): MockScenarioData {
  const params = getSearchParams();
  const scenario = params.get('scenario') ?? 'waiting';
  if (!state || currentScenarioName !== scenario) {
    currentScenarioName = scenario;
    loadErrorConsumed = false;
    state = buildScenario(scenario);
  }
  return state;
}

export async function invoke<T = unknown>(
  name: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  const s = ensureState();
  const params = getSearchParams();
  const delayMs = params.get('slow') === '1' ? 120 : 10;
  await new Promise((r) => setTimeout(r, delayMs));

  if (s.errorOnLoad && !loadErrorConsumed && (name === 'getIssueState' || name === 'getHomeState')) {
    loadErrorConsumed = true;
    if (s.errorOnLoad === 'REJECTED') {
      throw new Error('Network failure');
    }
    return {
      ok: false,
      error: {
        code: s.errorOnLoad,
        message: 'Rate limited in mock mode',
        hint: 'Try again shortly',
        retryable: true,
        details: { retryAfterSec: 1 },
      },
    } as T;
  }

  switch (name) {
    case 'getHomeState': {
      const pk = (payload.projectKey as string | undefined) ?? s.homeState.projectKey;
      return {
        ok: true,
        data: {
          ...s.homeState,
          projectKey: pk,
        },
      } as T;
    }

    case 'getIssueState':
      return { ok: true, data: s.issueState } as T;

    case 'listChangesets': {
      const all = [...s.issueState.open, ...s.issueState.recent];
      const limit = Number(payload.limit ?? 20);
      const offset = Number(payload.cursor ?? 0);
      const slice = all.slice(offset, offset + limit);
      const nextCursor = offset + slice.length < all.length ? String(offset + slice.length) : undefined;
      return {
        ok: true,
        data: { items: slice, ...(nextCursor ? { nextCursor } : {}) },
      } as T;
    }

    case 'getChangeset': {
      const id = String(payload.changesetId ?? '');
      const found = s.changesets[id];
      if (!found) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Not found',
            retryable: false,
            details: { issues: [{ path: 'changesetId', message: 'Not found' }] },
          },
        } as T;
      }
      return { ok: true, data: found } as T;
    }

    case 'mergeChangeset': {
      const id = String(payload.changesetId ?? '');
      if (s.staleOnNextMerge) {
        s.staleOnNextMerge = false;
        const entry = s.changesets[id];
        if (entry) {
          entry.view = {
            ...entry.view,
            currentTokens: { ...entry.view.currentTokens, description: 'tok-updated-after-stale' },
            flags: { ...entry.view.flags, stale: true },
          };
        }
        return {
          ok: false,
          error: {
            code: 'STALE_VIEW',
            message: 'Stale tokens',
            retryable: true,
            details: { field: 'description', expected: 'a', actual: 'b' },
          },
        } as T;
      }

      const entry = s.changesets[id];
      if (!entry) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: 'Missing', retryable: false } } as T;
      }

      const isPartial = Boolean(payload.partial);
      const verification = {
        ok: true,
        normalizedByJira: false,
        interleaved: false,
        checkedAt: '2026-12-03T09:20:07.000Z',
      };
      const appliedOps = isPartial ? [1, 2] : [0, 1, 2];
      const skippedOps = isPartial ? [{ index: 0, reason: 'ANCHOR_NOT_FOUND' as const }] : [];

      entry.changeset = {
        ...entry.changeset,
        status: 'merged',
        merge: {
          by: { accountId: 'user-1', displayName: 'Rk' },
          at: '2026-12-03T09:20:05.000Z',
          auto: false,
          partial: isPartial,
          appliedOps,
          skippedOps,
          resultTokens: entry.view.resultTokens,
          risk: entry.changeset.risk,
          preserve: entry.changeset.preserve,
          verification,
        },
        events: [
          ...entry.changeset.events,
          { at: '2026-12-03T09:20:05.000Z', type: 'merged', by: { accountId: 'user-1', displayName: 'Rk' } },
        ],
      };
      entry.view = {
        ...entry.view,
        actions: {
          canMerge: false,
          canPartialMerge: false,
          canReject: false,
          canWithdraw: false,
          canRevert: true,
          blockers: [],
        },
        revertPreview: {
          diff: entry.view.diff,
          patchStates: [{ index: 0, state: 'clean' }],
          resultTokens: { description: 'tok-before' },
        },
      };

      const summary = s.issueState.open.find((c) => c.id === id);
      if (summary) {
        s.issueState.open = s.issueState.open.filter((c) => c.id !== id);
        s.issueState.recent = [{ ...summary, status: 'merged', partial: isPartial }, ...s.issueState.recent];
      }

      return {
        ok: true,
        data: {
          changeset: { ...(summary ?? s.issueState.recent[0]!), status: 'merged', partial: isPartial },
          mergedFields: ['description', 'labels'],
          partial: isPartial,
          skipped: skippedOps,
          verification,
        },
      } as T;
    }

    case 'rejectChangeset': {
      const id = String(payload.changesetId ?? '');
      const comment = String(payload.comment ?? '').trim();
      if (!comment) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Comment required',
            retryable: false,
            details: { issues: [{ path: 'comment', message: 'Comment required' }] },
          },
        } as T;
      }
      const entry = s.changesets[id];
      if (entry) {
        entry.changeset = {
          ...entry.changeset,
          status: 'rejected',
          review: { by: { accountId: 'user-1', displayName: 'Rk' }, at: '2026-12-03T09:22:00.000Z', comment },
          events: [
            ...entry.changeset.events,
            { at: '2026-12-03T09:22:00.000Z', type: 'rejected', by: { accountId: 'user-1', displayName: 'Rk' }, note: comment },
          ],
        };
        entry.view = {
          ...entry.view,
          actions: { canMerge: false, canPartialMerge: false, canReject: false, canWithdraw: false, canRevert: false, blockers: [] },
        };
      }
      const sum = s.issueState.open.find((c) => c.id === id) ?? s.issueState.recent[0]!;
      s.issueState.open = s.issueState.open.filter((c) => c.id !== id);
      s.issueState.recent = [{ ...sum, status: 'rejected' }, ...s.issueState.recent];
      return { ok: true, data: { changeset: { ...sum, status: 'rejected' } } } as T;
    }

    case 'withdrawChangeset': {
      const id = String(payload.changesetId ?? '');
      const entry = s.changesets[id];
      if (entry) {
        entry.changeset = {
          ...entry.changeset,
          status: 'withdrawn',
          events: [...entry.changeset.events, { at: '2026-12-03T09:22:00.000Z', type: 'withdrawn', by: { accountId: 'user-1', displayName: 'Rk' } }],
        };
        entry.view = {
          ...entry.view,
          actions: { canMerge: false, canPartialMerge: false, canReject: false, canWithdraw: false, canRevert: false, blockers: [] },
        };
      }
      const sum = s.issueState.open.find((c) => c.id === id) ?? s.issueState.recent[0]!;
      s.issueState.open = s.issueState.open.filter((c) => c.id !== id);
      s.issueState.recent = [{ ...sum, status: 'withdrawn' }, ...s.issueState.recent];
      return { ok: true, data: { changeset: { ...sum, status: 'withdrawn' } } } as T;
    }

    case 'revertChangeset': {
      const id = String(payload.changesetId ?? '');
      const entry = s.changesets[id];
      const resolutions = (payload.resolutions ?? {}) as Record<string, string>;
      const skipped = Object.entries(resolutions)
        .filter(([, v]) => v === 'keep-current')
        .map(([k]) => Number(k.split(':')[1] ?? 0));
      const verification = { ok: true, normalizedByJira: false, interleaved: false, checkedAt: '2026-12-03T09:25:00.000Z' };
      if (entry) {
        entry.changeset = {
          ...entry.changeset,
          status: 'reverted',
          revert: { by: { accountId: 'user-1', displayName: 'Rk' }, at: '2026-12-03T09:25:00.000Z', partial: skipped.length > 0, skipped, resultTokens: {}, verification },
          events: [...entry.changeset.events, { at: '2026-12-03T09:25:00.000Z', type: 'reverted', by: { accountId: 'user-1', displayName: 'Rk' } }],
        };
        entry.view = {
          ...entry.view,
          actions: { canMerge: false, canPartialMerge: false, canReject: false, canWithdraw: false, canRevert: false, blockers: [] },
        };
      }
      const sum = s.issueState.recent.find((c) => c.id === id) ?? s.issueState.open[0]!;
      return {
        ok: true,
        data: {
          changeset: { ...sum, status: 'reverted' },
          revertedFields: skipped.length > 0 ? [] : ['description'],
          partial: skipped.length > 0,
          skipped,
          verification,
        },
      } as T;
    }

    case 'createSample': {
      if (s.denyCreateOnProject && payload.projectKey === s.denyCreateOnProject) {
        return {
          ok: false,
          error: {
            code: 'PERMISSION_DENIED',
            message: 'You need permission to create issues in this project.',
            retryable: false,
            details: { needs: 'create' },
          },
        } as T;
      }
      if ('projectKey' in payload) {
        const newKey = `${String(payload.projectKey)}-101`;
        s.homeState.sampleIssues = [
          { key: newKey, summary: 'Checkout fails on Safari (Redline sample)' },
          ...s.homeState.sampleIssues,
        ];
        return {
          ok: true,
          data: {
            issueKey: newKey,
            changesetId: 'cs_10101_01JHXK3M8Q4Z7T5V2N9R6B1WYD',
            note: `Created ${newKey} with a proposal from Sample agent.`,
          },
        } as T;
      }
      return {
        ok: true,
        data: {
          issueKey: String(payload.issueKey ?? 'SW-12'),
          changesetId: 'cs_10012_01JHXK3M8Q4Z7T5V2N9R6B9999',
          note: `Applied ${String(payload.scenario)} scenario on ${String(payload.issueKey ?? 'SW-12')}.`,
        },
      } as T;
    }

    default:
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: `Unknown mock resolver ${name}`, retryable: false },
      } as T;
  }
}

export const view = {
  theme: {
    enable: async () => {
      const themeParam = getSearchParams().get('theme');
      const mode = themeParam === 'dark' ? 'dark' : 'light';
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-color-mode', mode);
      }
    },
  },
  getContext: async () => {
    const s = ensureState();
    const params = getSearchParams();
    const moduleKey = params.get('module') ?? s.moduleKey;
    return {
      accountId: 'user-1',
      cloudId: 'mock-cloud',
      moduleKey,
      siteUrl: 'https://example.atlassian.net',
      locale: 'en-US',
      theme: { colorMode: params.get('theme') === 'dark' ? 'dark' : 'light' },
      extension: {
        issue: { id: '10012', key: s.issueKey },
        project: { key: 'SW' },
      },
    };
  },
  refresh: async () => {},
  close: async () => {},
};
