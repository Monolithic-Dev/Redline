import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GetChangesetRes,
  IssueState,
  MergeRes,
  RevertRes,
} from '../../../../src/core/api';
import type { FieldDiff, PreserveReport } from '../../../../src/core/types';
import { formatRelativeTime } from '../a11y';
import { panelApi } from '../api';
import { ConflictList } from '../components/ConflictList';
import { DamageBanner } from '../components/DamageBanner';
import { DiffView } from '../components/DiffView';
import { EmptyState } from '../components/EmptyState';
import type { ErrorState } from '../components/ErrorBanner';
import { ErrorBanner } from '../components/ErrorBanner';
import { LimitsLink } from '../components/LimitsLink';
import { NaiveLossCard } from '../components/NaiveLossCard';
import { PreservePill } from '../components/PreservePill';
import { ProposalCard } from '../components/ProposalCard';
import { ProposalComposer } from '../components/ProposalComposer';
import { RevertDialog } from '../components/RevertDialog';
import { RiskLozenge, RiskReasonsList } from '../components/RiskLozenge';
import { Timeline } from '../components/Timeline';
import { Button, Lozenge, SectionMessage, Spinner } from '../components/ui';
import { RISK_LABELS, STATUS_APPEARANCE, STATUS_LABELS, VIA_LABELS } from '../strings';
import { HistoryTab } from './HistoryTab';

const PAGE_SIZE = 20;

function formatSummaryStrip(selected: GetChangesetRes): string {
  const opCount = selected.changeset.opLabels.length || 1;
  const riskLabel = RISK_LABELS[selected.view.risk.tier];
  const after = selected.view.preserve.after;
  const kept: string[] = [];
  if (after.tables > 0) kept.push(`${after.tables} ${after.tables === 1 ? 'table' : 'tables'}`);
  if (after.mentions > 0) kept.push(`${after.mentions} ${after.mentions === 1 ? 'mention' : 'mentions'}`);
  if (after.media > 0) kept.push(`${after.media} ${after.media === 1 ? 'image' : 'images'}`);
  if (after.links > 0) kept.push(`${after.links} ${after.links === 1 ? 'link' : 'links'}`);
  const keepsPart = kept.length > 0 ? `keeps ${kept.join(', ')}` : 'structure kept';
  const conflictCount = selected.view.opStates.filter((o) => o.state === 'conflict').length;
  const conflictPart = `${conflictCount} ${conflictCount === 1 ? 'conflict' : 'conflicts'}`;
  const proposer = selected.changeset.agentName || selected.changeset.proposedBy.displayName || 'someone';
  const via = VIA_LABELS[selected.changeset.via] ?? selected.changeset.via;
  return `${opCount} ${opCount === 1 ? 'change' : 'changes'} · ${riskLabel} · ${keepsPart} · ${conflictPart} · proposed by ${proposer} via ${via}`;
}

function formatAstSummary(issueState: IssueState): string | null {
  const blocks = issueState.blocks;
  const counts = issueState.docCounts;
  if (!blocks && !counts) return null;
  const parts: string[] = [];
  if (blocks) parts.push(`${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'}`);
  if (counts) {
    if (counts.tables > 0) parts.push(`${counts.tables} ${counts.tables === 1 ? 'table' : 'tables'}`);
    if (counts.mentions > 0) parts.push(`${counts.mentions} ${counts.mentions === 1 ? 'mention' : 'mentions'}`);
    if (counts.media > 0) parts.push(`${counts.media} ${counts.media === 1 ? 'image' : 'images'}`);
    if (counts.links > 0) parts.push(`${counts.links} ${counts.links === 1 ? 'link' : 'links'}`);
  }
  return parts.length > 0 ? parts.join(' · ') : '0 blocks';
}

function formatBlastRadius(diff: FieldDiff[], preserve: PreserveReport): string {
  const descDiff = diff.find((d) => d.field === 'description');
  let modified = 0;
  let untouched = 0;
  for (const b of descDiff?.blocks ?? []) {
    if (b.kind === 'unchanged') untouched += b.count;
    else modified += 1;
  }
  const guarded: string[] = [];
  if (preserve.after.tables > 0) guarded.push(`${preserve.after.tables} ${preserve.after.tables === 1 ? 'table' : 'tables'}`);
  if (preserve.after.mentions > 0) guarded.push(`${preserve.after.mentions} ${preserve.after.mentions === 1 ? 'mention' : 'mentions'}`);
  if (preserve.after.media > 0) guarded.push(`${preserve.after.media} ${preserve.after.media === 1 ? 'image' : 'images'}`);
  if (preserve.after.links > 0) guarded.push(`${preserve.after.links} ${preserve.after.links === 1 ? 'link' : 'links'}`);
  const scopePart =
    descDiff && (modified > 0 || untouched > 0)
      ? `${modified} modified block(s) · ${untouched} untouched block(s) preserved byte-for-byte`
      : 'Metadata-only update (description untouched)';
  const guardPart = guarded.length > 0 ? ` · Guarded intact: ${guarded.join(', ')}` : '';
  return `${scopePart}${guardPart}`;
}

