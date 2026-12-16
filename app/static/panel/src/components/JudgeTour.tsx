import { useState } from 'react';
import type { HomeState } from '../../../../src/core/api';
import { Button } from './ui';

const TOUR_STORAGE_KEY = 'redline:tour:dismissed';

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed(): void {
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
  } catch {
    // Ignore blocked storage in sandboxed iframes
  }
}

export interface TourStep {
  step: number;
  label: string;
  done: boolean;
}

export function deriveTourSteps(home: HomeState): TourStep[] {
  const records = home.recent ?? home.open;
  const hasSample = home.sampleIssues.length > 0;
  const hasMerge = records.some((r) => r.status === 'merged' || r.status === 'reverted');
  const hasOverlapOrConflict = records.some(
    (r) => Boolean(r.partial) || /conflict|overlap|rebase/i.test(r.rationale)
  );
  const hasReverted = records.some((r) => r.status === 'reverted');
  const hasProtected = (home.protectedCount ?? 0) > 0;

  const steps: TourStep[] = [
    { step: 1, label: 'Create sample issue and proposal', done: hasSample },
    { step: 2, label: 'Merge', done: hasMerge },
    { step: 3, label: 'Simulate edit: overlap', done: hasOverlapOrConflict },
    { step: 4, label: 'Undo this merge', done: hasReverted },
  ];
  if (home.features.safetyNet) {
    steps.push({ step: 5, label: 'Protect this issue', done: hasProtected });
  }
  return steps;
}

export function JudgeTour({ home }: { home: HomeState }) {
  const [dismissed, setDismissed] = useState<boolean>(() => readDismissed());

  if (dismissed) {
    return null;
  }

  const steps = deriveTourSteps(home);

  return (
    <section className="rl-card" data-testid="judge-tour" aria-label="Guided tour">
      <div className="rl-header">
        <h2>Guided walkthrough</h2>
        <Button
          variant="link"
          testId="tour-dismiss"
          onClick={() => {
            writeDismissed();
            setDismissed(true);
          }}
        >
          Dismiss
        </Button>
      </div>
      <ol className="rl-tour-list">
        {steps.map((s) => (
          <li
            key={s.step}
            className={`rl-tour-step${s.done ? ' rl-tour-step--done' : ''}`}
            data-testid={`tour-step-${s.step}`}
            data-done={s.done ? 'true' : 'false'}
          >
            <span aria-hidden="true">{s.done ? '✓' : `${s.step}.`}</span>{' '}
            <span>{s.label}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
