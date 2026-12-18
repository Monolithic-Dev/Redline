import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import type {
  ApiResult,
  DiagnosticsRes,
  ExportHistoryRes,
  GetSettingsRes,
  PurgeDataRes,
  SaveSettingsRes,
  ScanNowRes,
  SettingsView,
} from '../../../src/core/api';
import { LimitsLink } from '../../panel/src/components/LimitsLink';

interface AuditRow {
  id: string;
  issueKey: string;
  proposer: string;
  agent: string;
  approver: string;
  riskTier: string;
  status: string;
  at: string;
}

interface ExportedChangesetShape {
  id?: string;
  issueKey?: string;
  agentName?: string | null;
  proposedBy?: { displayName?: string; accountId?: string };
  risk?: { tier?: string };
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  merge?: { by?: { displayName?: string; accountId?: string }; at?: string };
  revert?: { by?: { displayName?: string; accountId?: string }; at?: string };
  review?: { by?: { displayName?: string; accountId?: string }; at?: string };
}

function actorLabel(actor?: { displayName?: string; accountId?: string }): string {
  if (!actor) return '—';
  return actor.displayName?.trim() || actor.accountId?.trim() || 'someone';
}

function buildAuditRows(jsonStr: string): AuditRow[] {
  try {
    const parsed = JSON.parse(jsonStr) as { changesets?: ExportedChangesetShape[] };
    const list = Array.isArray(parsed.changesets) ? parsed.changesets : [];
    return list.map((cs) => {
      const approver =
        cs.merge?.by && cs.revert?.by
          ? `${actorLabel(cs.merge.by)} (undone by ${actorLabel(cs.revert.by)})`
          : actorLabel(cs.revert?.by ?? cs.merge?.by ?? cs.review?.by);
      const at = cs.revert?.at ?? cs.merge?.at ?? cs.review?.at ?? cs.updatedAt ?? cs.createdAt ?? '';
      return {
        id: String(cs.id ?? ''),
        issueKey: String(cs.issueKey ?? ''),
        proposer: actorLabel(cs.proposedBy),
        agent: cs.agentName?.trim() || '—',
        approver,
        riskTier: String(cs.risk?.tier ?? 'unknown'),
        status: String(cs.status ?? 'unknown'),
        at,
      };
    });
  } catch {
    return [];
  }
}

function formatAuditMarkdown(projectKey: string, rows: AuditRow[]): string {
  const header = [
    `# Redline Audit Report — Project ${projectKey}`,
    '',
    '| Issue | Agent | Proposer | Reviewer / Approver | Risk | Status | At (UTC) |',
    '|---|---|---|---|---|---|---|',
  ];
  const body = rows.map(
    (r) =>
      `| ${r.issueKey} | ${r.agent} | ${r.proposer} | ${r.approver} | ${r.riskTier} | ${r.status} | ${r.at} |`
  );
  return [...header, ...body, ''].join('\n');
}

async function callResolver<T>(name: string, payload: Record<string, unknown>): Promise<ApiResult<T> | null> {
  try {
    const raw = await invoke<ApiResult<T>>(name, payload);
    const wrapped = raw as unknown as ApiResult<T> | { body?: ApiResult<T> };
    if (wrapped && typeof wrapped === 'object' && 'body' in wrapped && wrapped.body) {
      return wrapped.body;
    }
    return wrapped as ApiResult<T>;
  } catch {
    return null;
  }
}

