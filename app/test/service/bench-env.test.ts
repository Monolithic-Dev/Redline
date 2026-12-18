import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadBenchEnv } from '../../bench/rest-jira.js';

describe('loadBenchEnv parent .env fallback', () => {
  it('falls back to ../.env only when dotenvPath is omitted and local .env is absent', () => {
    const prevCwd = process.cwd();
    const prevVars = {
      BENCH_PROJECT_KEY: process.env.BENCH_PROJECT_KEY,
      JIRA_BASE_URL: process.env.JIRA_BASE_URL,
      JIRA_EMAIL: process.env.JIRA_EMAIL,
      JIRA_API_TOKEN: process.env.JIRA_API_TOKEN,
    };

    const tempRoot = mkdtempSync(join(tmpdir(), 'redline-bench-env-'));
    const childDir = join(tempRoot, 'app');
    mkdirSync(childDir, { recursive: true });
    writeFileSync(
      join(tempRoot, '.env'),
      [
        'BENCH_PROJECT_KEY=KAN',
        'JIRA_BASE_URL=https://example.atlassian.net',
        'JIRA_EMAIL=dev@example.com',
        'JIRA_API_TOKEN=test-token-placeholder',
      ].join('\n'),
      'utf8'
    );

    try {
      delete process.env.BENCH_PROJECT_KEY;
      delete process.env.JIRA_BASE_URL;
      delete process.env.JIRA_EMAIL;
      delete process.env.JIRA_API_TOKEN;
      process.chdir(childDir);

      const loaded = loadBenchEnv();
      expect(loaded.projectKey).toBe('KAN');
      expect(loaded.baseUrl).toBe('https://example.atlassian.net');
      expect(loaded.email).toBe('dev@example.com');

      expect(() => loadBenchEnv(undefined, join(tempRoot, 'missing.env'))).toThrow();
    } finally {
      process.chdir(prevCwd);
      for (const [k, v] of Object.entries(prevVars)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
