import { describe, expect, it } from 'vitest';
import { buildBenchCorpus, CONTROL_DONE_LABEL } from '../../bench/edits.js';
import { buildBenchmarkReport } from '../../bench/report.js';
import { loadBenchEnv, RestJira, type FetchLike } from '../../bench/rest-jira.js';
import { runControlOnIssue } from '../../bench/run-control.js';
import { makeBenchDeps, runRedlineOnIssue } from '../../bench/run-redline.js';
import { RedlineError } from '../../src/core/errors.js';
import { actorOf, issueWith, makeTestEnv } from '../support/builders.js';

function jsonResponse(status: number, body: unknown, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
  });
}

describe('benchmark port and offline runner checks (T-E06)', () => {
  it('bench-port: RestJira reads, writes and maps a 429 to RATE_LIMITED without logging issue text', async () => {
    const logged: Array<Record<string, unknown>> = [];
    let lastMethod = '';
    let lastBody = '';
    let return429OnPut = false;

    const fakeFetch: FetchLike = async (url, init) => {
      lastMethod = init?.method ?? 'GET';
      lastBody = typeof init?.body === 'string' ? init.body : '';

      if (lastMethod === 'PUT' && return429OnPut) {
        return jsonResponse(429, { errorMessages: ['Rate limit'] }, { 'Retry-After': '7' });
      }
      if (lastMethod === 'PUT') {
        return new Response(null, { status: 204 });
      }
      if (url.includes('/rest/api/3/issue/BENCH-1')) {
        return jsonResponse(200, {
          id: '50001',
          key: 'BENCH-1',
          fields: {
            project: { key: 'BENCH' },
            updated: '2026-12-10T10:00:00.000Z',
            summary: 'TOP_SECRET_SUMMARY_TEXT',
            description: {
              type: 'doc',
              version: 1,
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'CONFIDENTIAL_ISSUE_BODY' }] }],
            },
            labels: ['redline-bench'],
            priority: { name: 'Medium' },
            attachment: [],
          },
        });
      }
      return jsonResponse(404, { errorMessages: ['Not found'] });
    };

    const jira = new RestJira({
      baseUrl: 'https://example.atlassian.net/',
      email: 'bench@example.com',
      apiToken: 'super-secret-api-token-12345',
      projectKey: 'BENCH',
      fetchFn: fakeFetch,
      sleepMs: async () => undefined,
      maxGetRetries: 0,
      logger: {
        info: (e) => logged.push(e),
        error: (e) => logged.push(e),
      },
    });

    const issue = await jira.asUser().getIssue('BENCH-1');
    expect(issue.key).toBe('BENCH-1');
    expect(issue.summary).toBe('TOP_SECRET_SUMMARY_TEXT');

    await jira.asUser().putFields('BENCH-1', { summary: 'Updated summary' });
    expect(lastMethod).toBe('PUT');
    expect(lastBody).toContain('Updated summary');

    return429OnPut = true;
    await expect(jira.asUser().putFields('BENCH-1', { summary: 'Trigger 429' })).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSec: 7,
    });

    // Verify neither credentials nor issue text ever appeared in logged events
    const serializedLogs = JSON.stringify(logged);
    expect(serializedLogs).not.toContain('super-secret-api-token-12345');
    expect(serializedLogs).not.toContain('TOP_SECRET_SUMMARY_TEXT');
    expect(serializedLogs).not.toContain('CONFIDENTIAL_ISSUE_BODY');
  });

  it('bench-port: the bench refuses an empty BENCH_PROJECT_KEY and an issue already used by the control', async () => {
    expect(() =>
      loadBenchEnv(
        {
          BENCH_PROJECT_KEY: '',
          JIRA_BASE_URL: 'https://example.atlassian.net',
          JIRA_EMAIL: 'bench@example.com',
          JIRA_API_TOKEN: 'tok',
        },
        '/nonexistent-dotenv-file'
      )
    ).toThrowError(RedlineError);

    expect(() =>
      new RestJira({
        baseUrl: 'https://example.atlassian.net',
        email: 'bench@example.com',
        apiToken: 'tok',
        projectKey: '   ',
      })
    ).toThrowError(RedlineError);

    const env = makeTestEnv();
    const corpus = buildBenchCorpus(1);
    const spec = corpus[0]!;
    env.jira.seedIssue(
      issueWith({
        key: 'BENCH-9',
        id: '90009',
        projectKey: 'SW',
        doc: spec.doc,
        labels: ['redline-bench', CONTROL_DONE_LABEL],
      })
    );

    const deps = makeBenchDeps(env.jira);
    await expect(
      runRedlineOnIssue(deps, actorOf('user-1'), 'BENCH-9', spec)
    ).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });

  it('bench-port: the report paragraph has no FILL marker left and every number comes from the result files', () => {
    const corpus = buildBenchCorpus(30);
    expect(corpus).toHaveLength(30);

    const report = buildBenchmarkReport({
      date: '2026-12-16T09:00:00.000Z',
      siteType: 'Jira Cloud Free',
      commitHash: 'abc1234',
      nodeVersion: 'v22.0.0',
      control: {
        date: '2026-12-16T08:00:00.000Z',
        projectKey: 'BENCH',
        total: 30,
        lostIssues: 24,
        results: [],
      },
      redline: {
        date: '2026-12-16T08:30:00.000Z',
        projectKey: 'BENCH',
        total: 30,
        lostIssues: 0,
        results: [],
      },
      interleave: {
        date: '2026-12-16T08:50:00.000Z',
        projectKey: 'BENCH',
        runs: 30,
        caughtBeforeWrite: 19,
        flaggedAfterWrite: 9,
        undetected: 2,
        records: [],
      },
    });

    expect(report.paragraph).not.toContain('FILL');
    expect(report.markdown).not.toContain('FILL');
    expect(report.paragraph).toContain('on 30 synthetic issues');
    expect(report.paragraph).toContain('Redline, 0 issues lost');
    expect(report.paragraph).toContain('24 did');
    expect(report.paragraph).toContain('In 30 real-site runs');
    expect(report.paragraph).toContain('19 were caught before the write, 9 were flagged after it, and 2 went undetected.');
    expect(report.header.commitHash).toBe('abc1234');
    expect(report.header.nodeVersion).toBe('v22.0.0');
  });

  it('bench-port: Redline preserves all non-target nodes across all 30 specs while naive control loses non-Markdown nodes', async () => {
    const env = makeTestEnv();
    const corpus = buildBenchCorpus(30);
    let controlLostCount = 0;
    let redlineLostCount = 0;

    for (const spec of corpus) {
      const redKey = `SW-${100 + spec.index}`;
      env.jira.seedIssue(
        issueWith({
          key: redKey,
          id: `${10000 + spec.index}`,
          projectKey: 'SW',
          doc: spec.doc,
          labels: ['redline-bench'],
        })
      );
      const rRes = await runRedlineOnIssue(makeBenchDeps(env.jira), actorOf('user-1'), redKey, spec);
      expect(rRes.ok).toBe(true);
      if (rRes.lostAny) redlineLostCount++;

      const ctrlKey = `SW-${200 + spec.index}`;
      env.jira.seedIssue(
        issueWith({
          key: ctrlKey,
          id: `${20000 + spec.index}`,
          projectKey: 'SW',
          doc: spec.doc,
          labels: ['redline-bench'],
        })
      );
      const cRes = await runControlOnIssue(env.jira, ctrlKey, spec);
      expect(cRes.ok).toBe(true);
      if (cRes.lostAny) controlLostCount++;
    }

    expect(redlineLostCount).toBe(0);
    expect(controlLostCount).toBeGreaterThan(0);
  });
});
