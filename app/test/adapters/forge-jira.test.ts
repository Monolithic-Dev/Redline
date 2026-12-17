import { describe, expect, it } from 'vitest';
import { ForgeJira, type ForgeApiLike } from '../../src/adapters/forge-jira.js';
import { makeStructuredLogger } from '../../src/adapters/deps.js';

function fakeResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 400 ? 'Bad Request' : status === 429 ? 'Too Many Requests' : 'OK',
    headers: {
      get: (k: string) => headers[k] ?? headers[k.toLowerCase()] ?? null,
      has: () => false,
      set: () => {},
      append: () => {},
      delete: () => {},
      forEach: () => {},
    },
    json: async () => body,
    text: async () => JSON.stringify(body),
    arrayBuffer: async () => new ArrayBuffer(0),
  };
}

describe('ForgeJira adapter and deps logger (T-B06)', () => {
  it('forge-jira: a 404 and a 403 on getIssue both give ISSUE_NOT_FOUND', async () => {
    let code = 404;
    const mockApi: ForgeApiLike = {
      asUser: () => ({
        requestJira: async () => fakeResponse(code, { errorMessages: ['Nope'] }),
      }),
      asApp: () => ({
        requestJira: async () => fakeResponse(404, {}),
      }),
    };

    const jira = new ForgeJira({ apiClient: mockApi, sleepMs: async () => {} });
    await expect(jira.asUser().getIssue('SW-12')).rejects.toMatchObject({
      code: 'ISSUE_NOT_FOUND',
    });

    code = 403;
    await expect(jira.asUser().getIssue('SW-12')).rejects.toMatchObject({
      code: 'ISSUE_NOT_FOUND',
    });
  });

  it('forge-jira: a 429 on a GET is retried twice and then gives RATE_LIMITED with reason jira', async () => {
    let calls = 0;
    const mockApi: ForgeApiLike = {
      asUser: () => ({
        requestJira: async () => {
          calls++;
          return fakeResponse(429, {}, { 'Retry-After': '7' });
        },
      }),
      asApp: () => ({
        requestJira: async () => fakeResponse(404, {}),
      }),
    };

    const jira = new ForgeJira({ apiClient: mockApi, sleepMs: async () => {} });
    await expect(jira.asUser().getIssue('SW-12')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      details: { reason: 'jira', retryAfterSec: 7 },
    });
    expect(calls).toBe(3);
  });

  it('forge-jira: a PUT is never retried', async () => {
    let calls = 0;
    const mockApi: ForgeApiLike = {
      asUser: () => ({
        requestJira: async () => {
          calls++;
          return fakeResponse(429, {}, { 'Retry-After': '3' });
        },
      }),
      asApp: () => ({
        requestJira: async () => fakeResponse(404, {}),
      }),
    };

    const jira = new ForgeJira({ apiClient: mockApi, sleepMs: async () => {} });
    await expect(jira.asUser().putFields('SW-12', { summary: 'Test' })).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(calls).toBe(1);
  });

  it("forge-jira: a 400 on putFields gives JIRA_WRITE_FAILED with Jira's messages and no stack", async () => {
    const mockApi: ForgeApiLike = {
      asUser: () => ({
        requestJira: async () =>
          fakeResponse(400, {
            errorMessages: ['Field description is not on the edit screen'],
            errors: { summary: 'Summary is required' },
          }),
      }),
      asApp: () => ({
        requestJira: async () => fakeResponse(404, {}),
      }),
    };

    const jira = new ForgeJira({ apiClient: mockApi, sleepMs: async () => {} });
    await expect(
      jira.asUser().putFields('SW-12', { summary: 'X' })
    ).rejects.toMatchObject({
      code: 'JIRA_WRITE_FAILED',
      details: {
        status: 400,
        messages: ['Field description is not on the edit screen', 'summary: Summary is required'],
      },
    });
  });

  it('forge-jira: putFields never sends fields.labels together with update.labels', async () => {
    let sentBody: Record<string, unknown> = {};
    const mockApi: ForgeApiLike = {
      asUser: () => ({
        requestJira: async (_url, init) => {
          sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          return fakeResponse(204, null);
        },
      }),
      asApp: () => ({
        requestJira: async () => fakeResponse(204, null),
      }),
    };

    const jira = new ForgeJira({ apiClient: mockApi, sleepMs: async () => {} });
    await jira.asUser().putFields('SW-12', {
      summary: 'New',
      labelsAdd: ['a'],
      labelsRemove: ['b'],
    });

    const fields = (sentBody.fields ?? {}) as Record<string, unknown>;
    const update = (sentBody.update ?? {}) as Record<string, unknown>;
    expect(fields.labels).toBeUndefined();
    expect(update.labels).toEqual([{ add: 'a' }, { remove: 'b' }]);
  });

  it('forge-jira: every searchIssues query carries a project or issuekey clause', async () => {
    const mockApi: ForgeApiLike = {
      asUser: () => ({
        requestJira: async () => fakeResponse(200, { issues: [] }),
      }),
      asApp: () => ({
        requestJira: async () => fakeResponse(200, { issues: [] }),
      }),
    };

    const jira = new ForgeJira({ apiClient: mockApi, sleepMs: async () => {} });
    await expect(
      jira.asUser().searchIssues('status = Open ORDER BY created DESC', { limit: 10 })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await expect(
      jira.asUser().searchIssues('project = SW ORDER BY created DESC', { limit: 10 })
    ).resolves.toEqual({ issues: [] });
  });

  it('deps: the logger line contains no issue text', () => {
    const lines: string[] = [];
    const log = makeStructuredLogger('mergeChangeset', (l) => lines.push(l));

    log.info({
      op: 'mergeChangeset',
      issue: 'SW-12',
      cs: 'cs_10012_01JH',
      status: 'merged',
      ms: 42,
      rationale: 'CONFIDENTIAL_RATIONALE',
      description: 'SECRET_ISSUE_TEXT',
      proposedText: 'SECRET_PROPOSED_TEXT',
    });

    expect(lines.length).toBe(1);
    const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(parsed.op).toBe('mergeChangeset');
    expect(parsed.issue).toBe('SW-12');
    expect(lines[0]).not.toContain('CONFIDENTIAL_RATIONALE');
    expect(lines[0]).not.toContain('SECRET_ISSUE_TEXT');
    expect(lines[0]).not.toContain('SECRET_PROPOSED_TEXT');
  });

  it('forge-jira: getPermissions passes issueId for numeric IDs and issueKey for issue keys', async () => {
    const requestedUrls: string[] = [];
    const mockApi: ForgeApiLike = {
      asUser: () => ({
        requestJira: async (url) => {
          requestedUrls.push(String((url as { value?: string }).value ?? url));
          return fakeResponse(200, {
            permissions: {
              BROWSE_PROJECTS: { havePermission: true },
              EDIT_ISSUES: { havePermission: true },
            },
          });
        },
      }),
      asApp: () => ({
        requestJira: async () => fakeResponse(404, {}),
      }),
    };

    const jira = new ForgeJira({ apiClient: mockApi, sleepMs: async () => {} });
    await expect(jira.asUser().getPermissions('10000')).resolves.toEqual({ browse: true, edit: true });
    await expect(jira.asUser().getPermissions('KAN-1')).resolves.toEqual({ browse: true, edit: true });

    expect(requestedUrls[0]).toContain('/rest/api/3/mypermissions?issueId=10000');
    expect(requestedUrls[1]).toContain('/rest/api/3/mypermissions?issueKey=KAN-1');
  });
});
