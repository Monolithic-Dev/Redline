import type { Counts, PreserveReport } from '../../../../src/core/types';
import { Lozenge } from './ui';

const COUNT_LABELS: Array<[keyof Counts, string]> = [
  ['media', 'media'],
  ['mentions', 'mentions'],
  ['links', 'links'],
  ['tables', 'tables'],
  ['unknown', 'other items'],
];

export function PreservePill({ preserve }: { preserve: PreserveReport }) {
  const lostEntries = COUNT_LABELS.filter(([key]) => (preserve.lost[key] ?? 0) > 0).map(
    ([key, label]) => `${preserve.lost[key]} ${label}`
  );

  if (lostEntries.length > 0) {
    return (
      <div className="rl-actions" data-testid="detail-preserve">
        <Lozenge appearance="removed">Removed: {lostEntries.join(', ')}</Lozenge>
        {preserve.removedPct > 0 && (
          <span>{preserve.removedPct}% of text removed</span>
        )}
      </div>
    );
  }

  const preservedParts = COUNT_LABELS.filter(([key]) => preserve.after[key] > 0).map(
    ([key, label]) => `${label} (${preserve.after[key]})`
  );

  return (
    <div className="rl-actions" data-testid="detail-preserve">
      <Lozenge appearance="success">
        {preservedParts.length > 0
          ? `Preserved: ${preservedParts.join(', ')}`
          : 'All existing structure preserved'}
      </Lozenge>
      {preserve.removedPct > 0 && (
        <span>{preserve.removedPct}% text removed</span>
      )}
    </div>
  );
}