function formatMergeReceiptMarkdown(selected: GetChangesetRes, mergeRes: MergeRes | null): string {
  const reviewer =
    selected.changeset.merge?.by.displayName ||
    selected.changeset.merge?.by.accountId ||
    selected.changeset.proposedBy.displayName ||
    'reviewer';
  const mergedAt = selected.changeset.merge?.at ?? mergeRes?.verification.checkedAt ?? selected.changeset.updatedAt;
  const beforeHash = selected.view.currentTokens.description?.slice(0, 12) ?? 'n/a';
  const afterHash = selected.view.resultTokens.description?.slice(0, 12) ?? 'n/a';
  return [
    `### Redline Merge Receipt — ${selected.changeset.issueKey}`,
    `- **Changeset:** \`${selected.changeset.id}\``,
    `- **Merged as:** ${reviewer} (\`asUser\`) at \`${mergedAt}\``,
    `- **Source / Agent:** ${selected.changeset.agentName ?? selected.changeset.via}`,
    `- **Structural risk:** ${selected.view.risk.tier}`,
    `- **SHA-256 verification:** \`${beforeHash}\` -> \`${afterHash}\``,
    `- **Summary:** ${selected.changeset.rationale}`,
  ].join('\n');
}

function formatOrderHint(
  order: 'either' | 'this-first' | 'peer-first' | 'manual' | undefined,
  peerLabel: string
): string | null {
  switch (order) {
    case 'either':
      return 'Either merge order applies cleanly.';
    case 'this-first':
      return 'Recommended order: merge this proposal first (reverse order conflicts).';
    case 'peer-first':
      return `Recommended order: merge ${peerLabel} first (merging this first causes a conflict on the peer).`;
    case 'manual':
      return 'Both merge orders conflict on the same text — review and revise one proposal.';
    default:
      return null;
  }
}

function formatRevisionPrompt(selected: GetChangesetRes): string {
  const cs = selected.changeset;
  const reason =
    cs.review?.comment?.trim() ||
    selected.view.opStates
      .filter((o) => o.state === 'conflict')
      .map((o) => `op ${o.index} (${o.reason ?? 'CONFLICT'})`)
      .join(', ') ||
    'revise proposal against current issue text';
  return `Call get_changeset for ${cs.id} on ${cs.issueKey}, then read_issue_for_edit for ${cs.issueKey}. Address this feedback: "${reason}". Submit a revised proposal via propose_changes with a new requestId (never edit Jira directly).`;
}

