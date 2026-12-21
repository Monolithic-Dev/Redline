import { router } from '@forge/bridge';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { HomeState } from '../../../../src/core/api';
import { panelApi } from '../api';
import { AgentScorecard } from '../components/AgentScorecard';
import type { ErrorState } from '../components/ErrorBanner';
import { ErrorBanner } from '../components/ErrorBanner';
import { JudgeTour } from '../components/JudgeTour';
import { RiskLozenge } from '../components/RiskLozenge';
import { Button, LimitsLink, Lozenge, Spinner } from '../components/ui';
import { EMPTY_STATES, STATUS_APPEARANCE, STATUS_LABELS } from '../strings';

const FORGE_APP_ID = '93f38277-cb71-47e2-9650-942ea78f5dc2';

export function Home() {
  const [home, setHome] = useState<HomeState | null>(null);
  const [projectKey, setProjectKey] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createdNote, setCreatedNote] = useState<string | null>(null);
  const [createdIssueKey, setCreatedIssueKey] = useState<string | null>(null);
  const [sampleBannerTitle, setSampleBannerTitle] = useState<string>('Sample issue created');
  const [busySampleKey, setBusySampleKey] = useState<string | null>(null);
  const [error, setError] = useState<ErrorState | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [mcpCopied, setMcpCopied] = useState(false);
  const [mcpJsonCopied, setMcpJsonCopied] = useState(false);
  const [rovoCopied, setRovoCopied] = useState(false);

  const openIssueInJira = useCallback(async (issueKey: string) => {
    try {
      await router.open(`/browse/${issueKey}`);
    } catch {
      // Fallback ignored outside Forge Custom UI host
    }
  }, []);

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
    setSampleBannerTitle('Sample issue created');
    setCreatedIssueKey(res.data.issueKey);
    setCreatedNote(res.data.note);
    await loadHome(projectKey);
  };

  const handleRunSampleScenario = async (
    targetIssueKey: string,
    scenario: 'basic' | 'rebase' | 'conflict'
  ) => {
    setBusySampleKey(`${targetIssueKey}:${scenario}`);
    setError(null);
    const res = await panelApi.createSample({ issueKey: targetIssueKey, scenario });
    setBusySampleKey(null);
    if (!res.ok) {
      setError({
        error: 'error' in res ? res.error : undefined,
        message: 'rejected' in res ? res.message : undefined,
        retryable: true,
      });
      return;
    }
    setSampleBannerTitle('Scenario ready');
    setCreatedIssueKey(res.data.issueKey);
    setCreatedNote(res.data.note);
    await loadHome(projectKey || undefined);
  };

  const kpi = useMemo(() => {
    const records = home?.recent ?? home?.open ?? [];
    const mergedCount = records.filter((r) => r.status === 'merged').length;
    const revertedOrRejectedCount = records.filter(
      (r) => r.status === 'reverted' || r.status === 'rejected'
    ).length;
    return {
      open: home?.open.length ?? 0,
      merged: mergedCount,
      undoneOrRejected: revertedOrRejectedCount,
      protectedCount: home?.protectedCount ?? 0,
    };
  }, [home]);

  const activityAgents = useMemo(() => {
    const records = home?.recent ?? [];
    const names = new Set<string>();
    for (const r of records) {
      names.add(r.agentName?.trim() || 'someone');
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [home]);

  const filteredActivity = useMemo(() => {
    const records = home?.recent ?? [];
    return records.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      const label = r.agentName?.trim() || 'someone';
      if (agentFilter !== 'all' && label !== agentFilter) return false;
      return true;
    });
  }, [agentFilter, home, statusFilter]);

  return (
    <main className="rl-shell" data-testid="home-root">
      <header className="rl-header rl-hero">
        <div className="rl-hero__glow" aria-hidden="true" />
        <div className="rl-hero__copy">
          <span className="rl-eyebrow"><span className="rl-eyebrow__dot" />Jira change control</span>
          <h1>Redline</h1>
          <p>Review AI edits with confidence before they touch Jira.</p>
          <div className="rl-hero__proof" aria-label="Redline safeguards">
            <span>Preview first</span>
            <span>Conflict-aware</span>
            <span>Undoable</span>
          </div>
        </div>
        <div className="rl-hero__aside">
          <div className="rl-hero__orb" aria-hidden="true"><span>RL</span></div>
          <LimitsLink />
        </div>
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

          <section className="rl-kpi-grid" data-testid="home-kpis" aria-label="Workspace overview metrics">
            <div className="rl-kpi-card">
              <span className="rl-kpi-label">Waiting for review</span>
              <span className="rl-kpi-value" data-testid="kpi-open">{kpi.open}</span>
            </div>
            <div className="rl-kpi-card">
              <span className="rl-kpi-label">Merged (last 100)</span>
              <span className="rl-kpi-value" data-testid="kpi-merged">{kpi.merged}</span>
            </div>
            <div className="rl-kpi-card">
              <span className="rl-kpi-label">Undone / rejected</span>
              <span className="rl-kpi-value" data-testid="kpi-undone">{kpi.undoneOrRejected}</span>
            </div>
            <div className="rl-kpi-card">
              <span className="rl-kpi-label">Protected issues</span>
              <span className="rl-kpi-value" data-testid="kpi-protected">{kpi.protectedCount}</span>
            </div>
          </section>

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
                <div className="rl-row-between">
                  <strong>{sampleBannerTitle}: {createdIssueKey}</strong>
                  <Button
                    variant="secondary"
                    testId="btn-open-created-issue"
                    onClick={() => void openIssueInJira(createdIssueKey)}
                  >
                    Open {createdIssueKey} in Jira
                  </Button>
                </div>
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
                      <div className="rl-row-between">
                        <span>
                          <strong>{s.key}</strong> — {s.summary}
                        </span>
                        <Button
                          variant="link"
                          testId={`btn-open-sample-${s.key}`}
                          onClick={() => void openIssueInJira(s.key)}
                        >
                          Open in Jira
                        </Button>
                      </div>
                      <div className="rl-sample-actions">
                        <Button
                          variant="secondary"
                          testId={`btn-home-sample-basic-${s.key}`}
                          disabled={creating || busySampleKey !== null}
                          onClick={() => void handleRunSampleScenario(s.key, 'basic')}
                        >
                          {busySampleKey === `${s.key}:basic` ? 'Proposing…' : 'Propose again'}
                        </Button>
                        <Button
                          variant="secondary"
                          testId={`btn-home-sample-rebase-${s.key}`}
                          disabled={creating || busySampleKey !== null}
                          onClick={() => void handleRunSampleScenario(s.key, 'rebase')}
                        >
                          {busySampleKey === `${s.key}:rebase` ? 'Simulating…' : 'Simulate edit: no overlap'}
                        </Button>
                        <Button
                          variant="secondary"
                          testId={`btn-home-sample-conflict-${s.key}`}
                          disabled={creating || busySampleKey !== null}
                          onClick={() => void handleRunSampleScenario(s.key, 'conflict')}
                        >
                          {busySampleKey === `${s.key}:conflict` ? 'Simulating…' : 'Simulate edit: overlap'}
                        </Button>
                      </div>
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
                    <div className="rl-row-between">
                      <div className="rl-card__meta">
                        <strong>{item.issueKey}</strong>
                        <Lozenge appearance={STATUS_APPEARANCE[item.status]}>
                          {STATUS_LABELS[item.status]}
                        </Lozenge>
                        <RiskLozenge tier={item.riskTier} />
                      </div>
                      <Button
                        variant="link"
                        testId={`btn-open-queue-${item.issueKey}`}
                        onClick={() => void openIssueInJira(item.issueKey)}
                      >
                        Open in Jira
                      </Button>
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

          {(home.recent ?? []).length > 0 && (
            <section className="rl-card" data-testid="home-activity" aria-label="Proposal activity feed">
              <div className="rl-row-between">
                <h2>Recent activity ({filteredActivity.length})</h2>
                <div className="rl-filter-row">
                  <div className="rl-filter-group">
                    <label className="rl-composer__label" htmlFor="rl-filter-status">
                      Status
                    </label>
                    <select
                      id="rl-filter-status"
                      className="rl-select"
                      data-testid="filter-status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                    >
                      <option value="all">All statuses</option>
                      <option value="proposed">Waiting for review</option>
                      <option value="merged">Merged</option>
                      <option value="reverted">Undone</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>
                  <div className="rl-filter-group">
                    <label className="rl-composer__label" htmlFor="rl-filter-agent">
                      Agent
                    </label>
                    <select
                      id="rl-filter-agent"
                      className="rl-select"
                      data-testid="filter-agent"
                      value={agentFilter}
                      onChange={(e) => setAgentFilter(e.target.value)}
                    >
                      <option value="all">All agents</option>
                      {activityAgents.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              {filteredActivity.length === 0 ? (
                <p>No proposals match the selected filters.</p>
              ) : (
                <ul className="rl-list">
                  {filteredActivity.slice(0, 15).map((item) => (
                    <li key={item.id} className="rl-card" data-testid="activity-row">
                      <div className="rl-row-between">
                        <div className="rl-card__meta">
                          <strong>{item.issueKey}</strong>
                          <Lozenge appearance={STATUS_APPEARANCE[item.status]}>
                            {STATUS_LABELS[item.status]}
                          </Lozenge>
                          <RiskLozenge tier={item.riskTier} />
                          <span>{item.agentName?.trim() || 'someone'}</span>
                        </div>
                        <Button
                          variant="link"
                          onClick={() => void openIssueInJira(item.issueKey)}
                        >
                          Open in Jira
                        </Button>
                      </div>
                      <div>{item.rationale}</div>
                      <div className="rl-field-help">{item.summaryLine}</div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="rl-card" data-testid="home-connect" aria-label="Connect an agent">
            <div className="rl-row-between">
              <h2>Connect an agent</h2>
              <span className="rl-badge-safe" data-testid="agent-safety-badge">
                Read &amp; Propose only · 0 merge tools exposed
              </span>
            </div>
            <div className="rl-tool-chips" data-testid="agent-tool-chips" aria-label="Exposed MCP and Rovo tools">
              {['read_issue_for_edit', 'propose_changes', 'get_changeset', 'list_changesets', 'withdraw_changeset'].map((tool) => (
                <code key={tool} className="rl-tool-chip">{tool}</code>
              ))}
            </div>
            <ul>
              <li>
                <strong>Rovo:</strong> Ask <strong>Redline Assistant</strong> directly inside Jira.
                {' '}
                <Button
                  variant="link"
                  testId="btn-copy-rovo"
                  onClick={() => {
                    const issueTarget = home.open[0]?.issueKey ?? home.sampleIssues[0]?.key ?? 'KAN-1';
                    const prompt = `Ask Redline Assistant to read ${issueTarget} and propose fixing any formatting or wording typos without altering tables, mentions, or images.`;
                    try {
                      void navigator.clipboard?.writeText(prompt)?.catch(() => undefined);
                    } catch {
                      // Clipboard may be unavailable in restricted contexts
                    }
                    setRovoCopied(true);
                  }}
                >
                  {rovoCopied ? 'Copied Rovo prompt' : 'Copy Rovo prompt'}
                </Button>
              </li>
              <li>
                <strong>MCP endpoint:</strong>{' '}
                <code data-testid="mcp-endpoint-url">https://mcp.atlassian.com/forge/{FORGE_APP_ID}</code>{' '}
                <span className="rl-field-help">
                  (gateway: <code>/gateway/api/forge/mcp/{FORGE_APP_ID}</code>)
                </span>
                <div className="rl-actions">
                  <Button
                    variant="secondary"
                    testId="btn-copy-mcp"
                    onClick={() => {
                      const cmd = `claude mcp add --transport http redline https://mcp.atlassian.com/forge/${FORGE_APP_ID}`;
                      try {
                        void navigator.clipboard?.writeText(cmd)?.catch(() => undefined);
                      } catch {
                        // Clipboard may be unavailable in restricted contexts
                      }
                      setMcpCopied(true);
                    }}
                  >
                    {mcpCopied ? 'Copied CLI command' : 'Copy MCP command'}
                  </Button>
                  <Button
                    variant="secondary"
                    testId="btn-copy-mcp-json"
                    onClick={() => {
                      const snippet = JSON.stringify(
                        {
                          mcpServers: {
                            redline: {
                              type: 'http',
                              url: `https://mcp.atlassian.com/forge/${FORGE_APP_ID}`,
                            },
                          },
                        },
                        null,
                        2
                      );
                      try {
                        void navigator.clipboard?.writeText(snippet)?.catch(() => undefined);
                      } catch {
                        // Clipboard may be unavailable in restricted contexts
                      }
                      setMcpJsonCopied(true);
                    }}
                  >
                    {mcpJsonCopied ? 'Copied MCP JSON' : 'Copy MCP JSON'}
                  </Button>
                </div>
              </li>
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
