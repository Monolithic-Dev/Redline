import type { ApiError } from '../../../src/core/api';
import type {
  ChangesetEvent,
  ChangesetStatus,
  Counts,
  ErrorCode,
  RiskReasonCode,
  RiskTier,
  VersionRecord,
  Via,
} from '../../../src/core/types';

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  ANCHOR_NOT_FOUND: 'This text is no longer in the issue.',
  ANCHOR_AMBIGUOUS:
    'This text now appears more than once, so Redline cannot tell where to edit.',
  SPANS_INLINE_NODE:
    'This change would cut across a mention, link, status or other inline item.',
  UNSUPPORTED_MARKDOWN:
    'The new text uses formatting Redline cannot add ({construct}). Use headings, lists, quotes, code, bold, italic or links.',
  UNSUPPORTED_FIELD: 'Redline cannot change that field.',
  FIELD_TOO_LARGE:
    'This is too large for Redline to handle safely. Split the change into smaller proposals.',
  BLOCK_CHANGED: 'The block this change points to has changed since it was proposed.',
  STALE_VIEW:
    'The issue changed while you were reviewing. Nothing was written. The diff has been updated.',
  CONFLICT: 'Some changes no longer fit the current text.',
  PRESERVE_VIOLATION:
    'Redline stopped because the result would have changed content it should not touch. Nothing was written. This is a bug.',
  NOT_PROPOSED: 'This proposal is no longer waiting for review (it is {status}).',
  PERMISSION_DENIED: 'You do not have permission to do this.',
  ISSUE_NOT_FOUND: 'This issue does not exist, or you cannot see it.',
  REQUEST_ID_REUSED: 'This request was already used with different content.',
  INVALID_INPUT: 'Something in the request is not valid: {issues}.',
  JIRA_WRITE_FAILED: 'Jira refused the change ({status}): {messages}. Nothing was lost.',
  INTERLEAVED: 'The issue changed while Redline was preparing to write. Nothing was written.',
  ALREADY_APPLIED: 'Everything in this proposal is already in the issue. There is nothing to merge.',
  SELF_MERGE_BLOCKED:
    'This project does not allow merging your own proposal. Ask a colleague to review it.',
  RATE_LIMITED:
    'Redline is busy with another change on this issue. Try again in {retryAfterSec} seconds.',
};

export const GENERIC_INVOKE_ERROR =
  'Something went wrong. Nothing was changed. Try again, and if it keeps happening open Diagnostics in the project settings.';

export const CONSENT_REQUIRED_ERROR =
  'Redline needs your approval to act as you. Approve access, then try again.';

export const RISK_REASONS: Record<RiskReasonCode, string> = {
  LOST_MEDIA: 'Removes an image or file from the description.',
  LOST_MENTIONS: 'Removes a mention of a person.',
  LOST_LINKS: 'Removes a link.',
  LOST_TABLES: 'Removes a table.',
  LOST_UNKNOWN: 'Removes content Redline does not recognise, such as a macro.',
  REMOVED_30PCT: "Removes 30% or more of the description's text.",
  DELETE_BLOCK: 'Deletes a whole block.',
  SUMMARY_CHANGED: 'Changes the issue title.',
  MANY_BLOCKS: 'Changes three or more blocks.',
  INSERTED_BLOCK: 'Adds new blocks.',
  REMOVED_10PCT: "Removes 10% or more of the description's text.",
};

export const STATUS_LABELS: Record<ChangesetStatus, string> = {
  proposed: 'Waiting for review',
  merged: 'Merged',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  superseded: 'Replaced',
  reverted: 'Undone',
  failed: 'Merge failed',
};

export type LozengeAppearance = 'default' | 'inprogress' | 'moved' | 'new' | 'removed' | 'success';

export const STATUS_APPEARANCE: Record<ChangesetStatus, LozengeAppearance> = {
  proposed: 'inprogress',
  merged: 'success',
  rejected: 'removed',
  withdrawn: 'default',
  superseded: 'default',
  reverted: 'moved',
  failed: 'removed',
};

export const RISK_LABELS: Record<RiskTier, string> = {
  low: 'Low risk',
  medium: 'Medium risk',
  high: 'High risk',
};

export const RISK_APPEARANCE: Record<RiskTier, LozengeAppearance> = {
  low: 'success',
  medium: 'moved',
  high: 'removed',
};

export const VIA_LABELS: Record<Via, string> = {
  panel: 'Redline panel',
  rovo: 'Rovo',
  mcp: 'MCP client',
  'safety-net': 'Safety net',
};

