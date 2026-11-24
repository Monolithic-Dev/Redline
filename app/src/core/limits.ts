/**
 * Limits and Constants
 * Exact values frozen by docs/data-model.md section 1.7
 */

export const MAX_OPS = 50;
export const MAX_FIND_CHARS = 2_000;
export const MAX_REPLACE_CHARS = 20_000;
export const MAX_MARKDOWN_CHARS = 20_000;
export const MAX_RATIONALE_CHARS = 500;
export const MAX_COMMENT_CHARS = 1_000;
export const MAX_BLOCKS = 200;
export const MAX_OPEN_PROPOSALS = 25;
export const MAX_CHANGESETS_PER_ISSUE = 100;
export const MAX_VERSIONS_PER_ISSUE = 100;
export const FIELD_MAX_BYTES = 200_000;
export const CHANGELOG_LOOKBACK_HOURS = 24;
export const LOCK_TTL_SECONDS = 90;
export const RECONCILE_AFTER_SECONDS = 120;
export const READ_TEXT_BUDGET_CHARS = 40_000;
export const DEFAULT_RETENTION_DAYS = 90;
export const KVS_PAGE = 20;
export const SCAN_PAGE = 50;
export const HIGH_REMOVED_PCT = 30;
export const MEDIUM_REMOVED_PCT = 10;
export const MEDIUM_BLOCKS_TOUCHED = 3;
export const DAMAGE_REMOVED_PCT_DEFAULT = 30;
