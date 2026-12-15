import type { DamageFlag } from '../../../../src/core/types';
import { formatRelativeTime } from '../a11y';
import { formatLostSummary } from '../strings';
import { Button } from './ui';

export function DamageBanner({
  damage,
  busy,
  onCompareAndRestore,
  onDismiss,
}: {
  damage: DamageFlag;
  busy?: boolean;
  onCompareAndRestore: (versionId: string) => void;
  onDismiss: () => void;
}) {
  const actorName = damage.actor?.displayName || 'Someone';
  const timeText = formatRelativeTime(damage.createdAt);
  const lostSummary = formatLostSummary(damage.lost, damage.removedPct);
  const restoreTargetVersionId = damage.previousVersionId || damage.versionId;

  return (
    <section
      className="rl-banner rl-banner--warning"
      role="status"
      aria-live="polite"
      data-testid="damage-banner"
    >
      <strong>Content may have been lost.</strong>
      <div>
        {actorName} edited the description <time dateTime={damage.createdAt} title={damage.createdAt}>{timeText}</time> and removed {lostSummary}.
      </div>
      <div className="rl-actions">
        <Button
          variant="primary"
          testId="btn-damage-compare"
          disabled={busy}
          onClick={() => onCompareAndRestore(restoreTargetVersionId)}
        >
          Compare and restore
        </Button>
        <Button
          variant="secondary"
          testId="btn-damage-dismiss"
          disabled={busy}
          onClick={onDismiss}
        >
          Dismiss
        </Button>
      </div>
    </section>
  );
}
