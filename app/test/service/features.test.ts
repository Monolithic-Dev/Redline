import { describe, it, expect } from 'vitest';
import { FEATURES_FULL, FEATURES_LITE } from '../../src/core/features';

describe('features', () => {
  it('features: FEATURES_LITE turns off exactly the seven flags in architecture.md section 12', () => {
    const turnedOffInLite = (Object.keys(FEATURES_FULL) as (keyof typeof FEATURES_FULL)[]).filter(
      (k) => FEATURES_FULL[k] && !FEATURES_LITE[k],
    );

    const EXPECTED_7_FLAGS = [
      'safetyNet',
      'partialMerge',
      'autoMerge',
      'reviewQueue',
      'versionsUi',
      'settingsPage',
      'exportPurge',
    ];

    expect(turnedOffInLite.sort()).toEqual(EXPECTED_7_FLAGS.sort());

    // Both Full and Lite keep the remaining features on
    expect(FEATURES_LITE.sample).toBe(true);
    expect(FEATURES_LITE.homePage).toBe(true);
    expect(FEATURES_LITE.rovoAgent).toBe(true);
    expect(FEATURES_LITE.mcp).toBe(true);
    expect(FEATURES_LITE.panelReview).toBe(true);
    expect(FEATURES_LITE.revert).toBe(true);
  });
});
