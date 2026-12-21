import type { ChangesetSummary } from '../../../../src/core/api';
import { formatRelativeTime } from '../a11y';
import { STATUS_APPEARANCE, STATUS_LABELS, VIA_LABELS } from '../strings';
import { RiskLozenge } from './RiskLozenge';
import { Button, Lozenge } from './ui';

export function ProposalCard({
  item,
  onOpen,
}: {
  item: ChangesetSummary;
  onOpen: (id: string) => void;
}) {
  const actorLabel = item.agentName ?? VIA_LABELS[item.via] ?? item.via;
  const channelLabel = VIA_LABELS[item.via] ?? item.via;
  const showChannel = actorLabel !== channelLabel;

  return (
    <article
      className="rl-card"
      data-testid="proposal-card"
      data-status={item.status}
      data-risk={item.riskTier}
    >
      <div className="rl-card__meta">
        <Lozenge appearance={STATUS_APPEARANCE[item.status]}>
          {STATUS_LABELS[item.status]}
        </Lozenge>
        <RiskLozenge tier={item.riskTier} />
        {showChannel && (
          <Lozenge appearance="default">{channelLabel}</Lozenge>
        )}
        <span>{actorLabel}</span>
        <time dateTime={item.createdAt} title={item.createdAt}>
          {formatRelativeTime(item.createdAt)}
        </time>
      </div>
      <div>
        <strong>{item.rationale}</strong>
      </div>
      <div>{item.summaryLine}</div>
      <div className="rl-actions">
        <Button
          variant="primary"
          testId="proposal-open"
          onClick={() => onOpen(item.id)}
        >
          Open
        </Button>
      </div>
    </article>
  );
}
