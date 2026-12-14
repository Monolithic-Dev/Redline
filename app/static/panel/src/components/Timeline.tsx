import type { ChangesetEvent } from '../../../../src/core/types';
import { formatTimelineLine } from '../strings';

export function Timeline({ events }: { events: ChangesetEvent[] }) {
  if (events.length === 0) return null;
  return (
    <details data-testid="detail-timeline">
      <summary>Activity timeline ({events.length})</summary>
      <ul className="rl-timeline">
        {events.map((ev, idx) => (
          <li key={`${ev.at}-${idx}`}>
            <span>{formatTimelineLine(ev)}</span> —{' '}
            <time dateTime={ev.at}>{ev.at}</time>
          </li>
        ))}
      </ul>
    </details>
  );
}
