/**
 * Redline Errors
 * Frozen by docs/data-model.md section 1.3
 */

import type { ErrorCode } from './types';
import type { ApiError } from './api';

export interface ErrorMeta {
  retryable: boolean | 'sometimes';
  defaultHint: string;
}

export const ERROR_META: Record<ErrorCode, ErrorMeta> = {
  ANCHOR_NOT_FOUND: {
    retryable: false,
    defaultHint: 'Call read_issue_for_edit again and copy the text exactly. details.nearest lists the closest lines.',
  },
  ANCHOR_AMBIGUOUS: {
    retryable: false,
    defaultHint: 'Lengthen the text until it is unique, or pass blockRef. details.matches lists each match with its blockRef.',
  },
  SPANS_INLINE_NODE: {
    retryable: false,
    defaultHint: 'Edit around the inline node, or use insert_block_after plus delete_block.',
  },
  UNSUPPORTED_MARKDOWN: {
    retryable: false,
    defaultHint: 'The Markdown uses an unsupported construct. details.construct names it.',
  },
  UNSUPPORTED_FIELD: {
    retryable: false,
    defaultHint: 'The field or operation is not supported. Use description, summary, labels, or priority.',
  },
  FIELD_TOO_LARGE: {
    retryable: false,
    defaultHint: 'A field or changeset exceeds 200,000 bytes. Split into smaller changes.',
  },
  BLOCK_CHANGED: {
    retryable: false,
    defaultHint: 'The blockRef no longer matches the block at that index. Re-read and propose again.',
  },
  STALE_VIEW: {
    retryable: true,
    defaultHint: 'The issue or view changed since reviewed. Reload the diff and merge again.',
  },
  CONFLICT: {
    retryable: false,
    defaultHint: 'Conflicting operations detected. details.ops lists them. Merge non-conflicting ops with partial: true or propose again.',
  },
  PRESERVE_VIOLATION: {
    retryable: false,
    defaultHint: 'Invariant guard failed: untargeted content would be modified. Nothing written.',
  },
  NOT_PROPOSED: {
    retryable: false,
    defaultHint: 'The changeset is not in a state that allows this action. details.status has current status.',
  },
  PERMISSION_DENIED: {
    retryable: false,
    defaultHint: 'User lacks required permissions. Redline never escalates privileges.',
  },
  ISSUE_NOT_FOUND: {
    retryable: false,
    defaultHint: 'The issue does not exist or is not visible to this user.',
  },
  REQUEST_ID_REUSED: {
    retryable: false,
    defaultHint: 'The same requestId arrived with a different payload. Use a new requestId.',
  },
  INVALID_INPUT: {
    retryable: false,
    defaultHint: 'Input failed schema validation or limits. details.issues lists problems.',
  },
  JIRA_WRITE_FAILED: {
    retryable: 'sometimes',
    defaultHint: 'Jira refused the write after validation. details.status and details.messages carry Jira response.',
  },
  INTERLEAVED: {
    retryable: true,
    defaultHint: 'The issue changed between read and pre-write check. Nothing written. Reload and retry.',
  },
  ALREADY_APPLIED: {
    retryable: false,
    defaultHint: 'Every operation is already present in the current content. Nothing to write.',
  },
  SELF_MERGE_BLOCKED: {
    retryable: false,
    defaultHint: 'Project policy forbids merging your own proposal. Ask another reviewer or adjust settings.',
  },
  RATE_LIMITED: {
    retryable: true,
    defaultHint: 'A write lock or in-flight request is held, or a cap was reached. details.retryAfterSec says when to retry.',
  },
};

export class RedlineError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;
  readonly retryAfterSec?: number;

  constructor(
    code: ErrorCode,
    messageOrDetails?: string | Record<string, unknown>,
    options?: { details?: Record<string, unknown>; retryAfterSec?: number },
  ) {
    let msg: string | undefined;
    let details: Record<string, unknown> | undefined;
    let retryAfterSec: number | undefined;

    if (typeof messageOrDetails === 'object' && messageOrDetails !== null) {
      details = messageOrDetails;
      msg = typeof messageOrDetails.message === 'string' ? messageOrDetails.message : undefined;
      retryAfterSec = options?.retryAfterSec;
    } else {
      msg = messageOrDetails;
      details = options?.details;
      retryAfterSec = options?.retryAfterSec;
    }

    const meta = ERROR_META[code];
    super(msg || meta?.defaultHint || code);
    this.name = 'RedlineError';
    this.code = code;
    this.details = details;
    this.retryAfterSec = retryAfterSec;
  }
}

/** Converts a RedlineError to an ApiError envelope without stack trace */
export function toApiError(e: RedlineError): ApiError {
  const meta = ERROR_META[e.code];
  return {
    code: e.code,
    message: e.message,
    hint: meta?.defaultHint,
    retryable: meta?.retryable ?? false,
    ...(e.details ? { details: e.details } : {}),
  };
}
