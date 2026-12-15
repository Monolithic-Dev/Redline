import { RedlineError } from '../../src/core/errors.js';
import type {
  ChangelogEntry,
  Clock,
  FieldWrite,
  IssueSnapshot,
  JiraClient,
  JiraPort,
} from '../../src/core/ports.js';
import type { AdfDoc, FieldName } from '../../src/core/types.js';

export type HookPoint =
  | 'afterRead'
  | 'beforePreWriteCheck'
  | 'afterPreWriteCheck'
  | 'afterWrite'
  | 'afterReadBack'
  | 'afterFinalize';

export type HookFn = (key: string) => Promise<void> | void;

export type JiraMethodName =
  | 'getIssue'
  | 'getUpdated'
  | 'putFields'
  | 'getChangelogSince'
  | 'getPermissions'
  | 'getProjectPermissions'
  | 'searchIssues'
  | 'createIssue'
  | 'listCreatableProjects'
  | 'getUser';

export interface FailSpec {
  status: number | 'timeout';
  messages?: string[];
  retryAfterSec?: number;
  applied?: boolean;
}

export interface FakeIssueRecord extends IssueSnapshot {
  changelog: ChangelogEntry[];
}

export interface FakeUserRecord {
  accountId: string;
  displayName: string;
  kind: 'person' | 'app' | 'unknown';
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export class FakeJira implements JiraPort {
  private readonly issuesByKey = new Map<string, FakeIssueRecord>();
  private readonly keyById = new Map<string, string>();
  private readonly issuePerms = new Map<string, { browse: boolean; edit: boolean }>();
  private readonly projectPerms = new Map<string, { browse: boolean; admin: boolean; create: boolean }>();
  private readonly projects = new Map<string, { key: string; name: string }>();
  private readonly users = new Map<string, FakeUserRecord>();
  private readonly failQueue = new Map<JiraMethodName, FailSpec[]>();
  private hooks: Partial<Record<HookPoint, HookFn>> = {};
  private descriptionNormalizer?: (doc: AdfDoc | null) => AdfDoc | null;

  public readonly callCounts: Record<JiraMethodName, number> = {
    getIssue: 0,
    getUpdated: 0,
    putFields: 0,
    getChangelogSince: 0,
    getPermissions: 0,
    getProjectPermissions: 0,
    searchIssues: 0,
    createIssue: 0,
    listCreatableProjects: 0,
    getUser: 0,
  };

  public readonly writeLog: Array<{
    key: string;
    actorId: string;
    asApp: boolean;
    fields: FieldWrite;
  }> = [];

  private currentActorId = 'user-1';
  private nextIssueSeq = 10100;
  private nextChangelogSeq = 1;
  private phaseState: 'idle' | 'read' | 'written' = 'idle';
  private inHook = false;

  private async fireHook(point: HookPoint, key: string): Promise<void> {
    if (this.inHook) return;
    const fn = this.hooks[point];
    if (!fn) return;
    this.inHook = true;
    try {
      await fn(key);
    } finally {
      this.inHook = false;
    }
  }

  constructor(private readonly clock: Clock) {
    this.addProject('SW', 'Software');
    this.addUser({ accountId: 'user-1', displayName: 'Alice Reviewer', kind: 'person' });
    this.addUser({ accountId: 'user-2', displayName: 'Bob Proposer', kind: 'person' });
    this.addUser({ accountId: 'admin-1', displayName: 'Carol Admin', kind: 'person' });
    this.addUser({ accountId: 'viewer-1', displayName: 'Dave Viewer', kind: 'person' });
    this.addUser({ accountId: 'app-user', displayName: 'Redline App', kind: 'app' });

    this.setProjectPermissions('user-1', 'SW', { browse: true, admin: false, create: true });
    this.setProjectPermissions('user-2', 'SW', { browse: true, admin: false, create: true });
    this.setProjectPermissions('admin-1', 'SW', { browse: true, admin: true, create: true });
    this.setProjectPermissions('viewer-1', 'SW', { browse: true, admin: false, create: false });
    this.setProjectPermissions('app-user', 'SW', { browse: true, admin: false, create: false });
  }

  addProject(key: string, name: string): void {
    this.projects.set(key, { key, name });
  }

  addUser(user: FakeUserRecord): void {
    this.users.set(user.accountId, user);
  }

  seedIssue(issue: Partial<FakeIssueRecord> & { key: string }): FakeIssueRecord {
    const id = issue.id ?? String(this.nextIssueSeq++);
    const projectKey = issue.projectKey ?? issue.key.split('-')[0] ?? 'SW';
    const rec: FakeIssueRecord = {
      id,
      key: issue.key,
      projectKey,
      updated: issue.updated ?? this.clock.now().toISOString(),
      summary: issue.summary ?? `Sample issue ${issue.key}`,
      description: issue.description !== undefined ? clone(issue.description) : null,
      labels: issue.labels ? [...issue.labels] : [],
      priority: issue.priority !== undefined ? issue.priority : 'Medium',
      attachmentCount: issue.attachmentCount ?? 0,
      changelog: issue.changelog ? clone(issue.changelog) : [],
    };
    this.issuesByKey.set(rec.key, rec);
    this.keyById.set(rec.id, rec.key);
    return rec;
  }

  getStoredIssue(keyOrId: string): FakeIssueRecord | undefined {
    const key = this.issuesByKey.has(keyOrId) ? keyOrId : this.keyById.get(keyOrId);
    return key ? this.issuesByKey.get(key) : undefined;
  }

  setPermissions(accountId: string, issueKeyOrId: string, perms: { browse: boolean; edit: boolean }): void {
    const stored = this.getStoredIssue(issueKeyOrId);
    const key = stored ? stored.key : issueKeyOrId;
    this.issuePerms.set(`${accountId}:${key}`, perms);
  }

  setProjectPermissions(
    accountId: string,
    projectKey: string,
    perms: { browse: boolean; admin: boolean; create: boolean }
  ): void {
    this.projectPerms.set(`${accountId}:${projectKey}`, perms);
  }

  setHooks(hooks: Partial<Record<HookPoint, HookFn>>): void {
    this.hooks = hooks;
  }

  clearHooks(): void {
    this.hooks = {};
  }

  setDescriptionNormalizer(fn?: (doc: AdfDoc | null) => AdfDoc | null): void {
    this.descriptionNormalizer = fn;
  }

  failNext(method: JiraMethodName, spec: FailSpec): void {
    const q = this.failQueue.get(method) ?? [];
    q.push(spec);
    this.failQueue.set(method, q);
  }

  resetCycle(): void {
    this.phaseState = 'idle';
  }

  /** Helper for hooks/colleague simulations to mutate an issue directly inside Jira. */
  editAsColleague(
    keyOrId: string,
    actorId: string,
    write: FieldWrite
  ): void {
    const rec = this.getStoredIssue(keyOrId);
    if (!rec) throw new Error(`Missing issue ${keyOrId}`);
    this.applyWriteToRecord(rec, actorId, write);
  }

  forUser(accountId: string): JiraPort {
    this.currentActorId = accountId;
    return {
      asUser: () => this.makeClient(accountId, false),
      asApp: () => this.makeClient('app-user', true),
    };
  }

  asUser(): JiraClient {
    return this.makeClient(this.currentActorId, false);
  }

  asApp(): JiraClient {
    return this.makeClient('app-user', true);
  }

  private consumeFailure(method: JiraMethodName): FailSpec | undefined {
    const q = this.failQueue.get(method);
    if (!q || q.length === 0) return undefined;
    return q.shift();
  }

  private getEffectiveIssuePerms(accountId: string, rec: FakeIssueRecord): { browse: boolean; edit: boolean } {
    const explicit = this.issuePerms.get(`${accountId}:${rec.key}`);
    if (explicit) return explicit;
    const proj = this.projectPerms.get(`${accountId}:${rec.projectKey}`);
    if (proj) {
      return {
        browse: proj.browse,
        edit: proj.browse && (accountId !== 'viewer-1' && accountId !== 'app-user'),
      };
    }
    return { browse: false, edit: false };
  }

  private applyWriteToRecord(rec: FakeIssueRecord, actorId: string, w: FieldWrite): void {
    const touched: string[] = [];
    const toStrings: Record<string, string> = {};

    if ('description' in w && w.description !== undefined) {
      let nextDesc = clone(w.description);
      if (this.descriptionNormalizer) {
        nextDesc = this.descriptionNormalizer(nextDesc);
      }
      rec.description = nextDesc;
      touched.push('description');
      toStrings.description = nextDesc ? JSON.stringify(nextDesc) : '';
    }
    if (w.summary !== undefined) {
      rec.summary = w.summary;
      touched.push('summary');
      toStrings.summary = w.summary;
    }
    if (w.priority !== undefined) {
      rec.priority = w.priority;
      touched.push('priority');
      toStrings.priority = w.priority;
    }
    if ((w.labelsAdd && w.labelsAdd.length > 0) || (w.labelsRemove && w.labelsRemove.length > 0)) {
      const set = new Set(rec.labels);
      for (const l of w.labelsAdd ?? []) set.add(l);
      for (const l of w.labelsRemove ?? []) set.delete(l);
      rec.labels = Array.from(set).sort();
      touched.push('labels');
      toStrings.labels = rec.labels.join(' ');
    }

    const nowMs = this.clock.now().getTime();
    const bumpedIso = new Date(
      Math.max(nowMs, Date.parse(rec.updated) + 1)
    ).toISOString();
    rec.updated = bumpedIso;
    rec.changelog.push({
      id: `chg-${this.nextChangelogSeq++}`,
      created: bumpedIso,
      authorAccountId: actorId,
      fields: touched,
      toStrings,
    });
  }

  private makeClient(accountId: string, asApp: boolean): JiraClient {
    const throwHttpError = (status: number, messages?: string[], retryAfterSec?: number): never => {
      if (status === 429) {
        const wait = retryAfterSec ?? 5;
        throw Object.assign(
          new RedlineError('RATE_LIMITED', `Jira rate limited (429)`, {
            details: { retryAfterSec: wait, reason: 'jira' },
            retryAfterSec: wait,
          }),
          { status }
        );
      }
      if (status === 404) {
        throw Object.assign(new RedlineError('ISSUE_NOT_FOUND'), { status });
      }
      if (status === 403) {
        throw Object.assign(
          new RedlineError('PERMISSION_DENIED', messages?.[0] ?? 'Forbidden', {
            details: { needs: 'edit', status: 403, messages: messages ?? ['Forbidden'] },
          }),
          { status }
        );
      }
      throw Object.assign(
        new RedlineError('JIRA_WRITE_FAILED', messages?.[0] ?? `Jira error ${status}`, {
          details: { status, messages: messages ?? [`HTTP ${status}`] },
        }),
        { status }
      );
    };

    const getRecordOrThrow = (keyOrId: string): FakeIssueRecord => {
      const rec = this.getStoredIssue(keyOrId);
      if (!rec) {
        throw Object.assign(new RedlineError('ISSUE_NOT_FOUND'), { status: 404 });
      }
      if (!asApp) {
        const perms = this.getEffectiveIssuePerms(accountId, rec);
        if (!perms.browse) {
          throw Object.assign(new RedlineError('ISSUE_NOT_FOUND'), { status: 403 });
        }
      } else {
        const proj = this.projectPerms.get(`app-user:${rec.projectKey}`);
        if (proj && !proj.browse) {
          throw Object.assign(new RedlineError('ISSUE_NOT_FOUND'), { status: 403 });
        }
      }
      return rec;
    };

    return {
      getIssue: async (key: string, _fields?: FieldName[]): Promise<IssueSnapshot> => {
        this.callCounts.getIssue++;
        const fail = this.consumeFailure('getIssue');
        if (fail) {
          if (fail.status === 'timeout') throw new Error('Network timeout on getIssue');
          if (fail.status === 403 || fail.status === 404) {
            throw Object.assign(new RedlineError('ISSUE_NOT_FOUND'), { status: fail.status });
          }
          throwHttpError(fail.status, fail.messages, fail.retryAfterSec);
        }

        const rec = getRecordOrThrow(key);
        const snap: IssueSnapshot = {
          id: rec.id,
          key: rec.key,
          projectKey: rec.projectKey,
          updated: rec.updated,
          summary: rec.summary,
          description: clone(rec.description),
          labels: [...rec.labels],
          priority: rec.priority,
          attachmentCount: rec.attachmentCount,
        };

        if (this.phaseState === 'written') {
          this.phaseState = 'idle';
          await this.fireHook('afterReadBack', rec.key);
        } else {
          this.phaseState = 'read';
          await this.fireHook('afterRead', rec.key);
        }
        return snap;
      },

      getUpdated: async (key: string): Promise<string> => {
        this.callCounts.getUpdated++;
        const fail = this.consumeFailure('getUpdated');
        if (fail) {
          if (fail.status === 'timeout') throw new Error('Network timeout on getUpdated');
          throwHttpError(fail.status, fail.messages, fail.retryAfterSec);
        }
        const rec = getRecordOrThrow(key);
        await this.fireHook('beforePreWriteCheck', rec.key);
        return rec.updated;
      },

      putFields: async (key: string, w: FieldWrite): Promise<void> => {
        this.callCounts.putFields++;
        if (asApp) {
          throw new Error('SECURITY VIOLATION: putFields called via asApp');
        }
        const rec = getRecordOrThrow(key);
        const perms = this.getEffectiveIssuePerms(accountId, rec);
        if (!perms.edit) {
          throw Object.assign(
            new RedlineError('PERMISSION_DENIED', 'Jira returned 403: edit permission denied', {
              details: { needs: 'edit', status: 403, messages: ['Permission denied'] },
            }),
            { status: 403 }
          );
        }

        await this.fireHook('afterPreWriteCheck', rec.key);

        const fail = this.consumeFailure('putFields');
        if (fail) {
          if (fail.status === 'timeout') {
            if (fail.applied) {
              this.writeLog.push({ key: rec.key, actorId: accountId, asApp, fields: clone(w) });
              this.applyWriteToRecord(rec, accountId, w);
              this.phaseState = 'written';
            }
            throw new Error('Network timeout on putFields');
          }
          if (fail.status === 429) {
            throwHttpError(429, fail.messages, fail.retryAfterSec);
          }
          throw Object.assign(
            new RedlineError('JIRA_WRITE_FAILED', fail.messages?.[0] ?? `Jira refused write (${fail.status})`, {
              details: { status: fail.status, messages: fail.messages ?? [`HTTP ${fail.status}`] },
            }),
            { status: fail.status }
          );
        }

        this.writeLog.push({ key: rec.key, actorId: accountId, asApp, fields: clone(w) });
        this.applyWriteToRecord(rec, accountId, w);
        this.phaseState = 'written';

        await this.fireHook('afterWrite', rec.key);
      },

      getChangelogSince: async (key: string, sinceIso: string): Promise<ChangelogEntry[]> => {
        this.callCounts.getChangelogSince++;
        const fail = this.consumeFailure('getChangelogSince');
        if (fail) {
          if (fail.status === 'timeout') throw new Error('Network timeout on getChangelogSince');
          throwHttpError(fail.status, fail.messages, fail.retryAfterSec);
        }
        const rec = getRecordOrThrow(key);
        const sinceMs = Date.parse(sinceIso);
        return clone(rec.changelog.filter((c) => Date.parse(c.created) >= sinceMs));
      },

      getPermissions: async (key: string): Promise<{ browse: boolean; edit: boolean }> => {
        this.callCounts.getPermissions++;
        const fail = this.consumeFailure('getPermissions');
        if (fail) {
          if (fail.status === 'timeout') throw new Error('Network timeout on getPermissions');
          throwHttpError(fail.status, fail.messages, fail.retryAfterSec);
        }
        this.phaseState = 'idle';
        const rec = this.getStoredIssue(key);
        if (!rec) {
          return { browse: false, edit: false };
        }
        if (asApp) {
          return { browse: true, edit: false };
        }
        return this.getEffectiveIssuePerms(accountId, rec);
      },

      getProjectPermissions: async (
        projectKey: string
      ): Promise<{ browse: boolean; admin: boolean; create: boolean }> => {
        this.callCounts.getProjectPermissions++;
        const fail = this.consumeFailure('getProjectPermissions');
        if (fail) {
          if (fail.status === 'timeout') throw new Error('Network timeout on getProjectPermissions');
          throwHttpError(fail.status, fail.messages, fail.retryAfterSec);
        }
        if (!this.projects.has(projectKey)) {
          return { browse: false, admin: false, create: false };
        }
        if (asApp) {
          return { browse: true, admin: false, create: false };
        }
        return this.projectPerms.get(`${accountId}:${projectKey}`) ?? { browse: false, admin: false, create: false };
      },

      searchIssues: async (
        jql: string,
        o: { limit: number; pageToken?: string }
      ): Promise<{ issues: IssueSnapshot[]; nextPageToken?: string }> => {
        this.callCounts.searchIssues++;
        const fail = this.consumeFailure('searchIssues');
        if (fail) {
          if (fail.status === 'timeout') throw new Error('Network timeout on searchIssues');
          throwHttpError(fail.status, fail.messages, fail.retryAfterSec);
        }
        if (!/project\s*=|issuekey\s+in/i.test(jql)) {
          throw new Error(`Unbounded JQL rejected: ${jql}`);
        }

        let candidates = Array.from(this.issuesByKey.values());
        const keyListMatch = jql.match(/issuekey\s+in\s*\(([^)]+)\)/i);
        if (keyListMatch && keyListMatch[1]) {
          const wanted = new Set(
            keyListMatch[1]
              .split(',')
              .map((s) => s.trim().replace(/^["']|["']$/g, ''))
              .filter(Boolean)
          );
          candidates = candidates.filter((c) => wanted.has(c.key) || wanted.has(c.id));
        }

        const projMatch = jql.match(/project\s*=\s*([A-Za-z0-9_-]+)/i);
        if (projMatch && projMatch[1]) {
          candidates = candidates.filter((c) => c.projectKey === projMatch[1]);
        }

        const labelMatch = jql.match(/labels\s*=\s*([A-Za-z0-9_-]+)/i);
        if (labelMatch && labelMatch[1]) {
          candidates = candidates.filter((c) => c.labels.includes(labelMatch[1]!));
        }

        if (/ORDER\s+BY\s+updated\s+DESC/i.test(jql)) {
          candidates.sort((a, b) => b.updated.localeCompare(a.updated));
        }

        candidates = candidates.filter((c) => {
          if (asApp) return true;
          return this.getEffectiveIssuePerms(accountId, c).browse;
        });

        const start = o.pageToken ? Number.parseInt(o.pageToken, 10) : 0;
        const limit = Math.max(1, o.limit);
        const page = candidates.slice(start, start + limit).map((rec) => ({
          id: rec.id,
          key: rec.key,
          projectKey: rec.projectKey,
          updated: rec.updated,
          summary: rec.summary,
          description: clone(rec.description),
          labels: [...rec.labels],
          priority: rec.priority,
          attachmentCount: rec.attachmentCount,
        }));
        const nextIdx = start + page.length;
        const nextPageToken = nextIdx < candidates.length ? String(nextIdx) : undefined;
        return { issues: page, ...(nextPageToken !== undefined ? { nextPageToken } : {}) };
      },

      createIssue: async (
        projectKey: string,
        i: { summary: string; description: AdfDoc; labels?: string[] }
      ): Promise<{ id: string; key: string }> => {
        this.callCounts.createIssue++;
        if (asApp) throw new Error('SECURITY VIOLATION: createIssue called via asApp');
        const perms = this.projectPerms.get(`${accountId}:${projectKey}`);
        if (!perms?.create) {
          throwHttpError(403, ['Cannot create issues in this project']);
        }
        const fail = this.consumeFailure('createIssue');
        if (fail) {
          if (fail.status === 'timeout') throw new Error('Network timeout on createIssue');
          throwHttpError(fail.status, fail.messages, fail.retryAfterSec);
        }
        const num = this.nextIssueSeq++;
        const key = `${projectKey}-${num - 10000}`;
        const rec = this.seedIssue({
          id: String(num),
          key,
          projectKey,
          summary: i.summary,
          description: i.description,
          labels: i.labels ?? [],
        });
        return { id: rec.id, key: rec.key };
      },

      listCreatableProjects: async (): Promise<{ key: string; name: string }[]> => {
        this.callCounts.listCreatableProjects++;
        const out: { key: string; name: string }[] = [];
        for (const p of this.projects.values()) {
          const perm = this.projectPerms.get(`${accountId}:${p.key}`);
          if (perm?.create) {
            out.push({ ...p });
          }
        }
        return out.sort((a, b) => a.name.localeCompare(b.name));
      },

      getUser: async (
        targetAccountId: string
      ): Promise<{ accountId: string; displayName: string; kind: 'person' | 'app' | 'unknown' }> => {
        this.callCounts.getUser++;
        const found = this.users.get(targetAccountId);
        if (found) return { ...found };
        return { accountId: targetAccountId, displayName: targetAccountId, kind: 'unknown' };
      },
    };
  }
}
