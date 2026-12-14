import { z } from 'zod';
import { makeDeps } from '../adapters/deps.js';
import { diffFields } from '../core/adf/diff.js';
import { readViewOf } from '../core/adf/readview.js';
import type { ReadIssueOutput } from '../core/api.js';
import { RedlineError, toApiError } from '../core/errors.js';
import { keys } from '../core/keys.js';
import { READ_TEXT_BUDGET_CHARS } from '../core/limits.js';
import type { Deps } from '../core/ports.js';
import {
  needView,
  parseChangesetId,
  readProjectConfig,
  stripControlChars,
} from '../core/service/authorize.js';
import {
  issueToFieldSet,
  listAllByPrefix,
  reconcile,
  tokensForFieldSet,
} from '../core/service/lock.js';
import { merge } from '../core/service/merge.js';
import { planMerge } from '../core/service/plan.js';
import { propose } from '../core/service/propose.js';
import { withdraw } from '../core/service/reject.js';
import { summarize } from '../core/service/summary.js';
import { view, viewList } from '../core/service/view.js';
import type { Actor, Changeset, FieldDiff, Via } from '../core/types.js';
import { SCHEMA } from '../core/version.js';

export interface ToolContext {
  accountId?: string;
  issueKey?: string;
  extension?: { issue?: { key?: string; id?: string } };
  via?: 'rovo' | 'mcp';
  mcp?: unknown;
  clientType?: string;
}

export type ToolDepsFactory = (op: string, context: ToolContext) => Deps;

const READ_GUIDANCE =
  "Copy text exactly from lines. Use a block's ref as blockRef when text is ambiguous. Then call propose_changes with a rationale and changesJson. Nothing changes in Jira until a person merges the proposal in the Redline panel.";

function platformIssueKey(context: ToolContext): string | undefined {
  return context.issueKey ?? context.extension?.issue?.key;
}

function detectVia(context: ToolContext): Via {
  if (
    context.via === 'mcp' ||
    Boolean(context.mcp) ||
    String(context.clientType ?? '')
      .toLowerCase()
      .includes('mcp')
  ) {
    return 'mcp';
  }
  return 'rovo';
}

function resolveScopedIssueKey(context: ToolContext, inputIssueKey?: string): string {
  const platKey = platformIssueKey(context);
  if (platKey && inputIssueKey && platKey !== inputIssueKey) {
    throw new RedlineError('INVALID_INPUT', {
      issues: [
        {
          path: 'issueKey',
          message: `Input issueKey (${inputIssueKey}) does not match issue context (${platKey})`,
        },
      ],
    });
  }
  const effective = platKey ?? inputIssueKey;
  if (!effective || !effective.trim()) {
    throw new RedlineError('INVALID_INPUT', {
      issues: [{ path: 'issueKey', message: 'issueKey is required' }],
    });
  }
  return effective;
}

function formatDiffText(diffs: FieldDiff[]): string {
  const lines: string[] = [];
  for (const d of diffs) {
    if (d.field === 'description' && d.blocks) {
      for (let i = 0; i < d.blocks.length; i++) {
        const b = d.blocks[i]!;
        if (b.kind === 'unchanged') continue;
        lines.push(`description, block (${b.blockType})`);
        for (const l of b.lines) {
          if (l.op === 'del' || l.op === 'mod') {
            if (l.before) lines.push(`- ${l.before}`);
          }
          if (l.op === 'ins' || l.op === 'mod') {
            if (l.after) lines.push(`+ ${l.after}`);
          }
        }
      }
    } else if (d.field === 'summary' || d.field === 'priority') {
      lines.push(`${d.field}`);
      if (d.before !== undefined) lines.push(`- ${d.before}`);
      if (d.after !== undefined) lines.push(`+ ${d.after}`);
    } else if (d.field === 'labels') {
      if (d.added?.length) lines.push(`labels + ${d.added.join(', ')}`);
      if (d.removed?.length) lines.push(`labels - ${d.removed.join(', ')}`);
    }
  }
  const raw = lines.join('\n');
  if (raw.length <= 4000) return raw;
  return `${raw.slice(0, 3985)}… (truncated)`;
}

