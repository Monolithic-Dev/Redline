import { RedlineError } from '../errors.js';
import { keys } from '../keys.js';
import { DAMAGE_REMOVED_PCT_DEFAULT, DEFAULT_RETENTION_DAYS } from '../limits.js';
import type { Deps, IssueSnapshot } from '../ports.js';
import type { Actor, MetricsRecord, ProjectConfig } from '../types.js';
import { SCHEMA } from '../version.js';

const CHANGESET_ID_RE = /^cs_(\d{1,12})_([0-9A-HJKMNP-TV-Z]{26})$/;

export function parseChangesetId(changesetId: string): { issueId: string; ulid: string } {
  const m = CHANGESET_ID_RE.exec(changesetId);
  if (!m || !m[1] || !m[2]) {
    throw new RedlineError('INVALID_INPUT', {
      issues: [{ path: 'changesetId', message: 'Malformed changesetId' }],
    });
  }
  return { issueId: m[1], ulid: m[2] };
}

/**
 * Proves the caller can browse an issue.
 * Both 404 and 403 become ISSUE_NOT_FOUND so issue existence is never leaked.
 */
export async function needView(deps: Deps, _actor: Actor, keyOrId: string): Promise<IssueSnapshot> {
  try {
    return await deps.jira.asUser().getIssue(keyOrId);
  } catch (err) {
    if (err instanceof RedlineError) {
      if (err.code === 'ISSUE_NOT_FOUND' || err.code === 'PERMISSION_DENIED') {
        throw new RedlineError('ISSUE_NOT_FOUND');
      }
      throw err;
    }
    const status = (err as { status?: number })?.status;
    if (status === 404 || status === 403) {
      throw new RedlineError('ISSUE_NOT_FOUND');
    }
    throw err;
  }
}

export async function needEdit(deps: Deps, _actor: Actor, keyOrId: string): Promise<void> {
  const perms = await deps.jira.asUser().getPermissions(keyOrId);
  if (!perms.edit) {
    throw new RedlineError('PERMISSION_DENIED', { needs: 'edit' });
  }
}

export async function needProjectAdmin(deps: Deps, _actor: Actor, projectKey: string): Promise<void> {
  const perms = await deps.jira.asUser().getProjectPermissions(projectKey);
  if (!perms.admin) {
    throw new RedlineError('PERMISSION_DENIED', { needs: 'project-admin' });
  }
}

export function defaultProjectConfig(projectKey: string, clockIso: string): ProjectConfig {
  return {
    schema: SCHEMA,
    projectKey,
    reviewMode: 'review_all',
    allowSelfMerge: true,
    safetyNetEnabled: false,
    damageRemovedPct: DAMAGE_REMOVED_PCT_DEFAULT,
    retentionDays: DEFAULT_RETENTION_DAYS,
    updatedAt: clockIso,
    scan: {},
  };
}

export async function readProjectConfig(deps: Deps, projectKey: string): Promise<ProjectConfig> {
  const stored = await deps.store.get<ProjectConfig>(keys.cfg(projectKey));
  if (stored && stored.schema === SCHEMA) {
    return stored;
  }
  return defaultProjectConfig(projectKey, deps.clock.now().toISOString());
}

export async function recordMetric(deps: Deps, counter: string): Promise<void> {
  try {
    const day = deps.clock.now().toISOString().slice(0, 10).replace(/-/g, '');
    const key = keys.metrics(day);
    const existing = await deps.store.get<MetricsRecord>(key);
    const next: MetricsRecord = existing
      ? {
          day,
          counters: {
            ...existing.counters,
            [counter]: (existing.counters[counter] ?? 0) + 1,
          },
        }
      : { day, counters: { [counter]: 1 } };
    await deps.store.set(key, next, { ttlSeconds: 35 * 86400 });
  } catch {
    // Metrics are best effort
  }
}

export function stripControlChars(s: string): string {
  return s.replace(/[\u0000-\u001F\u007F-\u009F]/g, '').trim();
}