export const EMPTY_STATES = {
  noProposalsHeading: 'No proposals yet.',
  noProposalsBody:
    'Ask Redline Assistant in Rovo to improve this issue, or connect an agent. Proposals appear here for you to review. Nothing changes in Jira until you merge.',
  sampleIssueHeading: 'This is a sample issue.',
  sampleIssueBody: 'Use the buttons to propose a change, or simulate a colleague\'s edit.',
  noHistoryHeading: 'No history yet.',
  noHistoryBody: 'Protect this issue to start recording versions.',
  noSamplesBody: 'No sample issues yet. Create one above.',
} as const;

export const SUBMISSION_LIMITS_TEXT =
  "Redline reviews changes that come through it. It cannot block edits made in Jira's editor, by automation, by other apps or by Atlassian's own tools; for protected issues it flags large losses afterwards.";

export const LIMITS_BULLETS = [
  'Redline reviews changes that come through it: from the Redline panel, Redline Assistant or an MCP client.',
  "It cannot block edits made elsewhere: Jira's editor, automation, other apps or Atlassian's own tools. For issues you protect, it records versions and flags large losses after the fact, and you can restore.",
  "It reads and writes only an issue's description, title, labels and priority. Attachments, comments, links and other fields are never touched.",
  "A merge is written to Jira as you, and Jira's history shows you.",
  "Redline stores proposals, and versions of protected issues, in Atlassian's Forge storage on your site. Nothing leaves Atlassian.",
  'If Jira\'s events are delayed, the safety net can lag. Check now reads the issue immediately.',
] as const;

export function formatErrorMessage(err: ApiError): string {
  const details = err.details ?? {};
  if (err.code === 'RATE_LIMITED' && details.reason === 'cap') {
    return 'This issue has too many open proposals. Review or withdraw some first.';
  }
  if (err.code === 'PERMISSION_DENIED' && details.status === 401) {
    return CONSENT_REQUIRED_ERROR;
  }

  let msg = ERROR_MESSAGES[err.code] ?? GENERIC_INVOKE_ERROR;
  const issuesList = Array.isArray(details.issues)
    ? (details.issues as { path?: string; message?: string }[])
        .map((i) => i.message ?? i.path ?? '')
        .filter(Boolean)
        .join(', ')
    : '';
  const messagesList = Array.isArray(details.messages)
    ? (details.messages as unknown[]).map((m) => String(m)).join(', ')
    : '';

  const replacements: Record<string, string> = {
    construct: String(details.construct ?? 'unsupported'),
    status: String(details.status ?? ''),
    issues: issuesList || err.message,
    messages: messagesList || err.message,
    retryAfterSec: String(details.retryAfterSec ?? 5),
  };

  for (const [k, v] of Object.entries(replacements)) {
    msg = msg.replace(`{${k}}`, v);
  }
  return msg;
}

export function formatTimelineLine(event: ChangesetEvent, via?: Via, agentName?: string | null): string {
  const name = event.by?.displayName || 'a colleague';
  switch (event.type) {
    case 'proposed': {
      const viaText = via ? VIA_LABELS[via] : 'Redline';
      const agentSuffix = agentName ? ` (${agentName})` : '';
      return `Proposed by ${name} via ${viaText}${agentSuffix}`;
    }
    case 'rebased':
      return 'Updated to match the current text (rebased)';
    case 'merged':
      return `Merged by ${name}`;
    case 'rejected':
      return event.note ? `Rejected by ${name}: "${event.note}"` : `Rejected by ${name}`;
    case 'withdrawn':
      return `Withdrawn by ${name}`;
    case 'superseded':
      return 'Replaced by a newer proposal';
    case 'reverted':
      return `Undone by ${name}`;
    case 'failed':
      return event.note ? `Merge failed: ${event.note}` : 'Merge failed';
    case 'flagged':
      return 'Flagged: another edit landed while this was merging';
    case 'recovered':
      return 'Confirmed after an interruption';
  }
}

export const VERSION_SOURCE_LABELS: Record<VersionRecord['source'], string> = {
  baseline: 'Protection started',
  event: 'Edited in Jira',
  scan: 'Found by a check',
  'redline-merge': 'Redline merge',
  'redline-revert': 'Redline undo',
  restore: 'Restore',
};

function plural(n: number, singular: string, pluralWord: string): string {
  return `${n} ${n === 1 ? singular : pluralWord}`;
}

export function formatLostSummary(lost: Partial<Counts>, removedPct: number): string {
  const parts: string[] = [];
  if (lost.media) parts.push(plural(lost.media, 'image', 'images'));
  if (lost.mentions) parts.push(plural(lost.mentions, 'mention', 'mentions'));
  if (lost.links) parts.push(plural(lost.links, 'link', 'links'));
  if (lost.tables) parts.push(plural(lost.tables, 'table', 'tables'));
  if (lost.unknown) parts.push(plural(lost.unknown, 'special block', 'special blocks'));
  if (removedPct > 0) parts.push(`${removedPct}% of the text`);
  if (parts.length === 0) return 'content';
  if (parts.length === 1) return parts[0]!;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
