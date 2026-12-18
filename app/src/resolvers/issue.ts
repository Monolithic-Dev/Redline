import { z } from 'zod';
import type { GetIssueStateReq, IssueState } from '../core/api';
import { countNodes } from '../core/adf/preserve';
import { readViewOf } from '../core/adf/readview';
import { keys } from '../core/keys';
import { needView, readProjectConfig } from '../core/service/authorize';
import {
  issueToFieldSet,
  listAllByPrefix,
  reconcile,
  tokensForFieldSet,
} from '../core/service/lock';
import { viewList } from '../core/service/view';
import type { Changeset, DamageFlag, ProtRecord, VersionRecord } from '../core/types';
import { SCHEMA } from '../core/version';
import type { DepsFactory, GuardedHandler } from './guard';
import { guard } from './guard';

export const getIssueStateSchema = z
  .object({
    issueKey: z.string().min(1),
  })
  .strict();

export async function handleGetIssueState(
  req: GetIssueStateReq,
  deps: Parameters<typeof needView>[0],
  actor: Parameters<typeof needView>[1]
): Promise<IssueState> {
  const issue = await needView(deps, actor, req.issueKey);
  await reconcile(deps, issue.id);

  const [issuePerms, projPerms, cfg, prot, vlast, dmg, rawChangesets] = await Promise.all([
    deps.jira.asUser().getPermissions(issue.key),
    deps.jira.asUser().getProjectPermissions(issue.projectKey),
    readProjectConfig(deps, issue.projectKey),
    deps.store.get<ProtRecord>(keys.prot(issue.id)),
    deps.store.get<{ versionId: string; tokens: Record<string, string>; at: string }>(
      keys.vlast(issue.id)
    ),
    deps.store.get<DamageFlag>(keys.dmg(issue.id)),
    listAllByPrefix<Changeset>(deps, keys.prefix('cs', issue.id), 100),
  ]);

  const validChangesets = rawChangesets
    .map((item) => item.value)
    .filter((cs) => cs.schema === SCHEMA);

  const sorted = viewList(validChangesets);
  const open = sorted.filter((c) => c.status === 'proposed' || c.status === 'failed').slice(0, 25);
  const recent = sorted
    .filter((c) => c.status !== 'proposed' && c.status !== 'failed')
    .slice(0, 10);

  let lastVersionAt = vlast?.at;
  if (!lastVersionAt && prot) {
    const vers = await listAllByPrefix<VersionRecord>(deps, keys.prefix('ver', issue.id), 1);
    lastVersionAt = vers[0]?.value.at;
  }

  const fs = issueToFieldSet(issue);
  const currentTokens = tokensForFieldSet(fs);
  const rv = readViewOf(fs.description);
  const docCounts = countNodes(fs.description);

  return {
    issue: {
      id: issue.id,
      key: issue.key,
      projectKey: issue.projectKey,
      summary: issue.summary,
    },
    me: { accountId: actor.accountId },
    features: deps.features,
    permissions: {
      canEdit: issuePerms.edit,
      isProjectAdmin: projPerms.admin,
    },
    settings: {
      reviewMode: cfg.reviewMode,
      allowSelfMerge: cfg.allowSelfMerge,
      safetyNetEnabled: cfg.safetyNetEnabled,
      damageRemovedPct: cfg.damageRemovedPct,
      retentionDays: cfg.retentionDays,
    },
    protection: {
      protected: Boolean(prot),
      ...(prot ? { since: prot.protectedAt, lastScanAt: prot.lastScanAt } : {}),
      ...(lastVersionAt ? { lastVersionAt } : {}),
    },
    open,
    recent,
    damage: dmg && !dmg.dismissedAt ? dmg : null,
    currentTokens,
    blocks: rv.blocks,
    docCounts,
  };
}

export function makeIssueResolvers(depsFactory?: DepsFactory): {
  getIssueState: GuardedHandler<IssueState>;
} {
  return {
    getIssueState: guard(
      'getIssueState',
      getIssueStateSchema,
      (req, { deps, actor }) => handleGetIssueState(req, deps, actor),
      depsFactory
    ),
  };
}
