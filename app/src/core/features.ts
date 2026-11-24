/**
 * Redline Feature Flags
 * Frozen by docs/architecture.md section 12
 */

export interface Features {
  safetyNet: boolean;
  partialMerge: boolean;
  autoMerge: boolean;
  reviewQueue: boolean;
  versionsUi: boolean;
  settingsPage: boolean;
  exportPurge: boolean;
  sample: boolean;
  homePage: boolean;
  rovoAgent: boolean;
  mcp: boolean;
  panelReview: boolean;
  revert: boolean;
}

export const FEATURES_FULL: Features = {
  safetyNet: true,
  partialMerge: true,
  autoMerge: true,
  reviewQueue: true,
  versionsUi: true,
  settingsPage: true,
  exportPurge: true,
  sample: true,
  homePage: true,
  rovoAgent: true,
  mcp: true,
  panelReview: true,
  revert: true,
};

export const FEATURES_LITE: Features = {
  safetyNet: false,
  partialMerge: false,
  autoMerge: false,
  reviewQueue: false,
  versionsUi: false,
  settingsPage: false,
  exportPurge: false,
  sample: true,
  homePage: true,
  rovoAgent: true,
  mcp: true,
  panelReview: true,
  revert: true,
};

/** Active feature set. Defaults to FEATURES_FULL until capacity decision. */
export const FEATURES: Features = { ...FEATURES_FULL };
