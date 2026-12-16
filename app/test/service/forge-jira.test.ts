import { describe, expect, it } from 'vitest';
import { makeStructuredLogger } from '../../src/adapters/deps.js';
import { ForgeJira, type ForgeApiLike } from '../../src/adapters/forge-jira.js';

function fakeApiResponse(
  status: number,
  body: unknown,
  headers?: Record<string, string>
): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
  });
}

describe('ForgeJira retries, error mapping, and structured logger (E-H04, E-H05)', () => {
  it('E-H05 Jira REST failures: GET retries twice with backoff; PUT is never retried and maps 429 to RATE_LIMITED and 500 to JIRA_WRITE_FAILED', async () => {
    let getCalls = 0;
    let putCalls = 0;
    const sleeps: number[] = [];

    const mockApi: ForgeApiLike = {
      asUser: () => ({
        requestJira: async (_url, init) => {
          const method = init?.method ?? 'GET';
          if (method === 'PUT') {
            putCalls++;
            if (putCalls === 1) {
              return fakeApiResponse(429, { errorMessages: ['Throttled'] }, { 'Retry-After': '9' }) as never;
            }
            return fakeApiResponse(500, { errorMessages: ['Internal Jira error'] }) as never;
          }
          getCalls++;
          if (getCalls <= 2) {
            return fakeApiResponse(502, { errorMessages: ['Bad gateway'] }) as never;
          }
          return fakeApiResponse(200, {
            id: '10012',
            key: 'SW-12',
            fields: {
              project: { key: 'SW' },
              updated: '2026-12-01T10:00:00.000Z',
              summary: 'Recovered on third attempt',
              description: null,
              labels: [],
              priority: { name: 'Medium' },
              attachment: [],
            },
          }) as never;
        },
      }),
      asApp: () => ({
        requestJira: async () => fakeApiResponse(200, {}) as never,
      }),
    };

    const jira = new ForgeJira({
      apiClient: mockApi,
      sleepMs: async (ms) => {
        sleeps.push(ms);
      },
    });

    // GET succeeds after 2 retries (3 attempts total, 2 backoff sleeps)
    const issue = await jira.asUser().getIssue('SW-12');
    expect(issue.key).toBe('SW-12');
    expect(getCalls).toBe(3);
    expect(sleeps).toEqual([200, 600]);

    // PUT on 429 is NOT retried and maps Retry-After to RATE_LIMITED
    await expect(jira.asUser().putFields('SW-12', { summary: 'No retry' })).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSec: 9,
    });
    expect(putCalls).toBe(1);

    // PUT on 500 is NOT retried and maps to JIRA_WRITE_FAILED
    await expect(jira.asUser().putFields('SW-12', { summary: 'Still no retry' })).rejects.toMatchObject({
      code: 'JIRA_WRITE_FAILED',
    });
    expect(putCalls).toBe(2);

    // asApp write refusal check
    await expect(jira.asApp().putFields('SW-12', { summary: 'Forbidden asApp' })).rejects.toThrow(
      'SECURITY VIOLATION'
    );
  });

  it('E-H04 Log limit: makeStructuredLogger emits compact structured JSON without issue text, rationale, or user names', () => {
    const lines: string[] = [];
    const logger = makeStructuredLogger('mergeChangeset', (line) => lines.push(line));

    logger.info({
      issue: 'SW-12',
      cs: 'cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1234',
      status: 'merged',
      ms: 42,
      summary: 'SECRET_ISSUE_TITLE',
      description: 'SECRET_BODY_TEXT',
      rationale: 'SECRET_AGENT_RATIONALE',
      displayName: 'Alice Secret',
    });

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(parsed).toEqual({
      level: 'info',
      op: 'mergeChangeset',
      issue: 'SW-12',
      cs: 'cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1234',
      status: 'merged',
      ms: 42,
    });
    expect(lines[0]).not.toContain('SECRET_');
    expect(lines[0]).not.toContain('Alice Secret');
  });
});
