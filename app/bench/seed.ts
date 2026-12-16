import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { RedlineError } from '../src/core/errors.js';
import { BENCH_LABEL, buildBenchCorpus } from './edits.js';
import { loadBenchEnv, RestJira } from './rest-jira.js';

export interface SeededIssueRecord {
  index: number;
  key: string;
  id: string;
  docKind: string;
  fixtureFile: string;
}

export interface SeedManifest {
  date: string;
  projectKey: string;
  count: number;
  issues: SeededIssueRecord[];
}

export async function runSeed(options: {
  jira: RestJira;
  projectKey: string;
  reseed?: boolean;
  count?: number;
  pauseMs?: number;
  resultsDir?: string;
  now?: Date;
}): Promise<SeedManifest> {
  const count = options.count ?? 30;
  const pauseMs = options.pauseMs ?? 150;
  const now = options.now ?? new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const client = options.jira.asUser();

  const existing: Array<{ id: string; key: string }> = [];
  let pageToken: string | undefined;
  do {
    const page = await client.searchIssues(
      `project = "${options.projectKey}" AND labels = "${BENCH_LABEL}" ORDER BY created ASC`,
      { limit: 50, pageToken }
    );
    for (const iss of page.issues) {
      existing.push({ id: iss.id, key: iss.key });
    }
    pageToken = page.nextPageToken;
  } while (pageToken);

  if (existing.length > 0 && !options.reseed) {
    throw new RedlineError(
      'INVALID_INPUT',
      `Found ${existing.length} existing '${BENCH_LABEL}' issues in ${options.projectKey}. Re-run with --reseed to delete them before seeding ${count} issues.`,
      {
        details: {
          issues: [
            {
              path: 'reseed',
              message: `Refusing to create > 30 ${BENCH_LABEL} issues without --reseed`,
            },
          ],
        },
      }
    );
  }

  if (existing.length > 0 && options.reseed) {
    for (const old of existing) {
      await options.jira.deleteIssue(old.key);
      if (pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
    }
  }

  const corpus = buildBenchCorpus(count);
  const createdIssues: SeededIssueRecord[] = [];
  for (const spec of corpus) {
    const created = await client.createIssue(options.projectKey, {
      summary: spec.summary,
      description: spec.doc,
      labels: [BENCH_LABEL],
    });
    createdIssues.push({
      index: spec.index,
      key: created.key,
      id: created.id,
      docKind: spec.docKind,
      fixtureFile: spec.fixtureFile,
    });
    if (pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
  }

  const manifest: SeedManifest = {
    date: now.toISOString(),
    projectKey: options.projectKey,
    count: createdIssues.length,
    issues: createdIssues,
  };

  if (options.resultsDir) {
    mkdirSync(options.resultsDir, { recursive: true });
    const outFile = resolve(options.resultsDir, `seed-${dateStr}.json`);
    writeFileSync(outFile, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  return manifest;
}

async function main() {
  const args = process.argv.slice(2);
  const reseed = args.includes('--reseed');
  const countIdx = args.indexOf('--count');
  const count = countIdx >= 0 ? Number.parseInt(args[countIdx + 1] ?? '30', 10) : 30;

  const env = loadBenchEnv();
  const jira = new RestJira({
    baseUrl: env.baseUrl,
    email: env.email,
    apiToken: env.apiToken,
    projectKey: env.projectKey,
  });

  const resultsDir = resolve(process.cwd(), 'bench/results');
  const manifest = await runSeed({
    jira,
    projectKey: env.projectKey,
    reseed,
    count,
    resultsDir,
  });

  console.info(
    JSON.stringify({
      op: 'bench:seed',
      projectKey: manifest.projectKey,
      seeded: manifest.count,
      date: manifest.date,
    })
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
