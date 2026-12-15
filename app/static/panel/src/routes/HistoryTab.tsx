import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GetVersionDiffRes,
  IssueState,
  RestoreRes,
  VersionSummary,
} from '../../../../src/core/api';
import type { FieldName } from '../../../../src/core/types';
import { formatRelativeTime } from '../a11y';
import { panelApi } from '../api';
import { DiffView } from '../components/DiffView';
import { EmptyState } from '../components/EmptyState';
import type { ErrorState } from '../components/ErrorBanner';
import { Button, Lozenge, SectionMessage, Spinner } from '../components/ui';
import { VERSION_SOURCE_LABELS } from '../strings';

const PAGE_LIMIT = 20;

interface ActiveDiffState {
  version: VersionSummary;
  against: 'previous' | 'current';
  data: GetVersionDiffRes;
  selectedFields: FieldName[];
}

export function HistoryTab({
  issueKey,
  issueState,
  initialCompareVersionId,
  onClearInitialCompare,
  onReloadIssue,
  onError,
  onAnnounce,
}: {
  issueKey: string;
  issueState: IssueState;
  initialCompareVersionId: string | null;
  onClearInitialCompare: () => void;
  onReloadIssue: () => Promise<void>;
  onError: (err: ErrorState | null, retry?: () => void) => void;
  onAnnounce: (msg: string) => void;
}) {
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [loadingList, setLoadingList] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [unprotectOpen, setUnprotectOpen] = useState(false);
  const [activeDiff, setActiveDiff] = useState<ActiveDiffState | null>(null);
  const [restoreResult, setRestoreResult] = useState<{
    res: RestoreRes;
    restoredFromAt: string;
  } | null>(null);

  const restoreHeadingRef = useRef<HTMLHeadingElement>(null);

  const loadVersions = useCallback(
    async (cursor?: string, append = false) => {
      setLoadingList(true);
      const res = await panelApi.listVersions({
        issueKey,
        limit: PAGE_LIMIT,
        ...(cursor ? { cursor } : {}),
      });
      setLoadingList(false);
      if (!res.ok) {
        onError(
          {
            error: 'error' in res ? res.error : undefined,
            message: 'rejected' in res ? res.message : undefined,
            retryable: 'error' in res ? res.error.retryable !== false : true,
          },
          () => void loadVersions(cursor, append)
        );
        return;
      }
      setVersions((prev) => (append ? [...prev, ...res.data.items] : res.data.items));
      setNextCursor(res.data.nextCursor);
    },
    [issueKey, onError]
  );

  useEffect(() => {
    if (issueState.protection.protected || initialCompareVersionId) {
      void loadVersions();
    } else {
      setVersions([]);
      setNextCursor(undefined);
    }
  }, [initialCompareVersionId, issueState.protection.protected, loadVersions]);

  const openDiff = useCallback(
    async (version: VersionSummary, against: 'previous' | 'current') => {
      setBusyAction(`diff:${against}`);
      onError(null);
      const res = await panelApi.getVersionDiff({
        issueKey,
        versionId: version.versionId,
        against,
      });
      setBusyAction(null);
      if (!res.ok) {
        onError(
          {
            error: 'error' in res ? res.error : undefined,
            message: 'rejected' in res ? res.message : undefined,
            retryable: 'error' in res ? res.error.retryable !== false : true,
          },
          () => void openDiff(version, against)
        );
        return;
      }
      const fields = res.data.diff.map((d) => d.field);
      setActiveDiff({
        version,
        against,
        data: res.data,
        selectedFields: fields,
      });
      setRestoreResult(null);
    },
    [issueKey, onError]
  );

  const restoreTargetVersionId =
    activeDiff?.against === 'current' ? activeDiff.version.versionId : undefined;
  useEffect(() => {
    if (restoreTargetVersionId) {
      restoreHeadingRef.current?.focus();
    }
  }, [restoreTargetVersionId]);

  useEffect(() => {
    if (!initialCompareVersionId || versions.length === 0) return;
    const target = versions.find((v) => v.versionId === initialCompareVersionId);
    if (target) {
      onClearInitialCompare();
      void openDiff(target, 'current');
    }
  }, [initialCompareVersionId, onClearInitialCompare, openDiff, versions]);

  const handleProtect = async () => {
    setBusyAction('protect');
    onError(null);
    const res = await panelApi.protectIssue({ issueKey });
    setBusyAction(null);
    if (!res.ok) {
      onError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: true,
      });
      return;
    }
    onAnnounce('Issue protection started.');
    await onReloadIssue();
    await loadVersions();
  };

  const handleUnprotect = async () => {
    setBusyAction('unprotect');
    onError(null);
    const res = await panelApi.unprotectIssue({ issueKey });
    setBusyAction(null);
    if (!res.ok) {
      onError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: true,
      });
      return;
    }
    setUnprotectOpen(false);
    setActiveDiff(null);
    onAnnounce('Stopped protecting this issue.');
    await onReloadIssue();
  };

  const handleScanNow = async () => {
    setBusyAction('scan');
    onError(null);
    const res = await panelApi.scanNow({ issueKey });
    setBusyAction(null);
    if (!res.ok) {
      onError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: true,
      });
      return;
    }
    onAnnounce(
      res.data.versionsRecorded > 0
        ? 'Check complete: recorded a new version.'
        : 'Check complete: no new changes.'
    );
    await onReloadIssue();
    await loadVersions();
  };

  const handleConfirmRestore = async () => {
    if (!activeDiff || activeDiff.against !== 'current') return;
    setBusyAction('restore');
    onError(null);
    const targetVersion = activeDiff.version;
    const res = await panelApi.restoreVersion({
      issueKey,
      versionId: targetVersion.versionId,
      expectedCurrentTokens: activeDiff.data.currentTokens,
      fields: activeDiff.selectedFields,
    });
    setBusyAction(null);
    if (!res.ok) {
      if ('error' in res && res.error.code === 'STALE_VIEW') {
        await openDiff(targetVersion, 'current');
      }
      onError(
        {
          error: 'error' in res ? res.error : undefined,
          message: 'rejected' in res ? res.message : undefined,
          retryable: 'error' in res ? res.error.retryable !== false : true,
        },
        () => void handleConfirmRestore()
      );
      return;
    }
    setActiveDiff(null);
    setRestoreResult({ res: res.data, restoredFromAt: targetVersion.at });
    onAnnounce(`Restored ${issueKey}. This restore can be undone from the Proposals tab.`);
    await onReloadIssue();
    await loadVersions();
  };

  const toggleField = (field: FieldName) => {
    setActiveDiff((prev) => {
      if (!prev) return prev;
      const exists = prev.selectedFields.includes(field);
      const nextFields = exists
        ? prev.selectedFields.filter((f) => f !== field)
        : [...prev.selectedFields, field];
      return { ...prev, selectedFields: nextFields };
    });
  };

  const { protection } = issueState;

  return (
    <section className="rl-list" aria-label="Version history">
      <section className="rl-card" aria-label="Issue protection">
        {!protection.protected ? (
          <>
            <p>
              Protect this issue. Redline records each version and flags edits that remove
              content. It cannot block edits made elsewhere.
            </p>
            <div className="rl-actions">
              <Button
                variant="primary"
                testId="btn-protect"
                disabled={busyAction !== null}
                onClick={() => void handleProtect()}
              >
                {busyAction === 'protect' ? 'Protecting…' : 'Protect this issue'}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div>
              <strong>
                Protected since{' '}
                {protection.since ? formatRelativeTime(protection.since) : 'today'}.
              </strong>{' '}
              Last checked{' '}
              {protection.lastScanAt ? formatRelativeTime(protection.lastScanAt) : 'never'}.
            </div>
            <div className="rl-actions">
              <Button
                variant="secondary"
                testId="btn-scan-now"
                disabled={busyAction !== null}
                onClick={() => void handleScanNow()}
              >
                {busyAction === 'scan' ? 'Checking…' : 'Check now'}
              </Button>
              {!unprotectOpen && (
                <Button
                  variant="secondary"
                  testId="btn-unprotect"
                  disabled={busyAction !== null}
                  onClick={() => setUnprotectOpen(true)}
                >
                  Stop protecting
                </Button>
              )}
            </div>
            {unprotectOpen && (
              <div className="rl-modal-inline">
                <p>History is kept until it expires.</p>
                <div className="rl-actions">
                  <Button
                    variant="danger"
                    testId="btn-unprotect-confirm"
                    disabled={busyAction === 'unprotect'}
                    onClick={() => void handleUnprotect()}
                  >
                    {busyAction === 'unprotect' ? 'Stopping…' : 'Confirm stop protecting'}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busyAction === 'unprotect'}
                    onClick={() => setUnprotectOpen(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {restoreResult && (
        <SectionMessage
          appearance="success"
          title="Restored"
          testId="restore-result"
        >
          Restored. {issueKey} now has the content from{' '}
          {formatRelativeTime(restoreResult.restoredFromAt)}. This restore can be undone from the
          Proposals tab.
        </SectionMessage>
      )}

      {activeDiff && activeDiff.against === 'current' && (
        <section className="rl-modal-inline" data-testid="restore-preview">
          <h2 ref={restoreHeadingRef} tabIndex={-1}>
            If you restore this version, these changes are made
          </h2>

          {!activeDiff.data.restorable ? (
            <p>
              This version&apos;s snapshot was deleted after the retention period.
            </p>
          ) : (
            <>
              <DiffView diff={activeDiff.data.diff} testId="restore-diff" />

              {activeDiff.data.diff.length > 0 && (
                <fieldset className="rl-card">
                  <legend>Fields to restore</legend>
                  {activeDiff.data.diff.map((d) => {
                    const checked = activeDiff.selectedFields.includes(d.field);
                    return (
                      <label key={d.field} className="rl-actions">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={busyAction === 'restore'}
                          onChange={() => toggleField(d.field)}
                        />
                        <span>{d.field}</span>
                      </label>
                    );
                  })}
                </fieldset>
              )}
            </>
          )}

          <div className="rl-actions">
            <Button
              variant="primary"
              testId="btn-restore-confirm"
              disabled={
                !activeDiff.data.restorable ||
                activeDiff.selectedFields.length === 0 ||
                busyAction !== null
              }
              onClick={() => void handleConfirmRestore()}
            >
              {busyAction === 'restore' ? 'Restoring…' : 'Restore this version'}
            </Button>
            <Button
              variant="secondary"
              disabled={busyAction === 'restore'}
              onClick={() => setActiveDiff(null)}
            >
              Cancel
            </Button>
          </div>
          {!activeDiff.data.restorable && (
            <span>This version&apos;s snapshot was deleted after the retention period.</span>
          )}
        </section>
      )}

      {activeDiff && activeDiff.against === 'previous' && (
        <section className="rl-card" data-testid="version-diff-previous">
          <div className="rl-header">
            <strong>Changes in this version</strong>
            <Button variant="secondary" onClick={() => setActiveDiff(null)}>
              Close
            </Button>
          </div>
          <DiffView diff={activeDiff.data.diff} testId="version-changes-diff" />
        </section>
      )}

      {loadingList && versions.length === 0 && (
        <Spinner label="Loading version history…" />
      )}

      {!loadingList && versions.length === 0 && (
        <EmptyState isSample={false} tab="history" />
      )}

      {versions.length > 0 && (
        <section className="rl-list" data-testid="history-list" aria-label="Recorded versions">
          {versions.map((v) => {
            const actorLabel = v.actor?.displayName ?? 'someone';
            const sourceLabel = VERSION_SOURCE_LABELS[v.source] ?? v.source;
            return (
              <article key={v.versionId} className="rl-card" data-testid="version-row">
                <div className="rl-card__meta">
                  <time dateTime={v.at} title={v.at}>
                    {formatRelativeTime(v.at)}
                  </time>
                  <span>{actorLabel}</span>
                  <span>{sourceLabel}</span>
                  {v.isCurrent && <Lozenge appearance="inprogress">Current</Lozenge>}
                  {v.damage && <Lozenge appearance="removed">Content lost</Lozenge>}
                </div>
                <div>
                  {v.changedFields.length > 0
                    ? `Changed: ${v.changedFields.join(', ')}`
                    : 'Baseline snapshot'}
                </div>
                <div className="rl-actions">
                  <Button
                    variant="secondary"
                    testId="btn-version-changes"
                    disabled={busyAction !== null}
                    onClick={() => void openDiff(v, 'previous')}
                  >
                    Show changes
                  </Button>
                  <Button
                    variant="secondary"
                    testId="btn-version-compare"
                    disabled={busyAction !== null}
                    onClick={() => void openDiff(v, 'current')}
                  >
                    Compare with current
                  </Button>
                </div>
              </article>
            );
          })}
          {nextCursor && (
            <div>
              <Button
                variant="secondary"
                disabled={loadingList}
                onClick={() => void loadVersions(nextCursor, true)}
              >
                Show more
              </Button>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