function statusNextStep(
  cs: Changeset,
  stale: boolean,
  conflict: boolean,
  conflictingOps: { index: number }[]
): string {
  switch (cs.status) {
    case 'proposed':
      if (conflict) {
        const firstIdx = conflictingOps[0]?.index ?? 0;
        return `The issue changed after you proposed. Operation ${firstIdx} no longer applies. Read the issue again and propose a revised change.`;
      }
      if (stale) {
        return 'The issue changed after you proposed, though your changes still apply. A person must merge this in the Redline panel.';
      }
      return `Nothing has changed in Jira. Waiting for a person to merge in the Redline panel on ${cs.issueKey}.`;
    case 'merged':
      return `Merged into ${cs.issueKey}.`;
    case 'rejected':
      return 'A reviewer rejected this. Read reviewComment, revise, and call propose_changes again with a new requestId.';
    case 'withdrawn':
      return 'This proposal was withdrawn. Nothing changed in Jira.';
    case 'superseded':
      return `Replaced by a newer proposal (${cs.supersededBy ?? 'unknown'}). Call get_changeset on the newer id.`;
    case 'reverted':
      return `This change was undone on ${cs.issueKey}.`;
    case 'failed':
      return 'The last merge failed in Jira. A person can retry the merge in the Redline panel.';
  }
}

const readIssueSchema = z
  .object({
    issueKey: z.string().optional(),
  })
  .strict();

const proposeSchema = z
  .object({
    issueKey: z.string().optional(),
    rationale: z.string(),
    changesJson: z.union([z.string(), z.array(z.unknown())]),
    agent: z.string().optional(),
    requestId: z.string().optional(),
    baseTokensJson: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
  })
  .strict();

const getChangesetToolSchema = z
  .object({
    changesetId: z.string().min(1),
  })
  .strict();

const listChangesetsToolSchema = z
  .object({
    issueKey: z.string().optional(),
    status: z
      .enum(['proposed', 'merged', 'rejected', 'withdrawn', 'superseded', 'reverted', 'failed'])
      .optional(),
    limit: z.number().int().min(1).max(20).optional(),
  })
  .strict();

const withdrawToolSchema = z
  .object({
    changesetId: z.string().min(1),
  })
  .strict();

async function runTool<T extends object>(
  opName: string,
  payload: unknown,
  context: ToolContext | undefined,
  depsFactory: ToolDepsFactory,
  fn: (deps: Deps, actor: Actor, ctx: ToolContext, rawPayload: Record<string, unknown>) => Promise<T>
): Promise<{ ok: true } & T | { ok: false; error: ReturnType<typeof toApiError> }> {
  const ctx: ToolContext = context ?? {};
  const deps = depsFactory(opName, ctx);
  const startMs = deps.clock.now().getTime();
  const actor: Actor = { accountId: typeof ctx.accountId === 'string' ? ctx.accountId : '' };
  const rawObj =
    typeof payload === 'object' && payload !== null && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};

  try {
    const out = await fn(deps, actor, ctx, rawObj);
    deps.log.info({ op: opName, status: 'ok', ms: deps.clock.now().getTime() - startMs });
    return { ok: true, ...out };
  } catch (err) {
    const ms = deps.clock.now().getTime() - startMs;
    if (err instanceof RedlineError) {
      deps.log.info({ op: opName, code: err.code, ms });
      return { ok: false, error: toApiError(err) };
    }
    deps.log.error({ op: opName, ms });
    throw err;
  }
}

function validateZod<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new RedlineError('INVALID_INPUT', {
      issues: parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
  }
  return parsed.data;
}

