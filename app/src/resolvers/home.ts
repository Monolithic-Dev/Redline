import { z } from 'zod';
import type { ChangesetSummary, CreateSampleRes, HomeState } from '../core/api.js';
import { keys } from '../core/keys.js';
import type { Deps } from '../core/ports.js';
import { listAllByPrefix } from '../core/service/lock.js';
import { createSample } from '../core/service/sample.js';
import { countProtectedInProject } from '../core/service/settings.js';
import { summarize } from '../core/service/summary.js';
import type { Changeset } from '../core/types.js';
import { CONTRACT_VERSION, SCHEMA } from '../core/version.js';
import type { DepsFactory, GuardedHandler } from './guard.js';
import { guard } from './guard.js';

interface QueueEntry {
  changesetId: string;
  issueId: string;
  issueKey: string;
  createdAt: string;
}

export const getHomeStateSchema = z
  .object({
    projectKey: z.string().min(1).optional(),
  })
  .strict();

async function fetchVisibleOpenChangesets(
  deps: Deps,
  projectKey: string
): Promise<ChangesetSummary[]> {
  if (!deps.features.reviewQueue) return [];

  const [proposedQ, failedQ] = await Promise.all([
    listAllByPrefix<QueueEntry>(deps, keys.q(projectKey, 'proposed', ''), 50),
    listAllByPrefix<QueueEntry>(deps, keys.q(projectKey, 'failed', ''), 50),
  ]);

  const combined = [...proposedQ, ...failedQ]
    .map((item) => item.value)
    .sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0))
    .slice(0, 25);

  if (combined.length === 0) return [];

  const uniqueKeys = Array.from(new Set(combined.map((c) => c.issueKey)));
  const visible = await deps.jira.asUser().searchIssues(
    `issuekey in (${uniqueKeys.join(',')})`,
    { limit: uniqueKeys.length }
  );
  const visibleIds = new Set(visible.issues.map((i) => i.id));
  const filteredQueue = combined.filter((q) => visibleIds.has(q.issueId));

  const summaries: ChangesetSummary[] = [];
  for (let i = 0; i < filteredQueue.length; i += 10) {
    const chunk = filteredQueue.slice(i, i + 10);
    const records = await Promise.all(
      chunk.map((q) => deps.store.get<Changeset>(keys.cs(q.issueId, q.changesetId)))
    );
    for (const cs of records) {
      if (cs && cs.schema === SCHEMA) {
        summaries.push(summarize(cs));
      }
    }
  }
  return summaries;
}

async function fetchRecentProjectChangesets(
  deps: Deps,
  projectKey: string
): Promise<ChangesetSummary[]> {
  if (!deps.features.agentScorecard && !deps.features.guidedTour) return [];

  const all = await listAllByPrefix<Changeset>(deps, keys.prefix('cs'), 400);
  const inProject = all
    .map((entry) => entry.value)
    .filter((cs) => cs && cs.schema === SCHEMA && cs.projectKey === projectKey)
    .sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0))
    .slice(0, 100);

  if (inProject.length === 0) return [];

  const visibleIds = new Set<string>();
  const uniqueKeys = Array.from(new Set(inProject.map((c) => c.issueKey)));
  for (let i = 0; i < uniqueKeys.length; i += 50) {
    const chunkKeys = uniqueKeys.slice(i, i + 50);
    const res = await deps.jira.asUser().searchIssues(
      `issuekey in (${chunkKeys.join(',')})`,
      { limit: chunkKeys.length }
    );
    for (const iss of res.issues) {
      visibleIds.add(iss.id);
    }
  }

  return inProject.filter((cs) => visibleIds.has(cs.issueId)).map(summarize);
}

export const createSampleSchema = z.union([
  z.object({ projectKey: z.string().min(1) }).strict(),
  z
    .object({
      issueKey: z.string().min(1),
      scenario: z.enum(['basic', 'rebase', 'conflict']),
    })
    .strict(),
]);

export function makeHomeResolvers(depsFactory?: DepsFactory): {
  getHomeState: GuardedHandler<HomeState>;
  createSample: GuardedHandler<CreateSampleRes>;
} {
  return {
    getHomeState: guard(
      'getHomeState',
      getHomeStateSchema,
      async (req, { deps, actor }) => {
        const projects = (await deps.jira.asUser().listCreatableProjects()).slice(0, 50);
        const userInfo = actor.accountId
          ? await deps.jira.asUser().getUser(actor.accountId)
          : { accountId: '', displayName: undefined };

        const baseState: HomeState = {
          user: {
            accountId: actor.accountId,
            ...(userInfo.displayName ? { displayName: userInfo.displayName } : {}),
          },
          features: deps.features,
          projects,
          projectKey: null,
          open: [],
          sampleIssues: [],
          app: { version: CONTRACT_VERSION, contract: CONTRACT_VERSION },
        };

        if (!req.projectKey) {
          return baseState;
        }

        const projPerms = await deps.jira.asUser().getProjectPermissions(req.projectKey);
        if (!projPerms.browse) {
          return baseState;
        }

        const [open, recent, protectedCount, sampleSearch] = await Promise.all([
          fetchVisibleOpenChangesets(deps, req.projectKey),
          fetchRecentProjectChangesets(deps, req.projectKey),
          deps.features.safetyNet ? countProtectedInProject(deps, req.projectKey) : Promise.resolve(0),
          deps.jira.asUser().searchIssues(
            `project = ${req.projectKey} AND labels = redline-sample ORDER BY created DESC`,
            { limit: 5 }
          ),
        ]);

        return {
          ...baseState,
          projectKey: req.projectKey,
          open,
          recent,
          protectedCount,
          sampleIssues: sampleSearch.issues.map((i) => ({
            key: i.key,
            summary: i.summary,
          })),
        };
      },
      depsFactory
    ),

    createSample: guard(
      'createSample',
      createSampleSchema,
      (req, { deps, actor }) => createSample(deps, actor, req),
      depsFactory
    ),
  };
}
