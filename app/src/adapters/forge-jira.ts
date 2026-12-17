import api, { route, type APIResponse, type RequestInit, type Route } from '@forge/api';
import { RedlineError } from '../core/errors';
import type {
  ChangelogEntry,
  FieldWrite,
  IssueSnapshot,
  JiraClient,
  JiraPort,
} from '../core/ports';
import type { AdfDoc, FieldName } from '../core/types';

type RequestJiraFn = (url: Route, init?: RequestInit) => Promise<APIResponse>;

export interface ForgeApiLike {
  asUser(): { requestJira: RequestJiraFn };
  asApp(): { requestJira: RequestJiraFn };
}

export interface ForgeJiraOptions {
  apiClient?: ForgeApiLike;
  sleepMs?: (ms: number) => Promise<void>;
}

const DEFAULT_SLEEP = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function parseRetryAfter(res: APIResponse): number {
  const raw = res.headers?.get?.('Retry-After') ?? res.headers?.get?.('retry-after');
  if (!raw) return 5;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
}

function extractJiraMessages(body: unknown, statusText: string): string[] {
  if (typeof body !== 'object' || body === null) {
    return statusText ? [statusText] : ['Jira request failed'];
  }
  const b = body as { errorMessages?: unknown; errors?: Record<string, unknown> };
  const msgs: string[] = [];
  if (Array.isArray(b.errorMessages)) {
    for (const m of b.errorMessages) {
      if (typeof m === 'string' && m.trim()) msgs.push(m);
    }
  }
  if (b.errors && typeof b.errors === 'object') {
    for (const [k, v] of Object.entries(b.errors)) {
      if (typeof v === 'string' && v.trim()) msgs.push(`${k}: ${v}`);
    }
  }
  return msgs.length > 0 ? msgs : [statusText || 'Jira request failed'];
}

function mapJiraIssue(raw: Record<string, unknown>): IssueSnapshot {
  const fields = (raw.fields ?? {}) as Record<string, unknown>;
  const project = (fields.project ?? {}) as Record<string, unknown>;
  const priority = fields.priority as { name?: string } | null | undefined;
  const attachments = Array.isArray(fields.attachment) ? fields.attachment : [];
  const rawLabels = Array.isArray(fields.labels)
    ? fields.labels.filter((l): l is string => typeof l === 'string')
    : [];

  return {
    id: String(raw.id ?? ''),
    key: String(raw.key ?? ''),
    projectKey: String(project.key ?? ''),
    updated: String(fields.updated ?? ''),
    summary: String(fields.summary ?? ''),
    description: (fields.description as AdfDoc | null | undefined) ?? null,
    labels: [...new Set(rawLabels)].sort(),
    priority: priority?.name ?? null,
    attachmentCount: attachments.length,
  };
}

export class ForgeJira implements JiraPort {
  private readonly apiClient: ForgeApiLike;
  private readonly sleepMs: (ms: number) => Promise<void>;

  constructor(options?: ForgeJiraOptions) {
    this.apiClient = options?.apiClient ?? api;
    this.sleepMs = options?.sleepMs ?? DEFAULT_SLEEP;
  }

  asUser(): JiraClient {
    return this.makeClient(false);
  }

  asApp(): JiraClient {
    return this.makeClient(true);
  }

  private makeClient(isApp: boolean): JiraClient {
    const reqFn: RequestJiraFn = isApp
      ? (url, init) => this.apiClient.asApp().requestJira(url, init)
      : (url, init) => this.apiClient.asUser().requestJira(url, init);

    const requestGetWithRetry = async (url: Route, init?: RequestInit): Promise<APIResponse> => {
      const delays = [200, 600];
      let lastRes: APIResponse | undefined;
      let lastErr: unknown;

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await reqFn(url, init);
          if (res.status === 429 || res.status >= 500) {
            lastRes = res;
            if (attempt < 2) {
              const waitMs =
                res.status === 429 ? parseRetryAfter(res) * 1000 : (delays[attempt] ?? 200);
              await this.sleepMs(waitMs);
              continue;
            }
          }
          return res;
        } catch (err) {
          lastErr = err;
          if (attempt < 2) {
            await this.sleepMs(delays[attempt] ?? 200);
            continue;
          }
        }
      }

