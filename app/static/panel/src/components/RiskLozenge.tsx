import type { RiskReasonCode, RiskTier } from '../../../../src/core/types';
import { RISK_APPEARANCE, RISK_LABELS, RISK_REASONS } from '../strings';
import { Lozenge } from './ui';

export function RiskLozenge({
  tier,
  testId,
}: {
  tier: RiskTier;
  testId?: string;
}) {
  return (
    <Lozenge appearance={RISK_APPEARANCE[tier]} testId={testId}>
      {RISK_LABELS[tier]}
    </Lozenge>
  );
}

export function RiskReasonsList({ reasons }: { reasons: RiskReasonCode[] }) {
  if (reasons.length === 0) return null;
  return (
    <ul data-testid="detail-reasons">
      {reasons.map((reason) => (
        <li key={reason}>{RISK_REASONS[reason] ?? reason}</li>
      ))}
    </ul>
  );
}