export function makeTools(depsFactory: ToolDepsFactory = (op) => makeDeps(op)) {
  const readIssueForEdit = async (payload: unknown, context?: ToolContext) =>
    runTool<ReadIssueOutput>('read_issue_for_edit', payload, context, depsFactory, async (deps, actor, ctx, raw) => {
      const parsed = validateZod(readIssueSchema, raw);
      const issueKey = resolveScopedIssueKey(ctx, parsed.issueKey);
      const issue = await needView(deps, actor, issueKey);
      const fs = issueToFieldSet(issue);
      const tokens = tokensForFieldSet(fs);
      const rv = readViewOf(fs.description, READ_TEXT_BUDGET_CHARS);

      const allCs = await listAllByPrefix<Changeset>(deps, keys.prefix('cs', issue.id), 100);
      const openChangesets = viewList(
        allCs
          .map((r) => r.value)
          .filter((cs) => cs.schema === SCHEMA && (cs.status === 'proposed' || cs.status === 'failed'))
      )
        .slice(0, 5)
        .map((s) => ({
          id: s.id,
          status: s.status,
          agentName: s.agentName,
          summaryLine: s.summaryLine,
        }));

      const guidance = rv.truncated
        ? `Description truncated at ${READ_TEXT_BUDGET_CHARS} characters; work only on visible blocks. ${READ_GUIDANCE}`
        : READ_GUIDANCE;

      return {
        issueKey: issue.key,
        issueId: issue.id,
        fields: {
          summary: { value: fs.summary, token: tokens.summary! },
          labels: { value: fs.labels, token: tokens.labels! },
          priority: { value: fs.priority, token: tokens.priority! },
          description: {
            token: tokens.description!,
            truncated: Boolean(rv.truncated),
            blocks: rv.blocks,
          },
        },
        openChangesets,
        guidance,
      };
    });

  const proposeChanges = async (payload: unknown, context?: ToolContext) =>
    runTool('propose_changes', payload, context, depsFactory, async (deps, actor, ctx, raw) => {
      const parsed = validateZod(proposeSchema, raw);
      const issueKey = resolveScopedIssueKey(ctx, parsed.issueKey);
      const via = detectVia(ctx);

      const changesJsonStr =
        typeof parsed.changesJson === 'string'
          ? parsed.changesJson
          : JSON.stringify(parsed.changesJson);

      const baseTokensJsonStr =
        parsed.baseTokensJson === undefined
          ? undefined
          : typeof parsed.baseTokensJson === 'string'
            ? parsed.baseTokensJson
            : JSON.stringify(parsed.baseTokensJson);

      const res = await propose(
        deps,
        actor,
        via,
        {
          issueKey,
          rationale: parsed.rationale,
          changesJson: changesJsonStr,
          agent: parsed.agent,
          requestId: parsed.requestId,
          baseTokensJson: baseTokensJsonStr,
        },
        {
          autoMergeFn: async (d, act, csId) => {
            const { issueId } = parseChangesetId(csId);
            const cs = await d.store.get<Changeset>(keys.cs(issueId, csId));
            if (!cs || cs.risk.tier !== 'low') return;
            const cfg = await readProjectConfig(d, cs.projectKey);
            if (cfg.reviewMode !== 'auto_merge_low' || !cfg.allowSelfMerge) return;
            const perms = await d.jira.asUser().getPermissions(cs.issueKey);
            if (!perms.edit) return;
            const curIssue = await d.jira.asUser().getIssue(cs.issueKey);
            const v = await view(d, act, cs, curIssue, true);
            try {
              await merge(
                d,
                act,
                {
                  changesetId: csId,
                  expectedCurrentTokens: v.currentTokens,
                  expectedResultTokens: v.resultTokens,
                },
                { auto: true }
              );
            } catch {
              // Auto-merge failure leaves proposal saved cleanly as proposed
            }
          },
        }
      );

      return { ...res };
    });

  const getChangesetTool = async (payload: unknown, context?: ToolContext) =>
    runTool('get_changeset', payload, context, depsFactory, async (deps, actor, _ctx, raw) => {
      const parsed = validateZod(getChangesetToolSchema, raw);
      const { issueId } = parseChangesetId(parsed.changesetId);
      const issue = await needView(deps, actor, issueId);
      await reconcile(deps, issue.id);

      const cs = await deps.store.get<Changeset>(keys.cs(issue.id, parsed.changesetId));
      if (!cs) {
        throw new RedlineError('INVALID_INPUT', {
          issues: [{ path: 'changesetId', message: 'Changeset not found' }],
        });
      }

      let stale = false;
      let conflict = false;
      let conflictingOps: { index: number; reason: string }[] = [];
      let diffText = '';

      if (cs.status === 'proposed' || cs.status === 'failed') {
        const curFs = issueToFieldSet(issue);
        const plan = planMerge(curFs, cs.ops, cs.baseTokens);
        stale = plan.stale;
        conflict = plan.conflict;
        conflictingOps = plan.opStates
          .filter((s) => s.state === 'conflict')
          .map((s) => ({ index: s.index, reason: s.reason ?? 'CONFLICT' }));
        diffText = formatDiffText(diffFields(curFs, plan.result));
      }

      let mergedBy: string | undefined;
      if (cs.status === 'merged' && cs.merge) {
        const name = cs.merge.by.displayName
          ? stripControlChars(cs.merge.by.displayName)
          : (await deps.jira.asUser().getUser(cs.merge.by.accountId)).displayName;
        mergedBy = name && name !== 'Rovo' ? name : 'a colleague';
      }

      return {
        changesetId: cs.id,
        issueKey: cs.issueKey,
        status: cs.status,
        riskTier: cs.risk.tier,
        rationale: cs.rationale,
        ...(cs.review?.comment ? { reviewComment: cs.review.comment } : {}),
        ...(mergedBy ? { mergedBy } : {}),
        stale,
        conflict,
        ...(conflictingOps.length > 0 ? { conflictingOps } : {}),
        ...(diffText ? { diffText } : {}),
        nextStep: statusNextStep(cs, stale, conflict, conflictingOps),
      };
    });

  const listChangesetsTool = async (payload: unknown, context?: ToolContext) =>
    runTool('list_changesets', payload, context, depsFactory, async (deps, actor, ctx, raw) => {
      const parsed = validateZod(listChangesetsToolSchema, raw);
      const issueKey = resolveScopedIssueKey(ctx, parsed.issueKey);
      const issue = await needView(deps, actor, issueKey);

      const rawList = await listAllByPrefix<Changeset>(deps, keys.prefix('cs', issue.id), 100);
      const filtered = rawList
        .map((r) => r.value)
        .filter((cs) => cs.schema === SCHEMA && (!parsed.status || cs.status === parsed.status));
      const sorted = viewList(filtered);
      const limit = parsed.limit ?? 10;
      const sliced = sorted.slice(0, limit).map((s) => ({
        changesetId: s.id,
        status: s.status,
        riskTier: s.riskTier,
        agentName: s.agentName,
        summaryLine: s.summaryLine,
        createdAt: s.createdAt,
      }));

      return {
        issueKey: issue.key,
        count: sliced.length,
        items: sliced,
        nextStep:
          sliced.length === 0
            ? `No matching changesets on ${issue.key}. Call read_issue_for_edit before propose_changes.`
            : `Found ${sliced.length} changeset(s) on ${issue.key}. Call get_changeset for full status.`,
      };
    });

  const withdrawChangesetTool = async (payload: unknown, context?: ToolContext) =>
    runTool('withdraw_changeset', payload, context, depsFactory, async (deps, actor, _ctx, raw) => {
      const parsed = validateZod(withdrawToolSchema, raw);
      const res = await withdraw(deps, actor, { changesetId: parsed.changesetId });
      return {
        changesetId: res.changeset.id,
        status: res.changeset.status,
        nextStep: `Withdrew changeset ${res.changeset.id}. Nothing changed in Jira.`,
      };
    });

  return {
    readIssueForEdit,
    proposeChanges,
    getChangesetTool,
    listChangesetsTool,
    withdrawChangesetTool,
  };
}

const defaultTools = makeTools();
export const {
  readIssueForEdit,
  proposeChanges,
  getChangesetTool,
  listChangesetsTool,
  withdrawChangesetTool,
} = defaultTools;

