import { EMPTY_STATES } from '../strings';
import { Button, Spinner } from './ui';

export function EmptyState({
  isSample,
  tab,
  onTrySample,
  onSimulateRebase,
  onSimulateConflict,
  busy,
}: {
  isSample: boolean;
  tab: 'proposals' | 'history';
  onTrySample?: () => void;
  onSimulateRebase?: () => void;
  onSimulateConflict?: () => void;
  busy?: boolean;
}) {
  if (tab === 'history') {
    return (
      <section className="rl-card" data-testid="panel-empty">
        <strong>{EMPTY_STATES.noHistoryHeading}</strong>
        <p>{EMPTY_STATES.noHistoryBody}</p>
      </section>
    );
  }

  if (isSample) {
    return (
      <section className="rl-card" data-testid="panel-empty">
        <strong>{EMPTY_STATES.sampleIssueHeading}</strong>
        <p>{EMPTY_STATES.sampleIssueBody}</p>
        <div className="rl-actions">
          {onTrySample && (
            <Button
              variant="primary"
              testId="btn-scenario-basic"
              disabled={busy}
              onClick={onTrySample}
            >
              Try a sample proposal
            </Button>
          )}
          {onSimulateRebase && (
            <Button
              variant="secondary"
              testId="btn-scenario-rebase"
              disabled={busy}
              onClick={onSimulateRebase}
            >
              Simulate colleague edit
            </Button>
          )}
          {onSimulateConflict && (
            <Button
              variant="secondary"
              testId="btn-scenario-conflict"
              disabled={busy}
              onClick={onSimulateConflict}
            >
              Simulate conflict
            </Button>
          )}
        </div>
        {busy && <Spinner label="Creating scenario…" />}
      </section>
    );
  }

  return (
    <section className="rl-card" data-testid="panel-empty">
      <strong>{EMPTY_STATES.noProposalsHeading}</strong>
      <p>{EMPTY_STATES.noProposalsBody}</p>
    </section>
  );
}
