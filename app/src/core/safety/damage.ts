import { preserveReport } from '../adf/preserve.js';
import type { AdfDoc, Counts, FieldName } from '../types.js';

export interface DamageResult {
  fields: FieldName[];
  lost: Partial<Counts>;
  removedPct: number;
}

export interface DetectDamageOpts {
  thresholdPct: number;
  attachments?: number;
}

export function detectDamage(
  before: AdfDoc | null,
  after: AdfDoc,
  opts: DetectDamageOpts
): DamageResult | null {
  if (
    !Number.isFinite(opts.thresholdPct) ||
    opts.thresholdPct < 5 ||
    opts.thresholdPct > 100
  ) {
    throw new RangeError(`Invalid damage thresholdPct: ${opts.thresholdPct} (expected 5..100)`);
  }

  if (!before) {
    return null;
  }

  const report = preserveReport(before, after, opts.attachments);
  const lostCritical =
    (report.lost.media ?? 0) > 0 ||
    (report.lost.mentions ?? 0) > 0 ||
    (report.lost.tables ?? 0) > 0;

  if (!lostCritical && report.removedPct < opts.thresholdPct) {
    return null;
  }

  return {
    fields: ['description'],
    lost: report.lost,
    removedPct: report.removedPct,
  };
}
