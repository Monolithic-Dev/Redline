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
  const delayMs = params.get('slow') === '1' ? 450 : 10;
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

    case 'proposeFromPanel': {
      if (typeof window !== 'undefined') {
        (window as unknown as { __redlineLastPropose?: unknown }).__redlineLastPropose = payload;
      }
      const rationale = String(payload.rationale ?? '').trim();
      const changes = Array.isArray(payload.changes) ? payload.changes : [];
      if (!rationale || changes.length === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Rationale and at least one change are required.',
            retryable: false,
          },
        } as T;
      }
      const firstOp = (changes[0] ?? {}) as Record<string, unknown>;
      if (firstOp.op === 'replace_text' && firstOp.find === '__MISSING__') {
        return {
          ok: false,
          error: {
            code: 'ANCHOR_NOT_FOUND',
            message: 'This text is no longer in the issue.',
            hint: 'Copy exact wording from the issue description.',
            retryable: false,
          },
        } as T;
      }
      const nextIdx = Object.keys(s.changesets).length + 1;
      const newId = `cs_10012_01JHXPANEL0000000000000${String(nextIdx).padStart(2, '0')}`;
      const newSummaryLine =
        firstOp.field === 'summary'
          ? `set summary to ${String(firstOp.value ?? '')}`
          : firstOp.field === 'labels'
            ? `add label ${String(firstOp.value ?? '')}`
            : firstOp.op === 'insert_block_after'
              ? 'insert 1 block'
              : 'edit text';
      const nowIso = '2026-12-03T09:21:00.000Z';
      const summary = {
        id: newId,
        issueKey: s.issueKey,
        status: 'proposed' as const,
        via: 'panel' as const,
        agentName: null,
        proposedBy: { accountId: 'user-1', displayName: 'Rk', kind: 'person' as const },
        riskTier: 'low' as const,
        rationale,
        opCount: changes.length,
        summaryLine: newSummaryLine,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      s.issueState.open = [summary, ...s.issueState.open];
      s.changesets[newId] = {
        changeset: {
          ...summary,
          schema: 1,
          issueId: '10012',
          projectKey: 'SW',
          risk: { tier: 'low', reasons: [] },
          opLabels: [newSummaryLine],
          preserve: {
            before: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
            after: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
            lost: {},
            removedPct: 0,
          },
          flags: {},
          events: [{ at: nowIso, type: 'proposed', by: { accountId: 'user-1', displayName: 'Rk' } }],
        },
        view: {
          issue: { id: '10012', key: s.issueKey, summary: s.issueState.issue.summary },
          currentTokens: { description: 'tok-cur', summary: 'tok-sum', labels: 'tok-lbl', priority: 'tok-pri' },
          resultTokens: { description: 'tok-res', summary: 'tok-sum', labels: 'tok-lbl', priority: 'tok-pri' },
          flags: { stale: false, conflict: false, interleaved: false },
          opStates: [{ index: 0, state: 'ready' }],
          diff: [
            firstOp.field === 'summary'
              ? {
                  field: 'summary',
                  before: s.issueState.issue.summary,
                  after: String(firstOp.value ?? ''),
                }
              : firstOp.field === 'labels'
                ? {
                    field: 'labels',
                    before: '',
                    after: String(firstOp.value ?? ''),
                    added: [String(firstOp.value ?? '')],
                    removed: [],
                  }
                : {
                    field: 'description',
                    blocks: [
                      firstOp.op === 'insert_block_after'
                        ? {
                            kind: 'inserted',
                            blockType: 'paragraph',
                            lines: [
                              {
                                op: 'ins',
                                after: String(firstOp.markdown ?? ''),
                              },
                            ],
                          }
                        : {
                            kind: 'changed',
                            blockType: 'paragraph',
                            lines: [
                              {
                                op: 'mod',
                                before: String(firstOp.find ?? ''),
                                after: String(firstOp.replace ?? ''),
                              },
                            ],
                          },
                    ],
                  },
          ],
          preserve: {
            before: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
            after: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
            lost: {},
            removedPct: 0,
          },
          risk: { tier: 'low', reasons: [] },
          actions: { canMerge: true, canPartialMerge: false, canReject: true, canWithdraw: true, canRevert: false, blockers: [] },
        },
      };
      return {
        ok: true,
        data: { changesetId: newId, summaryLine: newSummaryLine, riskTier: 'low' },
      } as T;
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
      const hasForceRevert = Object.values(resolutions).some((v) => v === 'force-revert');
      const expRes = (payload.expectedResultTokens ?? {}) as Record<string, string | undefined>;
      if (
        entry &&
        !hasForceRevert &&
        entry.view.revertPreview?.resultTokens &&
        expRes.description !== undefined &&
        expRes.description !== entry.view.revertPreview.resultTokens.description
      ) {
        return {
          ok: false,
          error: {
            code: 'STALE_VIEW',
            message: 'Stale revert result tokens',
            retryable: true,
            details: {
              field: 'description',
              expected: expRes.description,
              actual: entry.view.revertPreview.resultTokens.description,
            },
          },
        } as T;
      }
      if (
        Object.keys(resolutions).some(
          (k) => !/^description:\d+$/.test(k) && k !== 'summary' && k !== 'priority'
        )
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Resolution key must use field-qualified format like description:0',
            retryable: false,
          },
        } as T;
      }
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

    case 'protectIssue': {
      const versionId = '01JHXK000000000000000000V1';
      s.issueState.protection = {
        protected: true,
        since: '2026-12-03T09:10:00.000Z',
        lastScanAt: null,
      };
      if (!s.versions || s.versions.length === 0) {
        s.versions = [
          {
            versionId,
            at: '2026-12-03T09:10:00.000Z',
            actor: null,
            source: 'baseline',
            changedFields: ['description', 'summary', 'labels', 'priority'],
            isCurrent: true,
            restorable: true,
          },
        ];
      }
      return { ok: true, data: { protected: true, versionId } } as T;
    }

    case 'unprotectIssue': {
      s.issueState.protection = { protected: false };
      s.issueState.damage = null;
      return { ok: true, data: { protected: false } } as T;
    }

    case 'listVersions': {
      const items = s.versions ?? [];
      const limit = Number(payload.limit ?? 20);
      const offset = Number(payload.cursor ?? 0);
      const slice = items.slice(offset, offset + limit);
      const nextCursor = offset + slice.length < items.length ? String(offset + slice.length) : undefined;
      return {
        ok: true,
        data: { items: slice, ...(nextCursor ? { nextCursor } : {}) },
      } as T;
    }

    case 'getVersionDiff': {
      const versionId = String(payload.versionId ?? '');
      const against = payload.against === 'current' ? 'current' : 'previous';
      const entry = s.versionDiffs?.[versionId]?.[against];
      if (entry) {
        return { ok: true, data: entry } as T;
      }
      return {
        ok: true,
        data: {
          diff: [],
          preserve: { before: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 }, after: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 }, lost: {}, removedPct: 0 },
          currentTokens: s.issueState.currentTokens,
          restorable: true,
        },
      } as T;
    }

    case 'restoreVersion': {
      if (s.staleOnNextRestore) {
        s.staleOnNextRestore = false;
        const vid = String(payload.versionId ?? '');
        const curDiff = s.versionDiffs?.[vid]?.current;
        if (curDiff) {
          curDiff.currentTokens = { description: 'tok-updated-cur', summary: 'tok-cur-sum' };
        }
        return {
          ok: false,
          error: {
            code: 'STALE_VIEW',
            message: 'The issue changed while you were reviewing.',
            retryable: true,
          },
        } as T;
      }
      const restoredId = 'cs_10012_01JHXREST0RE00000000000001';
      const summary = {
        id: restoredId,
        issueKey: s.issueKey,
        status: 'merged' as const,
        via: 'safety-net' as const,
        agentName: null,
        proposedBy: { accountId: 'user-1', displayName: 'Rk', kind: 'person' as const },
        riskTier: 'low' as const,
        rationale: 'Restore version',
        opCount: 0,
        summaryLine: 'restore version from 2026-12-03T09:10:00.000Z',
        createdAt: '2026-12-03T09:30:00.000Z',
        updatedAt: '2026-12-03T09:30:00.000Z',
      };
      s.issueState.recent = [summary, ...s.issueState.recent];
      s.issueState.damage = null;
      return {
        ok: true,
        data: {
          changeset: summary,
          restoredFields: ['description'],
          verification: { ok: true, normalizedByJira: false, interleaved: false, checkedAt: '2026-12-03T09:30:00.000Z' },
        },
      } as T;
    }

    case 'dismissDamage': {
      if (s.issueState.damage) {
        s.issueState.damage = {
          ...s.issueState.damage,
          dismissedAt: '2026-12-03T09:22:00.000Z',
          dismissedBy: { accountId: 'user-1', displayName: 'Rk' },
        };
      }
      return { ok: true, data: { dismissed: true } } as T;
    }

    case 'scanNow': {
      const nowIso = '2026-12-03T09:23:00.000Z';
      s.issueState.protection = { ...s.issueState.protection, lastScanAt: nowIso };
      return {
        ok: true,
        data: { scanned: 1, versionsRecorded: 0, damageFlagged: 0, more: false, at: nowIso },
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

export const router = {
  getUrl: async (loc: string) => new URL(`https://example.atlassian.net${loc}`),
  navigate: async (loc: string) => {
    if (typeof window !== 'undefined') {
      (window as unknown as { __redlineLastNav?: string }).__redlineLastNav = String(loc);
    }
  },
  open: async (loc: string) => {
    if (typeof window !== 'undefined') {
      (window as unknown as { __redlineLastNav?: string }).__redlineLastNav = String(loc);
    }
  },
  reload: async () => {},
};
