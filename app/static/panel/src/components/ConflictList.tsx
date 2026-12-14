import type { OpState } from '../../../../src/core/types';
import { Lozenge } from './ui';

export function ConflictList({
  opStates,
  opLabels,
}: {
  opStates: OpState[];
  opLabels: string[];
}) {
  const interesting = opStates.filter((s) => s.state !== 'ready');
  if (interesting.length === 0) return null;

  return (
    <div className="rl-list" data-testid="conflict-list">
      {opStates.map((st) => {
        const label = opLabels[st.index] ?? `Change ${st.index + 1}`;
        const appearance =
          st.state === 'conflict' ? 'removed' : st.state === 'already-applied' ? 'default' : 'success';
        const stateText =
          st.state === 'conflict'
            ? 'Conflict'
            : st.state === 'already-applied'
              ? 'Already applied'
              : 'Will merge';

        return (
          <div key={st.index} className="rl-conflict-item">
            <div className="rl-actions">
              <Lozenge appearance={appearance}>{stateText}</Lozenge>
              <strong>{label}</strong>
            </div>
            {st.detail && <div>{st.detail}</div>}
          </div>
        );
      })}
    </div>
  );
}