export function SettingsPage({ projectKey }: { projectKey: string }) {
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [settings, setSettings] = useState<SettingsView>({
    reviewMode: 'review_all',
    allowSelfMerge: true,
    safetyNetEnabled: false,
    damageRemovedPct: 30,
    retentionDays: 90,
  });
  const [lastScanAt, setLastScanAt] = useState<string | undefined>(undefined);
  const [protectedCount, setProtectedCount] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [backfillProgress, setBackfillProgress] = useState<string | null>(null);
  const [purgeConfirm, setPurgeConfirm] = useState('');
  const [purgeStatus, setPurgeStatus] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsRes | null>(null);
  const [auditRows, setAuditRows] = useState<AuditRow[] | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    const res = await callResolver<GetSettingsRes>('getSettings', { projectKey });
    setLoading(false);
    if (!res) {
      setErrorMessage('Could not load project settings.');
      return;
    }
    if (!res.ok) {
      setErrorMessage(res.error.message);
      return;
    }
    setSettings(res.data.settings);
    setIsAdmin(res.data.isAdmin);
    setLastScanAt(res.data.scan.lastScanAt);
    setProtectedCount(res.data.protectedCount);
  }, [projectKey]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setBusy('save');
    setErrorMessage(null);
    setStatusMessage(null);
    setFieldErrors({});
    const res = await callResolver<SaveSettingsRes>('saveSettings', {
      projectKey,
      settings,
    });
    setBusy(null);
    if (!res) {
      setErrorMessage('Could not save settings.');
      return;
    }
    if (!res.ok) {
      const nextErrors: Record<string, string> = {};
      const issues = res.error.details?.issues;
      if (Array.isArray(issues)) {
        for (const item of issues as { path?: string; message?: string }[]) {
          if (item.path && item.message) {
            nextErrors[item.path] = item.message;
          }
        }
      }
      setFieldErrors(nextErrors);
      setErrorMessage(res.error.message);
      return;
    }
    setSettings(res.data.settings);
    setStatusMessage('Settings saved.');
  };

  const handleBackfill = async () => {
    setBusy('backfill');
    setErrorMessage(null);
    setBackfillProgress('Starting protection backfill…');
    let totalProtected = 0;
    let more = true;

    while (more) {
      const res = await callResolver<ScanNowRes>('scanNow', {
        projectKey,
        mode: 'backfill',
      });
      if (!res) {
        setErrorMessage('Backfill request failed.');
        break;
      }
      if (!res.ok) {
        setErrorMessage(res.error.message);
        break;
      }
      totalProtected += res.data.versionsRecorded;
      more = res.data.more;
      setBackfillProgress(`Protected ${Math.min(totalProtected, 200)} of up to 200`);
      setLastScanAt(res.data.at);
    }

    setBusy(null);
    await loadSettings();
  };

  const handleScanProject = async () => {
    setBusy('scan');
    setErrorMessage(null);
    setStatusMessage(null);
    const res = await callResolver<ScanNowRes>('scanNow', { projectKey, mode: 'scan' });
    setBusy(null);
    if (!res) {
      setErrorMessage('Scan request failed.');
      return;
    }
    if (!res.ok) {
      setErrorMessage(res.error.message);
      return;
    }
    setLastScanAt(res.data.at);
    setStatusMessage(
      `Checked ${res.data.scanned} issue(s); recorded ${res.data.versionsRecorded} version(s).`
    );
  };

  const handleExport = async () => {
    setBusy('export');
    setErrorMessage(null);
    setStatusMessage(null);
    const res = await callResolver<ExportHistoryRes>('exportHistory', { projectKey });
    setBusy(null);
    if (!res) {
      setErrorMessage('Export request failed.');
      return;
    }
    if (!res.ok) {
      setErrorMessage(res.error.message);
      return;
    }
    const blob = new Blob([res.data.json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `redline-${projectKey}-history.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatusMessage(`Exported ${res.data.changesets} changeset(s) and ${res.data.versions} version(s).`);
  };

  const handleAuditReport = async () => {
    setBusy('audit');
    setErrorMessage(null);
    setStatusMessage(null);
    const res = await callResolver<ExportHistoryRes>('exportHistory', { projectKey });
    setBusy(null);
    if (!res) {
      setErrorMessage('Audit report generation failed.');
      return;
    }
    if (!res.ok) {
      setErrorMessage(res.error.message);
      return;
    }
    const rows = buildAuditRows(res.data.json);
    setAuditRows(rows);
    const md = formatAuditMarkdown(projectKey, rows);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `redline-${projectKey}-audit-report.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatusMessage(`Generated audit report (${rows.length} entry/entries).`);
  };

  const handlePurge = async (scope: 'expired' | 'all') => {
    setBusy(`purge-${scope}`);
    setErrorMessage(null);
    setPurgeStatus(null);
    let done = false;
    let totalCount = 0;

    while (!done) {
      const res = await callResolver<PurgeDataRes>('purgeData', {
        projectKey,
        scope,
        ...(scope === 'all' ? { confirm: purgeConfirm } : {}),
      });
      if (!res) {
        setErrorMessage('Purge request failed.');
        break;
      }
      if (!res.ok) {
        setErrorMessage(res.error.message);
        break;
      }
      const d = res.data.deleted;
      totalCount += d.changesets + d.versions + d.snapshots + d.other;
      done = res.data.done;
      setPurgeStatus(done ? `Deleted ${totalCount} record(s).` : `Deleting… ${totalCount} removed so far`);
    }

    if (scope === 'all' && done) {
      setPurgeConfirm('');
    }
    setBusy(null);
    await loadSettings();
  };

  const handleRunDiagnostics = async () => {
    setBusy('diagnostics');
    setErrorMessage(null);
    const res = await callResolver<DiagnosticsRes>('getDiagnostics', { projectKey });
    setBusy(null);
    if (!res) {
      setErrorMessage('Diagnostics failed.');
      return;
    }
    if (!res.ok) {
      setErrorMessage(res.error.message);
      return;
    }
    setDiagnostics(res.data);
  };

  const controlsDisabled = !isAdmin || busy !== null || loading;

  return (
    <main className="rl-shell" data-testid="settings-root">
      <header className="rl-settings-hero">
        <div className="rl-settings-hero__glow" aria-hidden="true" />
        <div className="rl-settings-hero__copy">
          <span className="rl-eyebrow">
            <span className="rl-eyebrow__dot" />
            Project governance
          </span>
          <h1>Redline Settings</h1>
          <p>Shape how {projectKey} reviews, protects, and learns from every change.</p>
          <div className="rl-settings-hero__proof" aria-label="Settings safeguards">
            <span>Admin controlled</span>
            <span>Audit ready</span>
            <span>Safety first</span>
          </div>
        </div>
        <div className="rl-settings-hero__aside">
          <div className="rl-settings-hero__orb" aria-hidden="true">
            <span>{projectKey.slice(0, 2)}</span>
          </div>
          <LimitsLink />
        </div>
      </header>

      {!loading && !isAdmin && (
        <section className="rl-banner rl-banner--warning" role="status">
          <strong>Only project admins can change these settings.</strong>
        </section>
      )}

      {errorMessage && (
        <section className="rl-banner rl-banner--danger" role="alert">
          <strong>{errorMessage}</strong>
        </section>
      )}

      {statusMessage && (
        <section className="rl-banner rl-banner--success" role="status">
          <span>{statusMessage}</span>
        </section>
      )}

      <section className="rl-card" aria-label="Review settings">
        <h2>Review</h2>
        <fieldset
          className="rl-field"
          data-testid="settings-review-mode"
          disabled={controlsDisabled}
        >
          <legend>Review mode</legend>
          <label className="rl-actions">
            <input
              type="radio"
              name="reviewMode"
              value="review_all"
              checked={settings.reviewMode === 'review_all'}
              onChange={() => setSettings((s) => ({ ...s, reviewMode: 'review_all' }))}
            />
            <span>Review every proposal</span>
          </label>
          <label className="rl-actions">
            <input
              type="radio"
              name="reviewMode"
              value="auto_merge_low"
              checked={settings.reviewMode === 'auto_merge_low'}
              onChange={() => setSettings((s) => ({ ...s, reviewMode: 'auto_merge_low' }))}
            />
            <span>Merge low-risk proposals automatically</span>
          </label>
          <span className="rl-field-help">
            Only low-risk changes by people who can edit the issue. Never changes that remove
            content or touch the title.
          </span>
        </fieldset>

        <label className="rl-actions">
          <input
            type="checkbox"
            data-testid="settings-allow-self-merge"
            disabled={controlsDisabled}
            checked={settings.allowSelfMerge}
            onChange={(e) => setSettings((s) => ({ ...s, allowSelfMerge: e.target.checked }))}
          />
          <span>Allow people to merge their own proposals</span>
        </label>
      </section>

      <section className="rl-card" aria-label="Safety net settings">
        <h2>Safety net</h2>
        <label className="rl-actions">
          <input
            type="checkbox"
            data-testid="settings-safety-net"
            disabled={controlsDisabled}
            checked={settings.safetyNetEnabled}
            onChange={(e) => setSettings((s) => ({ ...s, safetyNetEnabled: e.target.checked }))}
          />
          <span>Turn on the safety net</span>
        </label>

        <div className="rl-field">
          <label htmlFor="rl-damage-pct">Flag when this much text is removed (%)</label>
          <input
            id="rl-damage-pct"
            type="number"
            className="rl-input"
            data-testid="settings-damage-pct"
            disabled={controlsDisabled}
            value={settings.damageRemovedPct}
            onChange={(e) =>
              setSettings((s) => ({ ...s, damageRemovedPct: Number(e.target.value) }))
            }
          />
          {fieldErrors.damageRemovedPct && (
            <span className="rl-field-error">{fieldErrors.damageRemovedPct}</span>
          )}
        </div>

        <div className="rl-actions">
          <button
            type="button"
            className="rl-btn rl-btn--secondary"
            data-testid="btn-backfill"
            disabled={controlsDisabled || !settings.safetyNetEnabled}
            onClick={() => void handleBackfill()}
          >
            {busy === 'backfill' ? 'Protecting…' : 'Protect existing issues'}
          </button>
          <button
            type="button"
            className="rl-btn rl-btn--secondary"
            data-testid="btn-scan-project"
            disabled={controlsDisabled || !settings.safetyNetEnabled}
            onClick={() => void handleScanProject()}
          >
            Check protected issues now
          </button>
        </div>

        <div className="rl-field-help">
          Protected issues: {protectedCount}. Last check: {lastScanAt ?? 'never'}.
        </div>
        {backfillProgress && <div role="status">{backfillProgress}</div>}
      </section>

      <section className="rl-card" aria-label="Data and retention">
        <h2>Data</h2>
        <div className="rl-field">
          <label htmlFor="rl-retention">Keep history for (days)</label>
          <input
            id="rl-retention"
            type="number"
            className="rl-input"
            data-testid="settings-retention"
            disabled={controlsDisabled}
            value={settings.retentionDays}
            onChange={(e) =>
              setSettings((s) => ({ ...s, retentionDays: Number(e.target.value) }))
            }
          />
          {fieldErrors.retentionDays && (
            <span className="rl-field-error">{fieldErrors.retentionDays}</span>
          )}
        </div>

        <div className="rl-actions">
          <button
            type="button"
            className="rl-btn rl-btn--primary"
            data-testid="btn-settings-save"
            disabled={controlsDisabled}
            onClick={() => void handleSave()}
          >
            {busy === 'save' ? 'Saving…' : 'Save settings'}
          </button>
          <button
            type="button"
            className="rl-btn rl-btn--secondary"
            data-testid="btn-export"
            disabled={controlsDisabled}
            onClick={() => void handleExport()}
          >
            Export history
          </button>
          <button
            type="button"
            className="rl-btn rl-btn--secondary"
            data-testid="btn-audit-report"
            disabled={controlsDisabled}
            onClick={() => void handleAuditReport()}
          >
            {busy === 'audit' ? 'Preparing…' : 'Download audit report'}
          </button>
          <button
            type="button"
            className="rl-btn rl-btn--secondary"
            data-testid="btn-purge-expired"
            disabled={controlsDisabled}
            onClick={() => void handlePurge('expired')}
          >
            Delete expired data
          </button>
        </div>

        <div className="rl-field">
          <label htmlFor="rl-purge-confirm">Type DELETE to remove all Redline data for {projectKey}</label>
          <div className="rl-actions">
            <input
              id="rl-purge-confirm"
              type="text"
              className="rl-input"
              data-testid="purge-confirm"
              disabled={controlsDisabled}
              value={purgeConfirm}
              onChange={(e) => setPurgeConfirm(e.target.value)}
            />
            <button
              type="button"
              className="rl-btn rl-btn--danger"
              data-testid="btn-purge-all"
              disabled={controlsDisabled || purgeConfirm !== 'DELETE'}
              onClick={() => void handlePurge('all')}
            >
              Delete all Redline data for this project
            </button>
          </div>
          {purgeStatus && <div role="status">{purgeStatus}</div>}

          {auditRows && (
            <div data-testid="audit-report-preview">
              <h3>Audit trail ({auditRows.length})</h3>
              {auditRows.length === 0 ? (
                <p>No recorded changesets in this export.</p>
              ) : (
                <table className="rl-table">
                  <thead>
                    <tr>
                      <th>Issue</th>
                      <th>Agent</th>
                      <th>Proposer</th>
                      <th>Approver</th>
                      <th>Risk</th>
                      <th>Status</th>
                      <th>At</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditRows.map((row) => (
                      <tr key={row.id || `${row.issueKey}-${row.at}`} data-testid="audit-row">
                        <td>{row.issueKey}</td>
                        <td>{row.agent}</td>
                        <td>{row.proposer}</td>
                        <td>{row.approver}</td>
                        <td>{row.riskTier}</td>
                        <td>{row.status}</td>
                        <td>{row.at}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="rl-card" aria-label="Diagnostics">
        <h2>Diagnostics</h2>
        <div className="rl-actions">
          <button
            type="button"
            className="rl-btn rl-btn--secondary"
            data-testid="diagnostics-run"
            disabled={controlsDisabled}
            onClick={() => void handleRunDiagnostics()}
          >
            {busy === 'diagnostics' ? 'Running…' : 'Run checks'}
          </button>
        </div>

        {diagnostics && (
          <div data-testid="diagnostics-result">
            <table className="rl-table">
              <thead>
                <tr>
                  <th>Check</th>
                  <th>Status</th>
                  <th>Latency</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {diagnostics.checks.map((c) => (
                  <tr key={c.name}>
                    <td>{c.name}</td>
                    <td>{c.ok ? '✓' : '✗'}</td>
                    <td>{c.ms} ms</td>
                    <td>{c.detail ?? 'OK'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="rl-field-help">
              Contract {diagnostics.app.contract} (schema {diagnostics.app.schema}) · Protected:{' '}
              {diagnostics.protectedCount} · Open proposals: {diagnostics.openChangesets} · Last
              scan: {diagnostics.lastScanAt ?? 'never'}
            </p>
          </div>
        )}
      </section>

    </main>
  );
}
