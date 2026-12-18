import type { ChangesetSummary } from '../../../../src/core/api';

export interface AgentScoreRow {
  agent: string;
  proposals: number;
  merged: number;
  rejected: number;
  reverted: number;
  failed: number;
  mergeRatePct: number;
  topRejectWords: string;
  earnedTrust: boolean;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'please',
  'need',
  'should',
  'not',
  'are',
  'was',
  'were',
]);

function extractTopWords(comments: string[]): string {
  if (comments.length === 0) return '—';
  const freq = new Map<string, number>();
  for (const comment of comments) {
    const words = comment
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
    for (const w of words) {
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }
  const top = Array.from(freq.entries())
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .slice(0, 3)
    .map(([word]) => word);
  return top.length > 0 ? top.join(', ') : '—';
}

export function computeAgentScorecard(records: ChangesetSummary[]): AgentScoreRow[] {
  const capped = records.slice(0, 100);
  const map = new Map<
    string,
    {
      proposals: number;
      merged: number;
      rejected: number;
      reverted: number;
      failed: number;
      rejectComments: string[];
    }
  >();

  for (const r of capped) {
    const rawName = r.agentName?.trim() || r.proposedBy.displayName?.trim() || '';
    const agent = rawName || 'someone';
    let bucket = map.get(agent);
    if (!bucket) {
      bucket = { proposals: 0, merged: 0, rejected: 0, reverted: 0, failed: 0, rejectComments: [] };
      map.set(agent, bucket);
    }
    bucket.proposals++;
    if (r.status === 'merged') bucket.merged++;
    else if (r.status === 'rejected') {
      bucket.rejected++;
      if (r.rejectComment) bucket.rejectComments.push(r.rejectComment);
    } else if (r.status === 'reverted') bucket.reverted++;
    else if (r.status === 'failed') bucket.failed++;
  }

  return Array.from(map.entries())
    .map(([agent, b]) => ({
      agent,
      proposals: b.proposals,
      merged: b.merged,
      rejected: b.rejected,
      reverted: b.reverted,
      failed: b.failed,
      mergeRatePct: b.proposals > 0 ? Math.round((b.merged / b.proposals) * 100) : 0,
      topRejectWords: extractTopWords(b.rejectComments),
      earnedTrust: b.merged >= 10 && b.reverted === 0 && b.failed === 0,
    }))
    .sort((a, b) => {
      if (b.merged !== a.merged) return b.merged - a.merged;
      if (b.proposals !== a.proposals) return b.proposals - a.proposals;
      return a.agent.localeCompare(b.agent);
    });
}

export function AgentScorecard({ records }: { records: ChangesetSummary[] }) {
  const rows = computeAgentScorecard(records);
  const trusted = rows.filter((r) => r.earnedTrust);
  const totalMerged = rows.reduce((sum, r) => sum + r.merged, 0);
  const totalReverted = rows.reduce((sum, r) => sum + r.reverted, 0);

  if (rows.length === 0) {
    return null;
  }

  return (
    <section className="rl-card" data-testid="agent-scorecard" aria-label="Agent scorecard">
      <div className="rl-header">
        <h2>Agent scorecard</h2>
        <span className="rl-field-help">Based on last {Math.min(100, records.length)} of 100 max proposals</span>
      </div>
      <p className="rl-field-help" data-testid="scorecard-confidence">
        {totalMerged} reviewed {totalMerged === 1 ? 'merge' : 'merges'} across {rows.length}{' '}
        {rows.length === 1 ? 'agent' : 'agents'} ({totalReverted} undone) — every merge runs as the reviewing user
        after lock and base-token verification.
      </p>

      <table className="rl-table">
        <thead>
          <tr>
            <th>Agent</th>
            <th>Proposals</th>
            <th>Merged</th>
            <th>Rejected</th>
            <th>Undone</th>
            <th>Merge rate</th>
            <th>Common reject reasons</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.agent} data-testid="scorecard-row">
              <td>{r.agent}</td>
              <td>{r.proposals}</td>
              <td>{r.merged}</td>
              <td>{r.rejected}</td>
              <td>{r.reverted}</td>
              <td>{r.mergeRatePct}%</td>
              <td>{r.topRejectWords}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {trusted.map((t) => (
        <div
          key={`trust-${t.agent}`}
          className="rl-banner rl-banner--success"
          data-testid="scorecard-suggestion"
        >
          <strong>{t.agent}:</strong> {t.merged} merged, 0 reverted. You can let Low-risk changes
          merge automatically in Settings.
        </div>
      ))}
    </section>
  );
}
