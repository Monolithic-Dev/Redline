import { useCallback, useEffect, useState } from 'react';
import type { HomeState } from '../../../../src/core/api';
import { panelApi } from '../api';
import { AgentScorecard } from '../components/AgentScorecard';
import type { ErrorState } from '../components/ErrorBanner';
import { ErrorBanner } from '../components/ErrorBanner';
import { JudgeTour } from '../components/JudgeTour';
import { RiskLozenge } from '../components/RiskLozenge';
import { Button, LimitsLink, Lozenge, Spinner } from '../components/ui';
import { EMPTY_STATES, STATUS_APPEARANCE, STATUS_LABELS } from '../strings';

export function Home() {
  const [home, setHome] = useState<HomeState | null>(null);
  const [projectKey, setProjectKey] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createdNote, setCreatedNote] = useState<string | null>(null);
  const [createdIssueKey, setCreatedIssueKey] = useState<string | null>(null);
  const [error, setError] = useState<ErrorState | null>(null);

  const loadHome = useCallback(async (selectedProject?: string) => {
    setLoading(true);
    setError(null);
    const res = await panelApi.getHomeState(
      selectedProject ? { projectKey: selectedProject } : {}
    );
    setLoading(false);
    if (!res.ok) {
      setError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: true,
      });
      return;
    }
    setHome(res.data);
    setProjectKey(res.data.projectKey ?? res.data.projects[0]?.key ?? '');
  }, []);

  useEffect(() => {
    void loadHome();
  }, [loadHome]);

  const handleCreateSample = async () => {
    if (!projectKey) return;
    setCreating(true);
    setError(null);
    const res = await panelApi.createSample({ projectKey });
    setCreating(false);
    if (!res.ok) {
      setError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: true,
      });
      return;
    }
    setCreatedIssueKey(res.data.issueKey);
    setCreatedNote(res.data.note);
    await loadHome(projectKey);
  };

  return (
    <main className="rl-shell" data-testid="home-root">
      <header className="rl-header">
        <div>
          <h1>Redline</h1>
          <p>Review AI edits before they touch Jira.</p>
        </div>
        <LimitsLink />
      </header>

      {error && (
        <ErrorBanner
          state={error}
          onRetry={() => void loadHome(projectKey || undefined)}
          onDismiss={() => setError(null)}
        />
      )}

      {loading && <Spinner label="Loading Redline Home…" testId="panel-loading" />}

      {!loading && home && (
        <>
          {home.features.guidedTour && <JudgeTour home={home} />}

          <section className="rl-card" aria-label="Try Redline on a sample issue">
            <h2>Try it on a sample issue</h2>
            {home.projects.length === 0 ? (
              <p>No project where you can create issues was found.</p>
            ) : (
              <div className="rl-list">
                <label htmlFor="rl-home-project">Project</label>
                <select
                  id="rl-home-project"
                  className="rl-select"
                  data-testid="home-project-select"
                  value={projectKey}
                  disabled={creating}
                  onChange={(e) => {
                    const next = e.target.value;
                    setProjectKey(next);
                    void loadHome(next);
                  }}
                >
                  {home.projects.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.key} — {p.name}
                    </option>
                  ))}
                </select>
                <div className="rl-actions">
                  <Button
                    variant="primary"
                    testId="btn-create-sample"
                    disabled={creating || !projectKey}
                    onClick={() => void handleCreateSample()}
                  >
                    {creating ? 'Creating sample…' : 'Create sample issue'}
                  </Button>
                </div>
              </div>
            )}

            {createdIssueKey && (
              <div className="rl-banner rl-banner--success" data-testid="sample-result">
                <strong>Sample issue created: {createdIssueKey}</strong>
                {createdNote && <span>{createdNote}</span>}
              </div>
            )}

            <div>
              <h3>Sample issues</h3>
              {home.sampleIssues.length === 0 ? (
                <p>{EMPTY_STATES.noSamplesBody}</p>
              ) : (
                <ul className="rl-list">
                  {home.sampleIssues.map((s) => (
                    <li key={s.key} className="rl-card" data-testid="sample-row">
                      <strong>{s.key}</strong> — {s.summary}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="rl-card" data-testid="home-queue" aria-label="Waiting for review">
            <h2>Waiting for review ({home.open.length})</h2>
            {home.open.length === 0 ? (
              <p>No open proposals waiting for review right now.</p>
            ) : (
              <ul className="rl-list">
                {home.open.map((item) => (
                  <li key={item.id} className="rl-card" data-testid="home-queue-row">
                    <div className="rl-card__meta">
                      <strong>{item.issueKey}</strong>
                      <Lozenge appearance={STATUS_APPEARANCE[item.status]}>
                        {STATUS_LABELS[item.status]}
                      </Lozenge>
                      <RiskLozenge tier={item.riskTier} />
                    </div>
                    <div>{item.rationale}</div>
                    <div>{item.summaryLine}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {home.features.agentScorecard && (
            <AgentScorecard records={home.recent ?? home.open} />
          )}

          <section className="rl-card" data-testid="home-connect" aria-label="Connect an agent">
            <h2>Connect an agent</h2>
            <ul>
              <li>
                <strong>Rovo:</strong> Ask Redline Assistant directly inside Jira.
              </li>
              <li>
                <strong>MCP endpoint:</strong>{' '}
                <code>/gateway/api/forge/mcp/{home.app.contract}</code>
              </li>
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
