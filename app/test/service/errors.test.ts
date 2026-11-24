import { describe, it, expect } from 'vitest';
import { ERROR_META, RedlineError, toApiError } from '../../src/core/errors';
import type { ErrorCode } from '../../src/core/types';

describe('errors', () => {
  const EXPECTED_20_CODES: ErrorCode[] = [
    'ANCHOR_NOT_FOUND',
    'ANCHOR_AMBIGUOUS',
    'SPANS_INLINE_NODE',
    'UNSUPPORTED_MARKDOWN',
    'UNSUPPORTED_FIELD',
    'FIELD_TOO_LARGE',
    'BLOCK_CHANGED',
    'STALE_VIEW',
    'CONFLICT',
    'PRESERVE_VIOLATION',
    'NOT_PROPOSED',
    'PERMISSION_DENIED',
    'ISSUE_NOT_FOUND',
    'REQUEST_ID_REUSED',
    'INVALID_INPUT',
    'JIRA_WRITE_FAILED',
    'INTERLEAVED',
    'ALREADY_APPLIED',
    'SELF_MERGE_BLOCKED',
    'RATE_LIMITED',
  ];

  it('errors: ERROR_META has an entry for each of the 20 error codes', () => {
    expect(Object.keys(ERROR_META).length).toBe(20);
    for (const code of EXPECTED_20_CODES) {
      expect(ERROR_META[code]).toBeDefined();
      expect(typeof ERROR_META[code].defaultHint).toBe('string');
      expect(ERROR_META[code].defaultHint.length).toBeGreaterThan(0);
      expect(['boolean', 'string']).toContain(typeof ERROR_META[code].retryable);
    }
  });

  it('errors: no code is missing from or extra in data-model.md section 1.3', () => {
    const metaCodes = Object.keys(ERROR_META).sort();
    const expectedCodes = [...EXPECTED_20_CODES].sort();
    expect(metaCodes).toEqual(expectedCodes);
  });

  it('errors: toApiError keeps the code and details and never includes a stack', () => {
    const err = new RedlineError('ANCHOR_NOT_FOUND', 'Could not locate anchor', {
      details: { nearest: [{ ref: 'b1-abc', line: 'hello world' }] },
      retryAfterSec: 5,
    });

    const apiErr = toApiError(err);
    expect(apiErr.code).toBe('ANCHOR_NOT_FOUND');
    expect(apiErr.message).toBe('Could not locate anchor');
    expect(apiErr.hint).toBe(ERROR_META.ANCHOR_NOT_FOUND.defaultHint);
    expect(apiErr.retryable).toBe(false);
    expect(apiErr.details).toEqual({ nearest: [{ ref: 'b1-abc', line: 'hello world' }] });
    expect((apiErr as unknown as Record<string, unknown>).stack).toBeUndefined();
  });
});
