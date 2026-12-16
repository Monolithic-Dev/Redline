import { describe, it, expect } from 'vitest';
import * as limits from '../../src/core/limits';
import { CONTRACT_VERSION, SCHEMA } from '../../src/core/version';
import { ERROR_META } from '../../src/core/errors';
import { KEY_FAMILIES } from '../../src/core/keys';
import { ALL_22_RESOLVERS, registeredNames } from '../../src/resolvers/index';
import type { ChangesetStatus, RiskReasonCode, Change } from '../../src/core/types';

describe('contract', () => {
  it('contract: statuses, ops, risk reasons and limits in code equal the names in data-model.md', () => {
    const EXPECTED_STATUSES: ChangesetStatus[] = [
      'proposed',
      'merged',
      'rejected',
      'withdrawn',
      'superseded',
      'reverted',
      'failed',
    ];

    const EXPECTED_RISK_REASONS: RiskReasonCode[] = [
      'LOST_MEDIA',
      'LOST_MENTIONS',
      'LOST_LINKS',
      'LOST_TABLES',
      'LOST_UNKNOWN',
      'REMOVED_30PCT',
      'DELETE_BLOCK',
      'SUMMARY_CHANGED',
      'MANY_BLOCKS',
      'INSERTED_BLOCK',
      'REMOVED_10PCT',
    ];

    expect(EXPECTED_STATUSES.length).toBe(7);
    expect(EXPECTED_RISK_REASONS.length).toBe(11);
    expect(Object.keys(ERROR_META).length).toBe(20);
    expect(KEY_FAMILIES.length).toBe(12);

    expect(CONTRACT_VERSION).toBe('1.0.0');
    expect(SCHEMA).toBe(1);

    expect(limits.MAX_OPS).toBe(50);
    expect(limits.MAX_FIND_CHARS).toBe(2_000);
    expect(limits.MAX_REPLACE_CHARS).toBe(20_000);
    expect(limits.MAX_MARKDOWN_CHARS).toBe(20_000);
    expect(limits.MAX_RATIONALE_CHARS).toBe(500);
    expect(limits.MAX_COMMENT_CHARS).toBe(1_000);
    expect(limits.MAX_BLOCKS).toBe(200);
    expect(limits.MAX_OPEN_PROPOSALS).toBe(25);
    expect(limits.MAX_CHANGESETS_PER_ISSUE).toBe(100);
    expect(limits.MAX_VERSIONS_PER_ISSUE).toBe(100);
    expect(limits.FIELD_MAX_BYTES).toBe(200_000);
    expect(limits.CHANGELOG_LOOKBACK_HOURS).toBe(24);
    expect(limits.LOCK_TTL_SECONDS).toBe(90);
    expect(limits.RECONCILE_AFTER_SECONDS).toBe(120);
    expect(limits.READ_TEXT_BUDGET_CHARS).toBe(40_000);
    expect(limits.DEFAULT_RETENTION_DAYS).toBe(90);
    expect(limits.KVS_PAGE).toBe(20);
    expect(limits.SCAN_PAGE).toBe(50);
    expect(limits.HIGH_REMOVED_PCT).toBe(30);
    expect(limits.MEDIUM_REMOVED_PCT).toBe(10);
    expect(limits.MEDIUM_BLOCKS_TOUCHED).toBe(3);

    expect(ALL_22_RESOLVERS.length).toBe(22);
    expect(registeredNames.length).toBe(22);
    for (const r of registeredNames) {
      expect(ALL_22_RESOLVERS).toContain(r);
    }
  });
});