export function IssuePanel({ issueKey }: { issueKey: string }) {
  const [issueState, setIssueState] = useState<IssueState | null>(null);
  const [selected, setSelected] = useState<GetChangesetRes | null>(null);
  const [tab, setTab] = useState<'proposals' | 'history'>('proposals');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<ErrorState | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [announcement, setAnnouncement] = useState('');

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectComment, setRejectComment] = useState('');
  const [withdrawConfirmOpen, setWithdrawConfirmOpen] = useState(false);
  const [revertDialogOpen, setRevertDialogOpen] = useState(false);

  const [mergeResult, setMergeResult] = useState<MergeRes | null>(null);
  const [revertResult, setRevertResult] = useState<RevertRes | null>(null);
  const [retryAction, setRetryAction] = useState<(() => void) | null>(null);
  const [compareVersionId, setCompareVersionId] = useState<string | null>(null);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerSeedRationale, setComposerSeedRationale] = useState<string | undefined>(undefined);
  const [receiptCopied, setReceiptCopied] = useState(false);
  const [revisionCopied, setRevisionCopied] = useState(false);

  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const detailRootRef = useRef<HTMLElement>(null);

  const loadIssue = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await panelApi.getIssueState({ issueKey });
    if (!res.ok) {
      setError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: 'error' in res ? res.error.retryable !== false : true,
      });
      setRetryAction(() => () => void loadIssue());
      setLoading(false);
      return;
    }
    setIssueState(res.data);
    setLoading(false);
  }, [issueKey]);

  const openDetail = useCallback(async (changesetId: string) => {
    setBusyAction('open');
    setError(null);
    setRejectOpen(false);
    setRejectComment('');
    setWithdrawConfirmOpen(false);
    setRevertDialogOpen(false);
    const res = await panelApi.getChangeset({ changesetId });
    setBusyAction(null);
    if (!res.ok) {
      setError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: 'error' in res ? res.error.retryable !== false : true,
      });
      setRetryAction(() => () => void openDetail(changesetId));
      return;
    }
    setSelected(res.data);
    setMergeResult(null);
    setRevertResult(null);
    setReceiptCopied(false);
    setRevisionCopied(false);
    setAnnouncement(`Opened proposal: ${res.data.changeset.rationale}`);
  }, []);

  const selectedChangesetId = selected?.changeset.id;
  useEffect(() => {
    if (selectedChangesetId) {
      detailHeadingRef.current?.focus();
    }
  }, [selectedChangesetId]);

  useEffect(() => {
    void loadIssue();
  }, [loadIssue]);

  const shortcutsEnabled = Boolean(
    selected && tab === 'proposals' && issueState?.features.prReviewShortcuts !== false
  );
  useEffect(() => {
    if (!shortcutsEnabled || !selected) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? '';
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable)
      ) {
        return;
      }
      if (rejectOpen || withdrawConfirmOpen || revertDialogOpen) return;

      const root = detailRootRef.current;
      if (!root) return;

      if (e.key === 'j' || e.key === 'k') {
        const blocks = Array.from(
          root.querySelectorAll<HTMLElement>('[data-testid="diff-block-item"]')
        );
        if (blocks.length === 0) return;
        e.preventDefault();
        const curIdx = blocks.indexOf(document.activeElement as HTMLElement);
        const nextIdx =
          e.key === 'j'
            ? curIdx < 0
              ? 0
              : (curIdx + 1) % blocks.length
            : curIdx < 0
              ? blocks.length - 1
              : (curIdx - 1 + blocks.length) % blocks.length;
        blocks[nextIdx]?.focus();
      } else if (e.key === 'm') {
        const mergeBtn = root.querySelector<HTMLButtonElement>('[data-testid="btn-merge"]');
        if (mergeBtn && !mergeBtn.disabled) {
          e.preventDefault();
          mergeBtn.focus();
        }
      } else if (e.key === 'u') {
        if (selected.view.actions.canRevert && busyAction === null) {
          e.preventDefault();
          setRevertDialogOpen(true);
        }
      } else if (e.key === 'n') {
        const openQueue = issueState?.open ?? [];
        if (openQueue.length > 0) {
          const curIdx = openQueue.findIndex((o) => o.id === selected.changeset.id);
          const next = openQueue[(curIdx + 1) % openQueue.length];
          if (next && next.id !== selected.changeset.id) {
            e.preventDefault();
            void openDetail(next.id);
          }
        }
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutHelpOpen((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    busyAction,
    issueState?.open,
    openDetail,
    rejectOpen,
    revertDialogOpen,
    selected,
    shortcutsEnabled,
    withdrawConfirmOpen,
  ]);

  const refreshCurrent = useCallback(async () => {
    if (selected) {
      await openDetail(selected.changeset.id);
    } else {
      await loadIssue();
    }
  }, [loadIssue, openDetail, selected]);

  const handleSampleScenario = useCallback(
    async (scenario: 'basic' | 'rebase' | 'conflict') => {
      setBusyAction('sample');
      setError(null);
      const res = await panelApi.createSample({ issueKey, scenario });
      setBusyAction(null);
      if (!res.ok) {
        setError({
          error: 'error' in res ? res.error : undefined,
          message: 'rejected' in res ? res.message : undefined,
          retryable: true,
        });
        return;
      }
      setAnnouncement(res.data.note);
      await loadIssue();
      if (scenario === 'basic' && res.data.changesetId) {
        await openDetail(res.data.changesetId);
      }
    },
    [issueKey, loadIssue, openDetail]
  );

  const handleMerge = useCallback(
    async (partial: boolean) => {
      if (!selected) return;
      setBusyAction('merge');
      setError(null);
      const req = {
        changesetId: selected.changeset.id,
        expectedCurrentTokens: selected.view.currentTokens,
        expectedResultTokens: selected.view.resultTokens,
        partial,
      };
      const res = await panelApi.mergeChangeset(req);
      setBusyAction(null);
      if (!res.ok) {
        if ('error' in res && res.error.code === 'STALE_VIEW') {
          await openDetail(selected.changeset.id);
        }
        setError({
          error: 'error' in res ? res.error : undefined,
          message: 'rejected' in res ? res.message : undefined,
          retryable: 'error' in res ? res.error.retryable !== false : true,
        });
        setRetryAction(() => () => void handleMerge(partial));
        return;
      }
      setMergeResult(res.data);
      setAnnouncement('Merged into Jira.');
      const refreshed = await panelApi.getChangeset({ changesetId: selected.changeset.id });
      if (refreshed.ok) {
        setSelected(refreshed.data);
      }
      await loadIssue();
    },
    [loadIssue, openDetail, selected]
  );

  const handleReject = useCallback(async () => {
    if (!selected || !rejectComment.trim()) return;
    setBusyAction('reject');
    setError(null);
    const res = await panelApi.rejectChangeset({
      changesetId: selected.changeset.id,
      comment: rejectComment.trim(),
    });
    setBusyAction(null);
    if (!res.ok) {
      setError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: 'error' in res ? res.error.retryable !== false : true,
      });
      return;
    }
    setRejectOpen(false);
    setRejectComment('');
    setAnnouncement('Proposal rejected.');
    setSelected(null);
    await loadIssue();
  }, [loadIssue, rejectComment, selected]);

  const handleWithdraw = useCallback(async () => {
    if (!selected) return;
    setBusyAction('withdraw');
    setError(null);
    const res = await panelApi.withdrawChangeset({
      changesetId: selected.changeset.id,
    });
    setBusyAction(null);
    if (!res.ok) {
      setError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: 'error' in res ? res.error.retryable !== false : true,
      });
      return;
    }
    setWithdrawConfirmOpen(false);
    setAnnouncement('Proposal withdrawn.');
    setSelected(null);
    await loadIssue();
  }, [loadIssue, selected]);

  const handleRevert = useCallback(
    async (resolutions: Record<string, 'keep-current' | 'force-revert'>) => {
      if (!selected) return;
      setBusyAction('revert');
      setError(null);
      const hasForceRevert = Object.values(resolutions).some((v) => v === 'force-revert');
      const expectedResultTokens = hasForceRevert
        ? {}
        : (selected.view.revertPreview?.resultTokens ?? {});
      const res = await panelApi.revertChangeset({
        changesetId: selected.changeset.id,
        expectedCurrentTokens: selected.view.currentTokens,
        expectedResultTokens,
        resolutions,
      });
      setBusyAction(null);
      if (!res.ok) {
        if ('error' in res && res.error.code === 'STALE_VIEW') {
          await openDetail(selected.changeset.id);
        }
        setError({
          error: 'error' in res ? res.error : undefined,
          message: 'rejected' in res ? res.message : undefined,
          retryable: 'error' in res ? res.error.retryable !== false : true,
        });
        return;
      }
      setRevertDialogOpen(false);
      setRevertResult(res.data);
      setAnnouncement('Merge undone.');
      const refreshed = await panelApi.getChangeset({ changesetId: selected.changeset.id });
      if (refreshed.ok) {
        setSelected(refreshed.data);
      }
      await loadIssue();
    },
    [loadIssue, openDetail, selected]
  );

  const handleDismissDamage = useCallback(async () => {
    setBusyAction('dismiss');
    setError(null);
    const res = await panelApi.dismissDamage({ issueKey });
    setBusyAction(null);
    if (!res.ok) {
      setError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: true,
      });
      return;
    }
    setAnnouncement('Damage warning dismissed.');
    await loadIssue();
  }, [issueKey, loadIssue]);

  const safetyNetOn = Boolean(
    issueState?.features.safetyNet && issueState?.settings.safetyNetEnabled
  );
  const initialLoading = loading && !issueState;
  const isSampleIssue = /\[Redline sample\]|\(Redline sample\)/i.test(
    issueState?.issue.summary ?? ''
  );
  const openList = issueState?.open ?? [];
  const recentList = issueState?.recent ?? [];
  const visibleOpen = openList.slice(0, visibleLimit);

  return (
    <main className="rl-shell" data-testid="panel-root">
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      <header className="rl-header">
        <div>
          <h1 className="rl-title">Redline</h1>
          {issueState && <span> — {issueState.issue.key}</span>}
        </div>
        <div className="rl-actions">
          {issueState?.permissions.canEdit && tab === 'proposals' && !selected && (
            <Button
              variant="primary"
              testId="btn-open-composer"
              disabled={loading || busyAction !== null}
              onClick={() => setComposerOpen((v) => !v)}
            >
              {composerOpen ? 'Close composer' : '+ Propose edit'}
            </Button>
          )}
          <Button
            variant="secondary"
            testId="panel-refresh"
            disabled={loading || busyAction !== null}
            onClick={() => void refreshCurrent()}
          >
            Refresh
          </Button>
        </div>
      </header>

      {error && (
        <ErrorBanner
          state={error}
          onRetry={error.retryable && retryAction ? retryAction : undefined}
          onDismiss={() => setError(null)}
        />
      )}

      {safetyNetOn && issueState?.damage && !issueState.damage.dismissedAt && (
        <DamageBanner
          damage={issueState.damage}
          busy={busyAction !== null}
          onCompareAndRestore={(versionId) => {
            setCompareVersionId(versionId);
            setSelected(null);
            setTab('history');
          }}
          onDismiss={() => void handleDismissDamage()}
        />
      )}

      {!initialLoading && issueState && formatAstSummary(issueState) && (
        <div className="rl-context-bar" data-testid="ast-context-bar">
          <span>
            <strong>AST context:</strong> {formatAstSummary(issueState)}
          </span>
          {issueState.currentTokens.description && (
            <span className="rl-token-code">
              hash:{issueState.currentTokens.description.slice(0, 10)}
            </span>
          )}
        </div>
      )}

      <nav className="rl-tabs" role="tablist" aria-label="Redline sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'proposals'}
          className="rl-tab"
          data-testid="panel-tab-proposals"
          onClick={() => setTab('proposals')}
        >
          Proposals ({openList.length})
        </button>
        {safetyNetOn && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            className="rl-tab"
            data-testid="panel-tab-history"
            onClick={() => {
              setTab('history');
              setSelected(null);
            }}
          >
            History
          </button>
        )}
      </nav>

      {initialLoading && <Spinner label="Loading proposals…" testId="panel-loading" />}

      {!initialLoading && tab === 'history' && safetyNetOn && issueState && (
        <HistoryTab
          issueKey={issueKey}
          issueState={issueState}
          initialCompareVersionId={compareVersionId}
          onClearInitialCompare={() => setCompareVersionId(null)}
          onReloadIssue={loadIssue}
          onError={(err, retry) => {
            setError(err);
            setRetryAction(retry ? () => retry : null);
          }}
          onAnnounce={setAnnouncement}
        />
      )}

      {!initialLoading && tab === 'proposals' && !selected && (
        <>
          {composerOpen && issueState && (
            <ProposalComposer
              issueKey={issueKey}
              currentSummary={issueState.issue.summary}
              blocks={issueState.blocks}
              initialRationale={composerSeedRationale}
              busy={busyAction !== null}
              onStartBusy={() => setBusyAction('propose')}
              onStopBusy={() => setBusyAction(null)}
              onError={(err) => setError(err)}
              onCancel={() => {
                setComposerOpen(false);
                setComposerSeedRationale(undefined);
              }}
              onProposed={(newId) => {
                setComposerOpen(false);
                setComposerSeedRationale(undefined);
                setAnnouncement('Proposal created for review.');
                void (async () => {
                  await loadIssue();
                  await openDetail(newId);
                })();
              }}
            />
          )}

          {openList.length === 0 && recentList.length === 0 && (
            <EmptyState
              isSample={isSampleIssue}
              tab="proposals"
              busy={busyAction === 'sample'}
              onTrySample={
                isSampleIssue ? () => void handleSampleScenario('basic') : undefined
              }
              onSimulateRebase={
                isSampleIssue ? () => void handleSampleScenario('rebase') : undefined
              }
              onSimulateConflict={
                isSampleIssue ? () => void handleSampleScenario('conflict') : undefined
              }
            />
          )}

          {visibleOpen.length > 0 && (
            <section className="rl-list" aria-label="Waiting for review">
              {visibleOpen.map((item) => (
                <ProposalCard
                  key={item.id}
                  item={item}
                  onOpen={(id) => void openDetail(id)}
                />
              ))}
              {openList.length > visibleLimit && (
                <div>
                  <Button
                    variant="secondary"
                    testId="proposal-show-more"
                    onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}
                  >
                    Show more ({openList.length - visibleLimit} remaining)
                  </Button>
                </div>
              )}
            </section>
          )}

          {recentList.length > 0 && (
            <section className="rl-list" aria-label="Recent proposals">
              <h2>Recent</h2>
              {recentList.map((item) => (
                <ProposalCard
                  key={item.id}
                  item={item}
                  onOpen={(id) => void openDetail(id)}
                />
              ))}
            </section>
          )}

          {isSampleIssue && (openList.length > 0 || recentList.length > 0) && (
            <section className="rl-card" data-testid="sample-scenarios" aria-label="Sample scenarios">
              <strong>Sample scenarios</strong>
              <p>Try another proposal or simulate a colleague edit before merging.</p>
              <div className="rl-actions">
                <Button
                  variant="primary"
                  testId="btn-scenario-basic"
                  disabled={busyAction === 'sample'}
                  onClick={() => void handleSampleScenario('basic')}
                >
                  Try a sample proposal
                </Button>
                <Button
                  variant="secondary"
                  testId="btn-scenario-rebase"
                  disabled={busyAction === 'sample'}
                  onClick={() => void handleSampleScenario('rebase')}
                >
                  Simulate colleague edit
                </Button>
                <Button
                  variant="secondary"
                  testId="btn-scenario-conflict"
                  disabled={busyAction === 'sample'}
                  onClick={() => void handleSampleScenario('conflict')}
                >
                  Simulate conflict
                </Button>
              </div>
              {busyAction === 'sample' && <Spinner label="Creating scenario…" />}
            </section>
          )}
        </>
      )}

      {!initialLoading && tab === 'proposals' && selected && (
        <section className="rl-list" ref={detailRootRef} data-testid="detail-root">
          <div className="rl-actions">
            <Button
              variant="secondary"
              testId="btn-back"
              onClick={() => {
                setSelected(null);
                setMergeResult(null);
                setRevertResult(null);
              }}
            >
              Back to proposals
            </Button>
            {issueState?.features.prReviewShortcuts !== false && (
              <Button
                variant="link"
                testId="btn-shortcut-help"
                onClick={() => setShortcutHelpOpen((v) => !v)}
              >
                Shortcuts (?)
              </Button>
            )}
          </div>

          {issueState?.features.prReviewShortcuts !== false && (
            <div className="rl-summary-strip" data-testid="review-summary-strip">
              {formatSummaryStrip(selected)}
            </div>
          )}

          {shortcutHelpOpen && issueState?.features.prReviewShortcuts !== false && (
            <div className="rl-card" data-testid="shortcut-help" role="region" aria-label="Keyboard shortcuts">
              <strong>Review shortcuts</strong>
              <span>
                <code>j</code> / <code>k</code> next or previous changed block ·{' '}
                <code>n</code> next waiting proposal · <code>m</code> focus Merge ·{' '}
                <code>u</code> open Undo this merge · <code>?</code> toggle help
              </span>
            </div>
          )}

          <article className="rl-card">
            <h2 ref={detailHeadingRef} tabIndex={-1} data-testid="detail-rationale">
              {selected.changeset.rationale}
            </h2>
            <div className="rl-card__meta">
              <Lozenge appearance={STATUS_APPEARANCE[selected.changeset.status]}>
                {STATUS_LABELS[selected.changeset.status]}
              </Lozenge>
              <RiskLozenge tier={selected.view.risk.tier} testId="detail-risk" />
              <span>
                {selected.changeset.agentName ??
                  VIA_LABELS[selected.changeset.via] ??
                  selected.changeset.via}
              </span>
              <time
                dateTime={selected.changeset.createdAt}
                title={selected.changeset.createdAt}
              >
                {formatRelativeTime(selected.changeset.createdAt)}
              </time>
            </div>
            <RiskReasonsList reasons={selected.view.risk.reasons} />
            <PreservePill preserve={selected.view.preserve} />
            <div className="rl-blast-bar" data-testid="blast-radius-bar">
              <strong>Blast radius:</strong> {formatBlastRadius(selected.view.diff, selected.view.preserve)}
            </div>
            {issueState?.features.naiveLossCard !== false && (
              <NaiveLossCard naiveLoss={selected.view.naiveLoss} />
            )}
          </article>

          {(selected.view.peerOverlaps ?? []).length > 0 && (
            <SectionMessage
              appearance="warning"
              title="Overlapping proposals in queue"
              testId="peer-collision-radar"
            >
              <div>
                {selected.view.peerOverlaps!.length} other waiting{' '}
                {selected.view.peerOverlaps!.length === 1 ? 'proposal touches' : 'proposals touch'} the same
                field(s) on {issueKey}. Merging one first may cause rebasing or conflicts on the others:
              </div>
              <ul>
                {selected.view.peerOverlaps!.map((peer) => {
                  const peerLabel = peer.agentName ?? VIA_LABELS[peer.via] ?? peer.via;
                  const orderHint = formatOrderHint(peer.recommendedOrder, peerLabel);
                  return (
                    <li key={peer.id}>
                      <strong>{peerLabel}</strong> ({peer.fields.join(', ')}): {peer.rationale}
                      {orderHint && (
                        <div className="rl-field-help" data-testid={`peer-order-${peer.recommendedOrder}`}>
                          {orderHint}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </SectionMessage>
          )}

          {selected.view.flags.stale && (
            <SectionMessage
              appearance="warning"
              title="Issue changed since this was proposed"
              testId="banner-stale"
            >
              The diff below is refreshed against the current issue text.
            </SectionMessage>
          )}

          {selected.view.flags.conflict && (
            <SectionMessage
              appearance="danger"
              title="Conflicting changes"
              testId="banner-conflict"
            >
              Some parts no longer match the current text in Jira.
              <ConflictList
                opStates={selected.view.opStates}
                opLabels={selected.changeset.opLabels}
              />
            </SectionMessage>
          )}

          {selected.changeset.status === 'failed' && selected.changeset.failure && (
            <SectionMessage
              appearance="danger"
              title="Previous merge failed"
              testId="banner-failed"
            >
              <div>{selected.changeset.failure.message}</div>
            </SectionMessage>
          )}

          {selected.view.actions.blockers.length > 0 && (
            <SectionMessage appearance="warning" title="Cannot merge right now" testId="banner-blockers">
              {selected.view.actions.blockers.map((blocker, idx) => (
                <div key={idx}>{blocker}</div>
              ))}
            </SectionMessage>
          )}

          {(mergeResult || selected.changeset.status === 'merged') && !revertResult && (
            <SectionMessage
              appearance="success"
              title="Merged into Jira"
              testId="merge-result"
              actions={
                selected.view.actions.canRevert ? (
                  <Button
                    variant="secondary"
                    testId="btn-undo"
                    disabled={busyAction !== null}
                    onClick={() => setRevertDialogOpen(true)}
                  >
                    Undo merge
                  </Button>
                ) : undefined
              }
            >
              {(mergeResult?.verification.ok ?? selected.changeset.merge?.verification.ok) && (
                <div data-testid="merge-result-verified">Verified in Jira.</div>
              )}
              {(mergeResult?.verification.normalizedByJira ??
                selected.changeset.merge?.verification.normalizedByJira) && (
                <div>Jira formatted part of this update (whitespace or links).</div>
              )}
              {(mergeResult?.verification.interleaved ??
                selected.changeset.merge?.verification.interleaved) && (
                <div>
                  Another edit landed right as Redline merged. Refresh to inspect the current
                  issue.
                </div>
              )}
              <div className="rl-receipt-card" data-testid="merge-receipt-card">
                <div className="rl-row-between">
                  <span>
                    <strong>Merge receipt:</strong> written as{' '}
                    {selected.changeset.merge?.by.displayName ??
                      selected.changeset.proposedBy.displayName ??
                      'reviewing user'}{' '}
                    · digest{' '}
                    <code className="rl-token-code">
                      {selected.view.currentTokens.description?.slice(0, 8) ?? 'n/a'} →{' '}
                      {selected.view.resultTokens.description?.slice(0, 8) ?? 'n/a'}
                    </code>
                  </span>
                  <Button
                    variant="link"
                    testId="btn-copy-receipt"
                    onClick={() => {
                      const md = formatMergeReceiptMarkdown(selected, mergeResult);
                      try {
                        void navigator.clipboard?.writeText(md)?.catch(() => undefined);
                      } catch {
                        // Clipboard may be unavailable in restricted contexts
                      }
                      setReceiptCopied(true);
                    }}
                  >
                    {receiptCopied ? 'Copied merge receipt' : 'Copy merge receipt'}
                  </Button>
                </div>
              </div>
            </SectionMessage>
          )}

          {revertResult && (
            <SectionMessage
              appearance="info"
              title={revertResult.partial ? 'Partially undone' : 'Merge undone'}
              testId="revert-result"
            >
              {revertResult.partial
                ? `Reverted ${revertResult.revertedFields.join(', ')}. Kept ${revertResult.skipped.length} later edit(s).`
                : 'Your previous version has been restored in Jira.'}
            </SectionMessage>
          )}

          {revertDialogOpen && selected.view.revertPreview && (
            <RevertDialog
              changesetId={selected.changeset.id}
              preview={selected.view.revertPreview}
              opLabels={selected.changeset.opLabels}
              busy={busyAction === 'revert'}
              onConfirm={(resolutions) => void handleRevert(resolutions)}
              onCancel={() => setRevertDialogOpen(false)}
            />
          )}

          <DiffView diff={selected.view.diff} />

          <details data-testid="detail-ops">
            <summary>Operations ({selected.changeset.opLabels.length})</summary>
            <ul>
              {selected.changeset.opLabels.map((lbl, idx) => (
                <li key={idx}>{lbl}</li>
              ))}
            </ul>
          </details>

          <details data-testid="token-proof-disclosure">
            <summary>Verification &amp; token proof</summary>
            <div className="rl-card">
              <div className="rl-field-help">
                Redline verifies these SHA-256 field digests before locking and writing as you in Jira:
              </div>
              {Object.entries(selected.view.currentTokens).map(([field, tok]) => (
                <div key={field} className="rl-row-between">
                  <strong>{field}</strong>
                  <span className="rl-token-code">
                    {String(tok).slice(0, 12)} → {String(selected.view.resultTokens[field as keyof typeof selected.view.resultTokens] ?? 'unchanged').slice(0, 12)}
                  </span>
                </div>
              ))}
            </div>
          </details>

          <Timeline events={selected.changeset.events} />

          {(selected.changeset.status === 'proposed' || selected.changeset.status === 'failed') && (
            <div className="rl-confidence-list" data-testid="confidence-checklist" aria-label="Pre-merge safety checks">
              <div className="rl-confidence-item" data-ok={Object.keys(selected.view.preserve.lost).length === 0}>
                {Object.keys(selected.view.preserve.lost).length === 0 ? '✓' : '⚠'} Non-target rich nodes preserved
              </div>
              <div className="rl-confidence-item" data-ok={!selected.view.flags.stale}>
                {!selected.view.flags.stale ? '✓ Base tokens current' : '⚠ Issue changed (rebased diff)'}
              </div>
              <div className="rl-confidence-item" data-ok={(selected.view.peerOverlaps ?? []).length === 0}>
                {(selected.view.peerOverlaps ?? []).length === 0
                  ? '✓ No overlapping proposals'
                  : `⚠ ${selected.view.peerOverlaps!.length} overlapping proposal(s)`}
              </div>
              <div className="rl-confidence-item" data-ok={Boolean(issueState?.features.revert)}>
                {issueState?.features.revert ? '✓ 1-click Undo ready' : '– Undo disabled'}
              </div>
            </div>
          )}

          {(selected.changeset.status === 'rejected' || selected.view.flags.conflict) && (
            <div className="rl-actions" data-testid="revision-loop-actions">
              <Button
                variant="secondary"
                testId="btn-copy-revision-prompt"
                onClick={() => {
                  const prompt = formatRevisionPrompt(selected);
                  try {
                    void navigator.clipboard?.writeText(prompt)?.catch(() => undefined);
                  } catch {
                    // Clipboard may be unavailable in restricted contexts
                  }
                  setRevisionCopied(true);
                }}
              >
                {revisionCopied ? 'Copied revision prompt' : 'Copy revision prompt'}
              </Button>
              {issueState?.permissions.canEdit && (
                <Button
                  variant="secondary"
                  testId="btn-revise-composer"
                  onClick={() => {
                    const seed = `Revise: ${selected.changeset.rationale}`;
                    setComposerSeedRationale(seed);
                    setSelected(null);
                    setComposerOpen(true);
                  }}
                >
                  Revise in composer
                </Button>
              )}
            </div>
          )}

          {(selected.changeset.status === 'proposed' || selected.changeset.status === 'failed') && (
            <section className="rl-actions" aria-label="Proposal actions">
              <Button
                variant="primary"
                testId="btn-merge"
                disabled={!selected.view.actions.canMerge || busyAction !== null}
                onClick={() => void handleMerge(false)}
              >
                {busyAction === 'merge' ? 'Merging…' : 'Merge'}
              </Button>

              {!selected.view.actions.canMerge && selected.view.actions.canPartialMerge && (
                <Button
                  variant="primary"
                  testId="btn-merge-partial"
                  disabled={busyAction !== null}
                  onClick={() => void handleMerge(true)}
                >
                  Merge{' '}
                  {selected.view.opStates.filter((s) => s.state === 'ready').length} of{' '}
                  {selected.view.opStates.length} changes
                </Button>
              )}

              {selected.view.actions.canReject && !rejectOpen && (
                <Button
                  variant="secondary"
                  testId="btn-reject"
                  disabled={busyAction !== null}
                  onClick={() => setRejectOpen(true)}
                >
                  Reject
                </Button>
              )}

              {selected.view.actions.canWithdraw && !withdrawConfirmOpen && (
                <Button
                  variant="secondary"
                  testId="btn-withdraw"
                  disabled={busyAction !== null}
                  onClick={() => setWithdrawConfirmOpen(true)}
                >
                  Withdraw
                </Button>
              )}
            </section>
          )}

          {rejectOpen && (
            <div className="rl-modal-inline">
              <label htmlFor="rl-reject-comment">Reason for rejection (required)</label>
              <textarea
                id="rl-reject-comment"
                className="rl-textarea"
                rows={3}
                data-testid="reject-comment"
                value={rejectComment}
                disabled={busyAction === 'reject'}
                onChange={(e) => setRejectComment(e.target.value)}
              />
              <div className="rl-actions">
                <Button
                  variant="danger"
                  testId="reject-submit"
                  disabled={!rejectComment.trim() || busyAction === 'reject'}
                  onClick={() => void handleReject()}
                >
                  {busyAction === 'reject' ? 'Rejecting…' : 'Confirm reject'}
                </Button>
                <Button
                  variant="secondary"
                  testId="reject-cancel"
                  disabled={busyAction === 'reject'}
                  onClick={() => setRejectOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {withdrawConfirmOpen && (
            <div className="rl-modal-inline">
              <p>Withdraw this proposal so it is no longer waiting for review?</p>
              <div className="rl-actions">
                <Button
                  variant="danger"
                  testId="withdraw-confirm"
                  disabled={busyAction === 'withdraw'}
                  onClick={() => void handleWithdraw()}
                >
                  {busyAction === 'withdraw' ? 'Withdrawing…' : 'Confirm withdraw'}
                </Button>
                <Button
                  variant="secondary"
                  disabled={busyAction === 'withdraw'}
                  onClick={() => setWithdrawConfirmOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      <footer>
        <LimitsLink />
      </footer>
    </main>
  );
}
