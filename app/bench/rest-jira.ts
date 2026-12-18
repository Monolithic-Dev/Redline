import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { RedlineError } from '../src/core/errors.js';
import type {
  ChangelogEntry,
  FieldWrite,
  IssueSnapshot,
  JiraClient,
  JiraPort,
} from '../src/core/ports.js';
import type { AdfDoc, FieldName } from '../src/core/types.js';

export interface BenchEnv {
  baseUrl: string;
  email: string;
  apiToken: string;
  projectKey: string;
  siteType: string;
  secondEmail?: string;
  secondApiToken?: string;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface RestJiraLogger {
  info(entry: { op: string; method: string; path: string; status: number }): void;
  error(entry: { op: string; method: string; path: string; status: number }): void;
}

export interface RestJiraOptions {
  baseUrl: string;
  email: string;
  apiToken: string;
  projectKey: string;
  fetchFn?: FetchLike;
  sleepMs?: (ms: number) => Promise<void>;
  logger?: RestJiraLogger;
  maxGetRetries?: number;
}

const DEFAULT_SLEEP = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function parseDotEnv(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

export function loadBenchEnv(
  envOverride?: Record<string, string | undefined>,
  dotenvPath?: string
): BenchEnv {
  const localEnv = resolve(process.cwd(), '.env');
  const parentEnv = resolve(process.cwd(), '..', '.env');
  const resolvedPath = dotenvPath ?? (existsSync(localEnv) ? localEnv : existsSync(parentEnv) ? parentEnv : localEnv);

  let fileVars: Record<string, string> = {};
  if (existsSync(resolvedPath)) {
    fileVars = parseDotEnv(readFileSync(resolvedPath, 'utf8'));
  }

  const getVar = (name: string): string => {
    const fromOverride = envOverride?.[name];
    if (fromOverride !== undefined) return fromOverride.trim();
    const fromProcess = process.env[name];
    if (fromProcess !== undefined) return fromProcess.trim();
    return (fileVars[name] ?? '').trim();
  };

  const projectKey = getVar('BENCH_PROJECT_KEY');
  if (!projectKey) {
    throw new RedlineError('INVALID_INPUT', 'BENCH_PROJECT_KEY must be set', {
      details: { issues: [{ path: 'BENCH_PROJECT_KEY', message: 'BENCH_PROJECT_KEY is empty or missing' }] },
    });
  }

  const baseUrl = getVar('JIRA_BASE_URL').replace(/\/+$/, '');
  const email = getVar('JIRA_EMAIL');
  const apiToken = getVar('JIRA_API_TOKEN');

  if (!baseUrl || !email || !apiToken) {
    throw new RedlineError(
      'INVALID_INPUT',
      'JIRA_BASE_URL, JIRA_EMAIL, and JIRA_API_TOKEN must be set',
      {
        details: {
          issues: [
            ...(!baseUrl ? [{ path: 'JIRA_BASE_URL', message: 'JIRA_BASE_URL is required' }] : []),
            ...(!email ? [{ path: 'JIRA_EMAIL', message: 'JIRA_EMAIL is required' }] : []),
            ...(!apiToken ? [{ path: 'JIRA_API_TOKEN', message: 'JIRA_API_TOKEN is required' }] : []),
          ],
        },
      }
    );
  }

  const secondEmail = getVar('BENCH_SECOND_EMAIL') || undefined;
  const secondApiToken = getVar('BENCH_SECOND_API_TOKEN') || undefined;
  const siteType = getVar('BENCH_SITE_TYPE') || 'Jira Cloud Free/Standard';

  return {
    baseUrl,
    email,
    apiToken,
    projectKey,
    siteType,
    secondEmail,
    secondApiToken,
  };
}

function parseRetryAfter(res: Response): number {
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

async function readJsonSafe(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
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

export class RestJira implements JiraPort {
  private readonly baseUrl: string;
  private readonly projectKey: string;
  private readonly authHeader: string;
  private readonly fetchFn: FetchLike;
  private readonly sleepMs: (ms: number) => Promise<void>;
  private readonly logger?: RestJiraLogger;
  private readonly maxGetRetries: number;
  private readonly client: JiraClient;

  constructor(options: RestJiraOptions) {
    const projectKey = options.projectKey?.trim() ?? '';
    if (!projectKey) {
      throw new RedlineError('INVALID_INPUT', 'BENCH_PROJECT_KEY cannot be empty', {
        details: { issues: [{ path: 'BENCH_PROJECT_KEY', message: 'BENCH_PROJECT_KEY cannot be empty' }] },
      });
    }
    const baseUrl = (options.baseUrl ?? '').trim().replace(/\/+$/, '');
    const email = (options.email ?? '').trim();
    const apiToken = (options.apiToken ?? '').trim();
    if (!baseUrl || !email || !apiToken) {
      throw new RedlineError('INVALID_INPUT', 'Jira REST credentials are required', {
        details: { issues: [{ path: 'credentials', message: 'baseUrl, email, and apiToken are required' }] },
      });
    }

    this.baseUrl = baseUrl;
    this.projectKey = projectKey;
    this.authHeader = `Basic ${Buffer.from(`${email}:${apiToken}`).toString('base64')}`;
    this.fetchFn = options.fetchFn ?? ((url, init) => fetch(url, init));
    this.sleepMs = options.sleepMs ?? DEFAULT_SLEEP;
    this.logger = options.logger;
    this.maxGetRetries = options.maxGetRetries ?? 2;
    this.client = this.buildClient();
  }

  getProjectKey(): string {
    return this.projectKey;
  }

  asUser(): JiraClient {
    return this.client;
  }

  asApp(): JiraClient {
    return this.client;
  }

  async deleteIssue(key: string): Promise<void> {
    const path = `/rest/api/3/issue/${encodeURIComponent(key)}`;
    const res = await this.rawFetch('deleteIssue', path, { method: 'DELETE' });
    if (res.status === 404) return;
    if (res.status === 429) {
      const retryAfterSec = parseRetryAfter(res);
      throw new RedlineError('RATE_LIMITED', 'Jira rate limited on delete', {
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
  }

  private async rawFetch(op: string, path: string, init?: RequestInit): Promise<Response> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      Authorization: this.authHeader,
      Accept: 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    const res = await this.fetchFn(url, { ...init, headers });
    const safePath = path.split('?')[0] ?? path;
    if (res.ok) {
      this.logger?.info({ op, method: init?.method ?? 'GET', path: safePath, status: res.status });
    } else {
      this.logger?.error({ op, method: init?.method ?? 'GET', path: safePath, status: res.status });
    }
    return res;
  }

  private async requestWithRetry(op: string, path: string, init?: RequestInit): Promise<Response> {
    let lastRes: Response | undefined;
    for (let attempt = 0; attempt <= this.maxGetRetries; attempt++) {
      const res = await this.rawFetch(op, path, init);
      lastRes = res;
      if (res.status === 429) {
        if (attempt < this.maxGetRetries) {
          const waitSec = Math.min(parseRetryAfter(res), 10);
          await this.sleepMs(waitSec * 1000);
          continue;
        }
        const retryAfterSec = parseRetryAfter(res);
        throw new RedlineError('RATE_LIMITED', 'Jira rate limited', {
          details: { retryAfterSec, reason: 'jira' },
          retryAfterSec,
        });
      }
      if (res.status >= 500 && attempt < this.maxGetRetries) {
        await this.sleepMs(300 * (attempt + 1));
        continue;
      }
      return res;
    }
    return lastRes!;
  }

  private buildClient(): JiraClient {
    return {
      getIssue: async (key: string, fields?: FieldName[]): Promise<IssueSnapshot> => {
        const requested = fields ?? ['summary', 'description', 'labels', 'priority'];
        const all = new Set<string>([...requested, 'updated', 'project', 'attachment']);
        const query = Array.from(all).join(',');
        const res = await this.requestWithRetry(
          'getIssue',
          `/rest/api/3/issue/${encodeURIComponent(key)}?fields=${encodeURIComponent(query)}`
        );
        if (res.status === 404 || res.status === 403) {
          throw new RedlineError('ISSUE_NOT_FOUND');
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
        const res = await this.requestWithRetry(
          'getUpdated',
          `/rest/api/3/issue/${encodeURIComponent(key)}?fields=updated`
        );
        if (res.status === 404 || res.status === 403) {
          throw new RedlineError('ISSUE_NOT_FOUND');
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

        // Writes NEVER retry automatically
        const res = await this.rawFetch('putFields', `/rest/api/3/issue/${encodeURIComponent(key)}`, {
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
        if (res.status === 404) {
          throw new RedlineError('ISSUE_NOT_FOUND');
        }

        const body = await readJsonSafe(res);
        const messages = extractJiraMessages(body, res.statusText);
        throw new RedlineError('JIRA_WRITE_FAILED', messages[0], {
          details: { status: res.status, messages },
        });
      },

      getChangelogSince: async (key: string, sinceIso: string): Promise<ChangelogEntry[]> => {
        const metaRes = await this.requestWithRetry(
          'getChangelogMeta',
          `/rest/api/3/issue/${encodeURIComponent(key)}/changelog?maxResults=1`
        );
        if (!metaRes.ok) {
          if (metaRes.status === 404 || metaRes.status === 403) {
            throw new RedlineError('ISSUE_NOT_FOUND');
          }
          return [];
        }
        const meta = (await metaRes.json()) as { total?: number };
        const total = meta.total ?? 0;
        if (total === 0) return [];

        const startAt = Math.max(0, total - 100);
        const pageRes = await this.requestWithRetry(
          'getChangelogPage',
          `/rest/api/3/issue/${encodeURIComponent(key)}/changelog?startAt=${startAt}&maxResults=100`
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
        const param = /^\d+$/.test(key) ? 'issueId' : 'issueKey';
        const res = await this.requestWithRetry(
          'getPermissions',
          `/rest/api/3/mypermissions?${param}=${encodeURIComponent(key)}&permissions=BROWSE_PROJECTS,EDIT_ISSUES`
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
        const res = await this.requestWithRetry(
          'getProjectPermissions',
          `/rest/api/3/mypermissions?projectKey=${encodeURIComponent(projectKey)}&permissions=BROWSE_PROJECTS,ADMINISTER_PROJECTS,CREATE_ISSUES`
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
          throw new RedlineError('INVALID_INPUT', 'searchIssues requires a project or issuekey filter', {
            details: { issues: [{ path: 'jql', message: 'searchIssues requires a project = or issuekey in clause' }] },
          });
        }
        const res = await this.requestWithRetry('searchIssues', '/rest/api/3/search/jql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jql,
            fields: ['summary', 'description', 'labels', 'priority', 'project', 'updated', 'attachment'],
            maxResults: o.limit,
            ...(o.pageToken ? { nextPageToken: o.pageToken } : {}),
          }),
        });
        if (res.status === 404 || res.status === 403 || !res.ok) {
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
        const projRes = await this.requestWithRetry(
          'getProjectMeta',
          `/rest/api/3/project/${encodeURIComponent(projectKey)}`
        );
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

        const createRes = await this.rawFetch('createIssue', '/rest/api/3/issue', {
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
          if (createRes.status === 429) {
            const retryAfterSec = parseRetryAfter(createRes);
            throw new RedlineError('RATE_LIMITED', 'Jira rate limited on create', {
              details: { retryAfterSec, reason: 'jira' },
              retryAfterSec,
            });
          }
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
        const res = await this.requestWithRetry(
          'listCreatableProjects',
          '/rest/api/3/project/search?action=create&maxResults=50&orderBy=name'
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
        const res = await this.requestWithRetry(
          'getUser',
          `/rest/api/3/user?accountId=${encodeURIComponent(accountId)}`
        );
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
