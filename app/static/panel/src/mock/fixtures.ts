import type {
  ChangesetPublic,
  ChangesetSummary,
  ChangesetView,
  GetVersionDiffRes,
  HomeState,
  IssueState,
  VersionSummary,
} from '../../../../src/core/api';
import type { Features } from '../../../../src/core/features';

export const XSS_CORPUS: string[] = [
  '<img src=x onerror=window.__xssExecuted=true>',
  '<script>window.__xssExecuted=true</script>',
  '"><svg onload=window.__xssExecuted=true>',
  '</script><script>window.__xssExecuted=true</script>',
  'javascript:alert(1)',
  '[click me](javascript:window.__xssExecuted=true)',
  '[data link](data:text/html,<script>window.__xssExecuted=true</script>)',
  '&lt;img src=x onerror=alert(1)&gt;',
  '{{constructor.constructor("window.__xssExecuted=true")()}}',
  'super_long_unbroken_token_'.repeat(12),
  'prefix \u202E reversed_bidi \u202C suffix',
  'text\u200Bzero\u200Dwidth',
  '<iframe src="javascript:alert(1)"></iframe>',
  'onmouseover="window.__xssExecuted=true"',
  'data:text/javascript,window.__xssExecuted=true',
];

const NOW = '2026-12-03T09:20:00.000Z';
const CONTRACT_VERSION = '1.0.0';
const SCHEMA = 1 as const;
const BASE_FEATURES: Features = {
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
};
const DEFAULT_PRESERVE = {
  before: { media: 0, mentions: 1, links: 0, tables: 1, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
  after: { media: 0, mentions: 1, links: 0, tables: 1, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
  lost: {},
  removedPct: 4.5,
  attachments: 1,
};

export interface MockScenarioData {
  moduleKey: 'redline-issue-panel' | 'redline-home';
  issueKey: string;
  homeState: HomeState;
  issueState: IssueState;
  changesets: Record<string, { changeset: ChangesetPublic; view: ChangesetView }>;
  versions?: VersionSummary[];
  versionDiffs?: Record<string, { previous: GetVersionDiffRes; current: GetVersionDiffRes }>;
  errorOnLoad?: 'RATE_LIMITED' | 'ISSUE_NOT_FOUND' | 'REJECTED';
  staleOnNextMerge?: boolean;
  staleOnNextRestore?: boolean;
  denyCreateOnProject?: string;
}

function makeSummary(overrides: Partial<ChangesetSummary> = {}): ChangesetSummary {
  return {
    id: 'cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD',
    issueKey: 'SW-12',
    status: 'proposed',
    via: 'rovo',
    agentName: 'Redline Assistant',
    proposedBy: { accountId: 'user-1', displayName: 'Rk', kind: 'person' },
    riskTier: 'medium',
    rationale: 'Fix the typo in step 3 and add acceptance criteria.',
    opCount: 3,
    summaryLine: 'edit text; insert 2 blocks; add label needs-qa',
    createdAt: '2026-12-03T09:14:22.114Z',
    updatedAt: '2026-12-03T09:14:22.114Z',
    ...overrides,
  };
}

function makeDetail(overrides: Partial<ChangesetPublic> = {}): ChangesetPublic {
  return {
    schema: SCHEMA,
    id: 'cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD',
    issueId: '10012',
    issueKey: 'SW-12',
    projectKey: 'SW',
    status: 'proposed',
    via: 'rovo',
    agentName: 'Redline Assistant',
    proposedBy: { accountId: 'user-1', displayName: 'Rk', kind: 'person' },
    rationale: 'Fix the typo in step 3 and add acceptance criteria.',
    createdAt: '2026-12-03T09:14:22.114Z',
    updatedAt: '2026-12-03T09:14:22.114Z',
    risk: { tier: 'medium', reasons: ['MANY_BLOCKS', 'INSERTED_BLOCK'] },
    preserve: DEFAULT_PRESERVE,
    flags: {},
    events: [
      {
        at: '2026-12-03T09:14:22.114Z',
        type: 'proposed',
        by: { accountId: 'user-1', displayName: 'Rk', kind: 'person' },
      },
    ],
    opLabels: [
      'Replace text in description (step 3)',
      'Insert Acceptance criteria block at end of description',
      'Add label needs-qa',
    ],
    ...overrides,
  };
}

function makeView(overrides: Partial<ChangesetView> = {}): ChangesetView {
  return {
    issue: { id: '10012', key: 'SW-12', summary: 'Checkout fails on Safari (Redline sample)' },
    currentTokens: { description: 'tok-cur-desc', labels: 'tok-cur-lbl' },
    resultTokens: { description: 'tok-res-desc', labels: 'tok-res-lbl' },
    flags: { stale: false, conflict: false, interleaved: false },
    opStates: [
      { index: 0, state: 'ready' },
      { index: 1, state: 'ready' },
      { index: 2, state: 'ready' },
    ],
    diff: [
      {
        field: 'description',
        blocks: [
          {
            kind: 'unchanged',
            count: 4,
            preview: 'Customers on Safari cannot complete checkout.',
          },
          {
            kind: 'changed',
            blockType: 'orderedList',
            blockRef: 'b4-1a2b3c4d',
            lines: [
              { op: 'eq', before: '1. Open the store in Safari 17' },
              { op: 'eq', before: '2. Add any item to the cart' },
              {
                op: 'mod',
                before: '3. Click on the clck button, checkout hangs',
                after: '3. Click the Pay button. Checkout hangs after 5 s',
                segments: [
                  { t: 'eq', s: '3. Click ' },
                  { t: 'del', s: 'on ' },
                  { t: 'eq', s: 'the ' },
                  { t: 'del', s: 'clck' },
                  { t: 'ins', s: 'Pay' },
                  { t: 'eq', s: ' button' },
                  { t: 'del', s: ', checkout' },
                  { t: 'ins', s: '. Checkout' },
                  { t: 'eq', s: ' hangs' },
                  { t: 'ins', s: ' after 5 s' },
                ],
              },
            ],
          },
          {
            kind: 'unchanged',
            count: 3,
            preview: "TypeError: undefined is not an object (evaluating 'payment.token')",
          },
          {
            kind: 'inserted',
            blockType: 'heading',
            lines: [{ op: 'ins', after: '## Acceptance criteria' }],
          },
          {
            kind: 'inserted',
            blockType: 'bulletList',
            lines: [
              { op: 'ins', after: '- Pay completes in under 5 s' },
              { op: 'ins', after: '- No console errors on Safari 17' },
              { op: 'ins', after: '- Works on Chrome 120' },
            ],
          },
        ],
      },
      {
        field: 'labels',
        added: ['needs-qa'],
        removed: [],
      },
    ],
    preserve: DEFAULT_PRESERVE,
    naiveLoss: {
      media: 1,
      mentions: 1,
      links: 0,
      tables: 1,
      panels: 0,
      codeBlocks: 0,
      statuses: 0,
      dates: 0,
      emojis: 0,
      unknown: 0,
      totalLost: 3,
    },
    risk: { tier: 'medium', reasons: ['MANY_BLOCKS', 'INSERTED_BLOCK'] },
    actions: {
      canMerge: true,
      canPartialMerge: false,
      canReject: true,
      canWithdraw: true,
      canRevert: false,
      blockers: [],
    },
    ...overrides,
  };
}

export function buildScenario(name: string): MockScenarioData {
  const waitingSummary = makeSummary();
  const earlierSummary = makeSummary({
    id: 'cs_10012_01JHXK11111111111111111111',
    status: 'merged',
    summaryLine: 'add label triage',
    riskTier: 'low',
    rationale: 'Tag for triage queue.',
    opCount: 1,
    createdAt: '2026-12-02T14:00:00.000Z',
    updatedAt: '2026-12-02T14:05:00.000Z',
  });

  const baseHome: HomeState = {
    user: { accountId: 'user-1', displayName: 'Rk' },
    features: BASE_FEATURES,
    projects: [
      { key: 'SW', name: 'Software Demo' },
      { key: 'OPS', name: 'Operations' },
    ],
    projectKey: 'SW',
    open: [waitingSummary],
    recent: [waitingSummary, earlierSummary],
    protectedCount: 1,
    sampleIssues: [
      { key: 'SW-12', summary: 'Checkout fails on Safari (Redline sample)' },
    ],
    app: { version: CONTRACT_VERSION, contract: CONTRACT_VERSION },
  };

  const baseIssueState: IssueState = {
    issue: {
      id: '10012',
      key: 'SW-12',
      projectKey: 'SW',
      summary: 'Checkout fails on Safari (Redline sample)',
    },
    me: { accountId: 'user-1' },
    features: BASE_FEATURES,
    permissions: { canEdit: true, isProjectAdmin: true },
    settings: {
      reviewMode: 'review_all',
      allowSelfMerge: true,
      safetyNetEnabled: true,
      damageRemovedPct: 30,
      retentionDays: 90,
    },
    protection: { protected: true, since: '2026-12-01T10:00:00.000Z', lastScanAt: NOW },
    open: [waitingSummary],
    recent: [earlierSummary],
    damage: null,
    currentTokens: { description: 'tok-cur-desc', summary: 'tok-cur-sum', labels: 'tok-cur-lbl', priority: 'tok-cur-pri' },
    blocks: [
      {
        ref: 'b0-11223344',
        type: 'paragraph',
        lines: ['Customers on Safari cannot complete checkout.'],
      },
      {
        ref: 'b1-22334455',
        type: 'table',
        lines: ['Browser / Result', 'Safari 17 / Hangs after 5 s'],
        rows: [
          ['Browser', 'Result'],
          ['Safari 17', 'Hangs after 5 s'],
        ],
      },
      {
        ref: 'b2-33445566',
        type: 'orderedList',
        lines: ['Click on the clck button, checkout hangs'],
      },
    ],
    docCounts: {
      media: 0,
      mentions: 1,
      links: 0,
      tables: 1,
      unknown: 0,
      statuses: 0,
      dates: 0,
      emojis: 0,
    },
  };

  const baseCsId = waitingSummary.id;
  const changesets: MockScenarioData['changesets'] = {
    [baseCsId]: { changeset: makeDetail(), view: makeView() },
    [earlierSummary.id]: {
      changeset: makeDetail({
        id: earlierSummary.id,
        status: 'merged',
        merge: {
          by: { accountId: 'user-1', displayName: 'Rk' },
          at: '2026-12-02T14:05:00.000Z',
          auto: false,
          partial: false,
          appliedOps: [0],
          skippedOps: [],
          resultTokens: { labels: 'tok-2' },
          risk: { tier: 'low', reasons: [] },
          preserve: { ...DEFAULT_PRESERVE, removedPct: 0 },
          verification: { ok: true, normalizedByJira: false, interleaved: false, checkedAt: '2026-12-02T14:05:01.000Z' },
        },
      }),
      view: makeView({
        actions: {
          canMerge: false,
          canPartialMerge: false,
          canReject: false,
          canWithdraw: false,
          canRevert: true,
          blockers: [],
        },
        revertPreview: {
          diff: [{ field: 'labels', added: [], removed: ['triage'] }],
          patchStates: [{ index: 0, state: 'clean' }],
          resultTokens: { labels: 'tok-1' },
        },
      }),
    },
  };

  if (name === 'empty') {
    return {
      moduleKey: 'redline-issue-panel',
      issueKey: 'SW-99',
      homeState: baseHome,
      issueState: {
        ...baseIssueState,
        issue: { id: '10099', key: 'SW-99', projectKey: 'SW', summary: 'Plain issue' },
        open: [],
        recent: [],
      },
      changesets: {},
    };
  }

  if (name === 'plain-edit') {
    const plainZeroLoss = {
      media: 0,
      mentions: 0,
      links: 0,
      tables: 0,
      panels: 0,
      codeBlocks: 0,
      statuses: 0,
      dates: 0,
      emojis: 0,
      unknown: 0,
      totalLost: 0,
    };
    const zeroPreserve = {
      before: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
      after: { media: 0, mentions: 0, links: 0, tables: 0, unknown: 0, statuses: 0, dates: 0, emojis: 0 },
      lost: {},
      removedPct: 2,
      attachments: 0,
    };
    return {
      moduleKey: 'redline-issue-panel',
      issueKey: 'SW-100',
      homeState: baseHome,
      issueState: {
        ...baseIssueState,
        issue: { id: '10100', key: 'SW-100', projectKey: 'SW', summary: 'Plain paragraph issue' },
        open: [waitingSummary],
      },
      changesets: {
        [baseCsId]: {
          changeset: makeDetail({ issueKey: 'SW-100', issueId: '10100', preserve: zeroPreserve }),
          view: makeView({
            issue: { id: '10100', key: 'SW-100', summary: 'Plain paragraph issue' },
            preserve: zeroPreserve,
            naiveLoss: plainZeroLoss,
          }),
        },
      },
    };
  }

  if (name === 'empty-sample') {
    return {
      moduleKey: 'redline-issue-panel',
      issueKey: 'SW-12',
      homeState: baseHome,
      issueState: {
        ...baseIssueState,
        open: [],
        recent: [],
        issue: { ...baseIssueState.issue, summary: 'Checkout fails on Safari (Redline sample)' },
      },
      changesets: {},
    };
  }

  if (name === 'stale') {
    changesets[baseCsId] = {
      changeset: makeDetail(),
      view: makeView({ flags: { stale: true, conflict: false, interleaved: false } }),
    };
  }

  if (name === 'peer-overlap') {
    changesets[baseCsId] = {
      changeset: makeDetail(),
      view: makeView({
        peerOverlaps: [
          {
            id: 'cs_10012_01JHXPEER0000000000000002',
            agentName: 'Claude MCP',
            via: 'mcp',
            rationale: 'Update rollout notes in description',
            fields: ['description'],
            riskTier: 'low',
            thisFirstOk: true,
            peerFirstOk: false,
            recommendedOrder: 'this-first',
          },
        ],
      }),
    };
  }

  if (name === 'stale-on-merge') {
    return {
      moduleKey: 'redline-issue-panel',
      issueKey: 'SW-12',
      homeState: baseHome,
      issueState: baseIssueState,
      changesets,
      staleOnNextMerge: true,
    };
  }

  if (name === 'conflict') {
    changesets[baseCsId] = {
      changeset: makeDetail(),
      view: makeView({
        flags: { stale: true, conflict: true, interleaved: false },
        opStates: [
          { index: 0, state: 'conflict', reason: 'ANCHOR_NOT_FOUND', detail: 'Edited by a colleague' },
          { index: 1, state: 'ready' },
          { index: 2, state: 'ready' },
        ],
        actions: {
          canMerge: false,
          canPartialMerge: true,
          canReject: true,
          canWithdraw: true,
          canRevert: false,
          blockers: ['Some operations conflict with newer edits.'],
        },
      }),
    };
  }

  if (name === 'conflict-blocker') {
    changesets[baseCsId] = {
      changeset: makeDetail(),
      view: makeView({
        flags: { stale: true, conflict: true, interleaved: false },
        opStates: [
          { index: 0, state: 'conflict', reason: 'ANCHOR_NOT_FOUND' },
          { index: 1, state: 'conflict', reason: 'ANCHOR_NOT_FOUND' },
          { index: 2, state: 'conflict', reason: 'BLOCK_CHANGED' },
        ],
        actions: {
          canMerge: false,
          canPartialMerge: false,
          canReject: true,
          canWithdraw: true,
          canRevert: false,
          blockers: ['You proposed this and self-merge is off.'],
        },
      }),
    };
  }

  if (name === 'failed') {
    const failSummary = makeSummary({ status: 'failed' });
    baseIssueState.open = [failSummary];
    changesets[baseCsId] = {
      changeset: makeDetail({
        status: 'failed',
        failure: {
          at: NOW,
          code: 'JIRA_WRITE_FAILED',
          message: 'Field description is not on the edit screen',
        },
      }),
      view: makeView(),
    };
  }

  if (name === 'merged' || name === 'merged-interleaved' || name === 'merged-normalized' || name === 'merged-partial' || name === 'undo-conflict') {
    const mergedSummary = makeSummary({
      status: 'merged',
      interleaved: name === 'merged-interleaved',
      partial: name === 'merged-partial',
    });
    baseIssueState.open = [];
    baseIssueState.recent = [mergedSummary];
    changesets[baseCsId] = {
      changeset: makeDetail({
        status: 'merged',
        flags: { interleaved: name === 'merged-interleaved' },
        merge: {
          by: { accountId: 'user-1', displayName: 'Rk' },
          at: NOW,
          auto: false,
          partial: name === 'merged-partial',
          appliedOps: name === 'merged-partial' ? [1, 2] : [0, 1, 2],
          skippedOps: name === 'merged-partial' ? [{ index: 0, reason: 'ANCHOR_NOT_FOUND' }] : [],
          resultTokens: { description: 'tok-res-desc' },
          risk: { tier: 'medium', reasons: ['MANY_BLOCKS', 'INSERTED_BLOCK'] },
          preserve: DEFAULT_PRESERVE,
          verification: {
            ok: true,
            normalizedByJira: name === 'merged-normalized',
            interleaved: name === 'merged-interleaved',
            checkedAt: NOW,
          },
        },
      }),
      view: makeView({
        flags: { stale: false, conflict: false, interleaved: name === 'merged-interleaved' },
        actions: {
          canMerge: false,
          canPartialMerge: false,
          canReject: false,
          canWithdraw: false,
          canRevert: true,
          blockers: [],
        },
        revertPreview: {
          diff: [
            {
              field: 'description',
              blocks: [
                {
                  kind: 'changed',
                  blockType: 'orderedList',
                  lines: [
                    {
                      op: 'mod',
                      before: '3. Click the Pay button. Checkout hangs after 5 s',
                      after: '3. Click on the clck button, checkout hangs',
                    },
                  ],
                },
              ],
            },
          ],
          patchStates: [
            {
              index: 0,
              state: name === 'undo-conflict' ? 'conflict' : 'clean',
            },
          ],
          resultTokens: { description: 'tok-before-desc' },
        },
      }),
    };
  }

  if (name === 'xss') {
    const combinedPayloads = XSS_CORPUS.join(' | ');
    const xssSummary = makeSummary({
      id: 'cs_10012_01JHXSSSSSSSSSSSSSSSSSSSSS',
      rationale: combinedPayloads,
      agentName: XSS_CORPUS[0]!,
      proposedBy: { accountId: 'xss-u', displayName: XSS_CORPUS[1]! },
    });
    baseIssueState.open = [xssSummary];
    changesets[xssSummary.id] = {
      changeset: makeDetail({
        id: xssSummary.id,
        rationale: combinedPayloads,
        agentName: XSS_CORPUS[2]!,
        proposedBy: { accountId: 'xss-u', displayName: XSS_CORPUS[3]! },
      }),
      view: makeView({
        diff: [
          {
            field: 'summary',
            before: 'Plain summary',
            after: XSS_CORPUS[4]!,
            segments: [
              { t: 'del', s: XSS_CORPUS[0]! },
              { t: 'ins', s: XSS_CORPUS[5]! },
            ],
          },
          {
            field: 'description',
            blocks: XSS_CORPUS.map((payload, idx) => ({
              kind: 'changed' as const,
              blockType: 'paragraph',
              blockRef: `b${idx}-deadbeef`,
              lines: [
                {
                  op: 'mod' as const,
                  before: `Before ${idx}: ${payload}`,
                  after: `After ${idx}: ${payload}`,
                  segments: [
                    { t: 'del' as const, s: payload },
                    { t: 'ins' as const, s: payload },
                  ],
                },
              ],
            })),
          },
        ],
      }),
    };
  }

  if (name === 'home') {
    return { moduleKey: 'redline-home', issueKey: 'SW-12', homeState: baseHome, issueState: baseIssueState, changesets };
  }
  if (name === 'home-empty') {
    return {
      moduleKey: 'redline-home',
      issueKey: 'SW-12',
      homeState: { ...baseHome, projects: [], projectKey: null, open: [], sampleIssues: [] },
      issueState: baseIssueState,
      changesets,
    };
  }
  if (name === 'home-no-create') {
    return {
      moduleKey: 'redline-home',
      issueKey: 'SW-12',
      homeState: { ...baseHome, projects: [{ key: 'RO', name: 'Read-only project' }], projectKey: 'RO', open: [], sampleIssues: [] },
      issueState: baseIssueState,
      changesets,
      denyCreateOnProject: 'RO',
    };
  }

  if (name === 'error-retry') {
    return {
      moduleKey: 'redline-issue-panel',
      issueKey: 'SW-12',
      homeState: baseHome,
      issueState: baseIssueState,
      changesets,
      errorOnLoad: 'RATE_LIMITED',
    };
  }

  if (name === 'error-rejected') {
    return {
      moduleKey: 'redline-issue-panel',
      issueKey: 'SW-12',
      homeState: baseHome,
      issueState: baseIssueState,
      changesets,
      errorOnLoad: 'REJECTED',
    };
  }

  if (name === 'damage' || name === 'history-protected' || name === 'history-unprotected' || name === 'history-unrestorable' || name === 'history-stale-restore') {
    const v1: VersionSummary = {
      versionId: '01JHXK000000000000000000V1',
      at: '2026-12-03T09:10:00.000Z',
      actor: null,
      source: 'baseline',
      changedFields: ['description', 'summary', 'labels', 'priority'],
      isCurrent: false,
      restorable: name !== 'history-unrestorable',
    };
    const v2: VersionSummary = {
      versionId: '01JHXK000000000000000000V2',
      at: NOW,
      actor: { accountId: 'user-2', displayName: 'Alex', kind: 'person' },
      source: 'event',
      changedFields: ['description'],
      damage: {
        fields: ['description'],
        lost: { media: 1, tables: 1 },
        removedPct: 41.5,
      },
      isCurrent: true,
      restorable: true,
    };

    const restoreDiff: GetVersionDiffRes = {
      diff: [
        {
          field: 'description',
          blocks: [
            {
              kind: 'inserted',
              blockType: 'paragraph',
              lines: [{ op: 'ins', after: 'Restored checkout diagram and test table.' }],
            },
          ],
        },
        {
          field: 'summary',
          before: 'Checkout fails',
          after: 'Checkout fails on Safari',
        },
      ],
      preserve: { ...DEFAULT_PRESERVE, removedPct: 0 },
      currentTokens: { description: 'tok-cur-desc', summary: 'tok-cur-sum' },
      restorable: name !== 'history-unrestorable',
    };

    const prevDiff: GetVersionDiffRes = {
      diff: [
        {
          field: 'description',
          blocks: [
            {
              kind: 'deleted',
              blockType: 'table',
              lines: [{ op: 'del', before: 'Browser | Result | Safari 17 | Works' }],
            },
          ],
        },
      ],
      preserve: { ...DEFAULT_PRESERVE, lost: { tables: 1, media: 1 }, removedPct: 41.5 },
      currentTokens: { description: 'tok-cur-desc' },
      restorable: true,
    };

    const versionDiffs: MockScenarioData['versionDiffs'] = {
      [v1.versionId]: {
        previous: { diff: [], preserve: { ...DEFAULT_PRESERVE, removedPct: 0 }, currentTokens: baseIssueState.currentTokens, restorable: v1.restorable },
        current: restoreDiff,
      },
      [v2.versionId]: {
        previous: prevDiff,
        current: { diff: [], preserve: { ...DEFAULT_PRESERVE, removedPct: 0 }, currentTokens: baseIssueState.currentTokens, restorable: true },
      },
    };

    const isUnprotected = name === 'history-unprotected';
    const hasDamage = name === 'damage' || name === 'history-stale-restore' || name === 'history-unrestorable';

    return {
      moduleKey: 'redline-issue-panel',
      issueKey: 'SW-12',
      homeState: baseHome,
      issueState: {
        ...baseIssueState,
        open: [],
        recent: [earlierSummary],
        protection: isUnprotected
          ? { protected: false }
          : { protected: true, since: '2026-12-03T09:10:00.000Z', lastScanAt: NOW },
        damage: hasDamage
          ? {
              issueId: '10012',
              issueKey: 'SW-12',
              versionId: v2.versionId,
              previousVersionId: v1.versionId,
              fields: ['description'],
              lost: { media: 1, tables: 1 },
              removedPct: 41.5,
              actor: { accountId: 'user-2', displayName: 'Alex', kind: 'person' },
              createdAt: NOW,
            }
          : null,
      },
      changesets,
      versions: isUnprotected ? [] : [v2, v1],
      versionDiffs,
      staleOnNextRestore: name === 'history-stale-restore',
    };
  }

  if (name === 'home-scorecard') {
    const recent = [
      ...Array.from({ length: 12 }, (_, i) =>
        makeSummary({
          id: `cs_10012_01JHXTRUSTED000000000000${String(i).padStart(2, '0')}`,
          agentName: 'TrustedBot',
          status: 'merged',
          riskTier: 'low',
          rationale: `Trusted change #${i + 1}`,
        })
      ),
      ...Array.from({ length: 9 }, (_, i) =>
        makeSummary({
          id: `cs_10012_01JHXALMOST0000000000000${String(i).padStart(2, '0')}`,
          agentName: 'NearlyBot',
          status: 'merged',
          riskTier: 'low',
          rationale: `Nearly earned #${i + 1}`,
        })
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        makeSummary({
          id: `cs_10012_01JHXREVBOT0000000000000${String(i).padStart(2, '0')}`,
          agentName: 'FlakyBot',
          status: i === 0 ? 'reverted' : 'merged',
          riskTier: 'medium',
          partial: i === 1,
          rationale: i === 1 ? 'Conflict resolved cleanly' : `Flaky edit #${i + 1}`,
        })
      ),
      makeSummary({
        id: 'cs_10012_01JHXHOSTILE00000000000001',
        agentName: '<img src=x onerror=window.__xssExecuted=true>',
        status: 'rejected',
        rejectComment: 'Missing acceptance details; vague tone',
        rationale: 'Hostile agent label test',
      }),
    ];
    return {
      moduleKey: 'redline-home',
      issueKey: 'SW-12',
      homeState: {
        ...baseHome,
        recent,
        protectedCount: 2,
      },
      issueState: baseIssueState,
      changesets,
    };
  }

  return {
    moduleKey: 'redline-issue-panel',
    issueKey: 'SW-12',
    homeState: baseHome,
    issueState: baseIssueState,
    changesets,
    versions: [],
    versionDiffs: {},
  };
}

