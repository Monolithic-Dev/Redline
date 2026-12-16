import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { adfToNaiveMarkdown, naiveRoundTrip } from '../src/core/adf/naive.js';
import type { JiraPort } from '../src/core/ports.js';
import type { AdfDoc } from '../src/core/types.js';
import {
  buildBenchCorpus,
  checkUntouchedByteIdentical,
  CONTROL_DONE_LABEL,
  countAllBenchNodes,
  diffBenchNodeCounts,
  type BenchIssueSpec,
  type BenchNodeCounts,
} from './edits.js';
import { loadBenchEnv, RestJira } from './rest-jira.js';
import type { SeedManifest } from './seed.js';

export interface BenchIssueResult {
  index: number;
  issueKey: string;
  docKind: string;
  beforeCounts: BenchNodeCounts;
  afterCounts: BenchNodeCounts;
  lost: Partial<Record<keyof BenchNodeCounts, number>>;
  lostAny: boolean;
  untouchedByteIdentical: boolean;
  ok: boolean;
  error?: string;
}

export interface ControlRunOutput {
  date: string;
  projectKey: string;
  total: number;
  lostIssues: number;
  results: BenchIssueResult[];
}

export { adfToNaiveMarkdown };

export async function runControlOnIssue(
  jira: JiraPort,
  issueKey: string,
  spec: BenchIssueSpec
): Promise<BenchIssueResult> {
  const client = jira.asUser();
  const beforeIssue = await client.getIssue(issueKey);
  const beforeDoc = beforeIssue.description ?? { type: 'doc', version: 1, content: [] };
  const beforeCounts = countAllBenchNodes(beforeDoc);

  try {
    const nextDoc = naiveRoundTrip(beforeDoc, spec.ops);

    await client.putFields(issueKey, {
      description: nextDoc,
      labelsAdd: [CONTROL_DONE_LABEL],
    });

    const afterIssue = await client.getIssue(issueKey);
    const afterDoc = afterIssue.description ?? { type: 'doc', version: 1, content: [] };
    const afterCounts = countAllBenchNodes(afterDoc);
    const lost = diffBenchNodeCounts(beforeCounts, afterCounts);
    const untouchedByteIdentical = checkUntouchedByteIdentical(beforeDoc, afterDoc, spec.ops);
    const lostAny = Object.keys(lost).length > 0 || !untouchedByteIdentical;

    return {
      index: spec.index,
      issueKey,
      docKind: spec.docKind,
      beforeCounts,
      afterCounts,
      lost,
      lostAny,
      untouchedByteIdentical,
      ok: true,
    };
  } catch (err) {
    return {
      index: spec.index,
      issueKey,
      docKind: spec.docKind,
      beforeCounts,
      afterCounts: beforeCounts,
      lost: {},
      lostAny: false,
      untouchedByteIdentical: false,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function loadLatestSeedManifest(resultsDir: string, explicitPath?: string): SeedManifest {
  if (explicitPath) {
    return JSON.parse(readFileSync(explicitPath, 'utf8')) as SeedManifest;
  }
  if (!existsSync(resultsDir)) {
    throw new Error(`Results directory not found: ${resultsDir}`);
  }
  const seedFiles = readdirSync(resultsDir)
    .filter((f) => /^seed-.*\.json$/.test(f))
    .sort()
    .reverse();
  if (!seedFiles[0]) {
    throw new Error('No seed-*.json manifest found. Run `npm run bench:seed` first.');
  }
  return JSON.parse(readFileSync(resolve(resultsDir, seedFiles[0]), 'utf8')) as SeedManifest;
}

export async function runControlSuite(options: {
  jira: JiraPort;
  seedManifest: SeedManifest;
  pauseMs?: number;
  resultsDir?: string;
  now?: Date;
}): Promise<ControlRunOutput> {
  const specs = buildBenchCorpus(options.seedManifest.count);
  const pauseMs = options.pauseMs ?? 150;
  const now = options.now ?? new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const results: BenchIssueResult[] = [];

  for (const entry of options.seedManifest.issues) {
    const spec = specs.find((s) => s.index === entry.index);
    if (!spec) continue;
    const r = await runControlOnIssue(options.jira, entry.key, spec);
    results.push(r);
    if (pauseMs > 0) await new Promise((res) => setTimeout(res, pauseMs));
  }

  const lostIssues = results.filter((r) => r.lostAny).length;
  const output: ControlRunOutput = {
    date: now.toISOString(),
    projectKey: options.seedManifest.projectKey,
    total: results.length,
    lostIssues,
    results,
  };

  if (options.resultsDir) {
    mkdirSync(options.resultsDir, { recursive: true });
    writeFileSync(
      resolve(options.resultsDir, `control-${dateStr}.json`),
      `${JSON.stringify(output, null, 2)}\n`,
      'utf8'
    );
  }

  return output;
}

async function main() {
  const args = process.argv.slice(2);
  const seedIdx = args.indexOf('--seed-file');
  const seedFile = seedIdx >= 0 ? args[seedIdx + 1] : undefined;

  const env = loadBenchEnv();
  const jira = new RestJira({
    baseUrl: env.baseUrl,
    email: env.email,
    apiToken: env.apiToken,
    projectKey: env.projectKey,
  });

  const resultsDir = resolve(process.cwd(), 'bench/results');
  const seedManifest = loadLatestSeedManifest(resultsDir, seedFile);
  const out = await runControlSuite({ jira, seedManifest, resultsDir });

  console.info(
    JSON.stringify({
      op: 'bench:control',
      projectKey: out.projectKey,
      total: out.total,
      lostIssues: out.lostIssues,
    })
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
