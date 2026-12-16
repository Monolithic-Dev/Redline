import type { NaiveLossReport } from '../../../../src/core/api';
import { SectionMessage } from './ui';

function plural(n: number, singular: string, pluralWord: string): string {
  return `${n} ${n === 1 ? singular : pluralWord}`;
}

export function formatNaiveLossList(loss: NaiveLossReport): string {
  const parts: string[] = [];
  if (loss.tables > 0) parts.push(plural(loss.tables, 'table', 'tables'));
  if (loss.mentions > 0) parts.push(plural(loss.mentions, 'mention', 'mentions'));
  if (loss.media > 0) parts.push(plural(loss.media, 'image', 'images'));
  if (loss.links > 0) parts.push(plural(loss.links, 'link', 'links'));
  if (loss.panels > 0) parts.push(plural(loss.panels, 'panel', 'panels'));
  if (loss.codeBlocks > 0) parts.push(plural(loss.codeBlocks, 'code block', 'code blocks'));
  if (loss.statuses > 0) parts.push(plural(loss.statuses, 'status', 'statuses'));
  if (loss.dates > 0) parts.push(plural(loss.dates, 'date', 'dates'));
  if (loss.emojis > 0) parts.push(plural(loss.emojis, 'emoji', 'emojis'));
  if (loss.unknown > 0) parts.push(plural(loss.unknown, 'special block', 'special blocks'));
  return parts.join(', ');
}

export function NaiveLossCard({ naiveLoss }: { naiveLoss?: NaiveLossReport }) {
  if (!naiveLoss || naiveLoss.totalLost <= 0) {
    return null;
  }

  const droppedSummary = formatNaiveLossList(naiveLoss);
  if (!droppedSummary) {
    return null;
  }

  return (
    <SectionMessage
      appearance="info"
      title="What our own naive text round trip would have lost"
      testId="naive-loss-card"
    >
      <p>
        If this change were applied via our own naive text round trip, it would lose:{' '}
        <strong>{droppedSummary}</strong>. Redline keeps all of them.
      </p>
    </SectionMessage>
  );
}