      if (lastRes) return lastRes;
      throw lastErr instanceof Error ? lastErr : new Error('Jira request failed');
    };

    const readJsonSafe = async (res: APIResponse): Promise<unknown> => {
      try {
        return await res.json();
      } catch {
        return null;
      }
    };

    return {
      getIssue: async (key: string, fields?: FieldName[]): Promise<IssueSnapshot> => {
        const fieldList = fields
          ? Array.from(new Set([...fields, 'project', 'updated', 'attachment'])).join(',')
          : 'summary,description,labels,priority,project,updated,attachment';

        const res = await requestGetWithRetry(
          route`/rest/api/3/issue/${key}?fields=${fieldList}`
        );

        if (res.status === 404 || res.status === 403) {
          throw new RedlineError('ISSUE_NOT_FOUND');
        }
        if (res.status === 401) {
          throw new RedlineError('PERMISSION_DENIED', 'Jira consent required', {
            details: { needs: 'consent', status: 401 },
          });
        }
        if (res.status === 429) {
          const retryAfterSec = parseRetryAfter(res);
          throw new RedlineError('RATE_LIMITED', 'Jira rate limited', {
            details: { retryAfterSec, reason: 'jira' },
            retryAfterSec,
          });
        }
        if (!res.ok) {
          const body = await readJsonSafe(res);
          const messages = extractJiraMessages(body, res.statusText);
          throw new RedlineError('JIRA_WRITE_FAILED', messages[0], {
            details: { status: res.status, messages },
          });
        }
        const data = (await res.json()) as Record<string, unknown>;
        return mapJiraIssue(data);
      },

      getUpdated: async (key: string): Promise<string> => {
        const res = await requestGetWithRetry(route`/rest/api/3/issue/${key}?fields=updated`);
        if (res.status === 404 || res.status === 403) {
          throw new RedlineError('ISSUE_NOT_FOUND');
        }
        if (res.status === 429) {
          const retryAfterSec = parseRetryAfter(res);
          throw new RedlineError('RATE_LIMITED', 'Jira rate limited', {
            details: { retryAfterSec, reason: 'jira' },
            retryAfterSec,
          });
        }
        if (!res.ok) {
          const body = await readJsonSafe(res);
          const messages = extractJiraMessages(body, res.statusText);
          throw new RedlineError('JIRA_WRITE_FAILED', messages[0], {
            details: { status: res.status, messages },
          });
        }
        const data = (await res.json()) as { fields?: { updated?: string } };
        return data.fields?.updated ?? '';
      },

      putFields: async (key: string, w: FieldWrite): Promise<void> => {
        if (isApp) {
          throw new Error('SECURITY VIOLATION: putFields must never be called via asApp');
        }

        const fieldsBody: Record<string, unknown> = {};
        const updateBody: Record<string, unknown> = {};

        if ('description' in w && w.description !== undefined) {
          fieldsBody.description = w.description;
        }
        if (w.summary !== undefined) {
          fieldsBody.summary = w.summary;
        }
        if (w.priority !== undefined) {
          fieldsBody.priority = { name: w.priority };
        }

        const labelOps: Array<{ add: string } | { remove: string }> = [];
        for (const l of w.labelsAdd ?? []) labelOps.push({ add: l });
        for (const l of w.labelsRemove ?? []) labelOps.push({ remove: l });
        if (labelOps.length > 0) {
          updateBody.labels = labelOps;
        }

        const payload: Record<string, unknown> = {};
        if (Object.keys(fieldsBody).length > 0) payload.fields = fieldsBody;
        if (Object.keys(updateBody).length > 0) payload.update = updateBody;

        // PUT is NEVER retried automatically
        const res = await reqFn(route`/rest/api/3/issue/${key}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (res.ok) return;

        if (res.status === 429) {
          const retryAfterSec = parseRetryAfter(res);
          throw new RedlineError('RATE_LIMITED', 'Jira rate limited on write', {
            details: { retryAfterSec, reason: 'jira' },
            retryAfterSec,
          });
        }
        if (res.status === 403) {
          throw new RedlineError('PERMISSION_DENIED', { needs: 'edit' });
        }

        const body = await readJsonSafe(res);
        const messages = extractJiraMessages(body, res.statusText);
        throw new RedlineError('JIRA_WRITE_FAILED', messages[0], {
          details: { status: res.status, messages },
        });
      },

      getChangelogSince: async (key: string, sinceIso: string): Promise<ChangelogEntry[]> => {
        const metaRes = await requestGetWithRetry(
          route`/rest/api/3/issue/${key}/changelog?maxResults=1`
        );
        if (!metaRes.ok) {
          if (metaRes.status === 404 || metaRes.status === 403) {
            throw new RedlineError('ISSUE_NOT_FOUND');
          }
          if (metaRes.status === 429) {
            const retryAfterSec = parseRetryAfter(metaRes);
            throw new RedlineError('RATE_LIMITED', { retryAfterSec, reason: 'jira' }, { retryAfterSec });
          }
          return [];
        }

        const meta = (await metaRes.json()) as { total?: number };
        const total = meta.total ?? 0;
        if (total === 0) return [];

        const startAt = Math.max(0, total - 100);
        const pageRes = await requestGetWithRetry(
          route`/rest/api/3/issue/${key}/changelog?startAt=${startAt}&maxResults=100`
        );
        if (!pageRes.ok) return [];

        const pageData = (await pageRes.json()) as {
          values?: Array<{
            id?: string;
            created?: string;
            author?: { accountId?: string };
            items?: Array<{ field?: string; toString?: string }>;
          }>;
        };

        const sinceMs = Date.parse(sinceIso);
        const out: ChangelogEntry[] = [];
        for (const v of pageData.values ?? []) {
          const created = v.created ?? '';
          if (Date.parse(created) < sinceMs) continue;
          const fields: string[] = [];
          const toStrings: Record<string, string> = {};
          for (const item of v.items ?? []) {
            if (item.field) {
              fields.push(item.field);
              if (typeof item.toString === 'string') {
                toStrings[item.field] = item.toString;
              }
            }
          }
          out.push({
            id: String(v.id ?? ''),
            created,
            authorAccountId: v.author?.accountId ?? null,
            fields,
            toStrings,
          });
        }
        return out;
      },

      getPermissions: async (key: string): Promise<{ browse: boolean; edit: boolean }> => {
        const res = await requestGetWithRetry(
          /^\d+$/.test(key)
            ? route`/rest/api/3/mypermissions?issueId=${key}&permissions=BROWSE_PROJECTS,EDIT_ISSUES`
            : route`/rest/api/3/mypermissions?issueKey=${key}&permissions=BROWSE_PROJECTS,EDIT_ISSUES`
        );
        if (res.status === 404 || res.status === 403 || !res.ok) {
          return { browse: false, edit: false };
        }
        const data = (await res.json()) as {
          permissions?: Record<string, { havePermission?: boolean }>;
        };
        return {
          browse: Boolean(data.permissions?.BROWSE_PROJECTS?.havePermission),
          edit: Boolean(data.permissions?.EDIT_ISSUES?.havePermission),
        };
      },

      getProjectPermissions: async (
        projectKey: string
      ): Promise<{ browse: boolean; admin: boolean; create: boolean }> => {
        const res = await requestGetWithRetry(
          route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=BROWSE_PROJECTS,ADMINISTER_PROJECTS,CREATE_ISSUES`
        );
        if (res.status === 404 || res.status === 403 || !res.ok) {
          return { browse: false, admin: false, create: false };
        }
        const data = (await res.json()) as {
          permissions?: Record<string, { havePermission?: boolean }>;
        };
        return {
          browse: Boolean(data.permissions?.BROWSE_PROJECTS?.havePermission),
          admin: Boolean(data.permissions?.ADMINISTER_PROJECTS?.havePermission),
          create: Boolean(data.permissions?.CREATE_ISSUES?.havePermission),
        };
      },

      searchIssues: async (
        jql: string,
        o: { limit: number; pageToken?: string }
      ): Promise<{ issues: IssueSnapshot[]; nextPageToken?: string }> => {
        if (!/project\s*=|issuekey\s+in/i.test(jql)) {
          throw new RedlineError('INVALID_INPUT', {
            issues: [{ path: 'jql', message: 'searchIssues requires a project = or issuekey in clause' }],
          });
        }
        const res = await requestGetWithRetry(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jql,
            fields: ['summary', 'description', 'labels', 'priority', 'project', 'updated', 'attachment'],
            maxResults: o.limit,
            ...(o.pageToken ? { nextPageToken: o.pageToken } : {}),
          }),
        });

        if (res.status === 404 || res.status === 403) {
          return { issues: [] };
        }
        if (res.status === 429) {
          const retryAfterSec = parseRetryAfter(res);
          throw new RedlineError('RATE_LIMITED', { retryAfterSec, reason: 'jira' }, { retryAfterSec });
        }
        if (!res.ok) {
          return { issues: [] };
        }
        const data = (await res.json()) as {
          issues?: Array<Record<string, unknown>>;
          nextPageToken?: string;
        };
        return {
          issues: (data.issues ?? []).map(mapJiraIssue),
          ...(data.nextPageToken ? { nextPageToken: data.nextPageToken } : {}),
        };
      },

      createIssue: async (
        projectKey: string,
        i: { summary: string; description: AdfDoc; labels?: string[] }
      ): Promise<{ id: string; key: string }> => {
        if (isApp) {
          throw new Error('SECURITY VIOLATION: createIssue must never be called via asApp');
        }
        const projRes = await requestGetWithRetry(route`/rest/api/3/project/${projectKey}`);
        if (!projRes.ok) {
          const body = await readJsonSafe(projRes);
          const messages = extractJiraMessages(body, projRes.statusText);
          throw new RedlineError('JIRA_WRITE_FAILED', messages[0], {
            details: { status: projRes.status, messages },
          });
        }
        const proj = (await projRes.json()) as {
          issueTypes?: Array<{ id?: string; name?: string; subtask?: boolean }>;
        };
        const nonSubtask = (proj.issueTypes ?? []).filter((t) => !t.subtask);
        const preferred =
          nonSubtask.find((t) => t.name === 'Task') ??
          nonSubtask.find((t) => t.name === 'Bug') ??
          nonSubtask.find((t) => t.name === 'Story') ??
          nonSubtask[0];

        if (!preferred?.id) {
          throw new RedlineError('JIRA_WRITE_FAILED', 'No suitable issue type found in project', {
            details: { status: 400, messages: ['No non-subtask issue type available'] },
          });
        }

        const createRes = await reqFn(route`/rest/api/3/issue`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: {
              project: { key: projectKey },
              issuetype: { id: preferred.id },
              summary: i.summary,
              description: i.description,
              ...(i.labels ? { labels: i.labels } : {}),
            },
          }),
        });
        if (!createRes.ok) {
          if (createRes.status === 403) {
            throw new RedlineError('PERMISSION_DENIED', { needs: 'create' });
          }
          const body = await readJsonSafe(createRes);
          const messages = extractJiraMessages(body, createRes.statusText);
          throw new RedlineError('JIRA_WRITE_FAILED', messages[0], {
            details: { status: createRes.status, messages },
          });
        }
        const created = (await createRes.json()) as { id: string; key: string };
        return { id: String(created.id), key: String(created.key) };
      },

      listCreatableProjects: async (): Promise<{ key: string; name: string }[]> => {
        const res = await requestGetWithRetry(
          route`/rest/api/3/project/search?action=create&maxResults=50&orderBy=name`
        );
        if (res.status === 404 || res.status === 403 || !res.ok) {
          return [];
        }
        const data = (await res.json()) as { values?: Array<{ key?: string; name?: string }> };
        return (data.values ?? [])
          .filter((p) => Boolean(p.key))
          .map((p) => ({ key: String(p.key), name: String(p.name ?? p.key) }));
      },

      getUser: async (
        accountId: string
      ): Promise<{ accountId: string; displayName: string; kind: 'person' | 'app' | 'unknown' }> => {
        const res = await requestGetWithRetry(route`/rest/api/3/user?accountId=${accountId}`);
        if (res.status === 404 || res.status === 403 || !res.ok) {
          return { accountId, displayName: accountId, kind: 'unknown' };
        }
        const data = (await res.json()) as { displayName?: string; accountType?: string };
        const kind =
          data.accountType === 'atlassian' || data.accountType === 'customer'
            ? 'person'
            : data.accountType === 'app'
              ? 'app'
              : 'unknown';
        return {
          accountId,
          displayName: data.displayName || accountId,
          kind,
        };
      },
    };
  }
}
