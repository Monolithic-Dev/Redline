import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SystemClock } from '../src/adapters/system-clock.js';
import { UlidIdGen } from '../src/adapters/ulid-ids.js';
import { RedlineError } from '../src/core/errors.js';
import { FEATURES } from '../src/core/features.js';
import { keys } from '../src/core/keys.js';
import type { Deps, JiraPort, Logger } from '../src/core/ports.js';
import { merge } from '../src/core/service/merge.js';
import { propose } from '../src/core/service/propose.js';
import { view } from '../src/core/service/view.js';
import type { Actor, Changeset } from '../src/core/types.js';
import { MemoryStore } from '../test/support/memory-store.js';
import {
  buildBenchCorpus,
  checkUntouchedByteIdentical,
  CONTROL_DONE_LABEL,
  countAllBenchNodes,
  diffBenchNodeCounts,
  type BenchIssueSpec,
} from './edits.js';
import { loadBenchEnv, RestJira } from './rest-jira.js';
import { loadLatestSeedManifest, type BenchIssueResult } from './run-control.js';
import type { SeedManifest } from './seed.js';

export type InterleaveOutcome = 'caught-before-write' | 'flagged-after-write' | 'undetected';

export interface InterleaveRunRecord {
  run: number;
  issueKey: string;
  offsetMs: number;
  outcome: InterleaveOutcome;
  mergeStatus: 'merged' | 'error';
  errorCode?: string;
}

export interface RedlineRunOutput {
  date: string;
  projectKey: string;
  total: number;
  lostIssues: number;
  results: BenchIssueResult[];
}

export interface InterleaveOutput {
  date: string;
  projectKey: string;
  runs: number;
  caughtBeforeWrite: number;
  flaggedAfterWrite: number;
  undetected: number;
  records: InterleaveRunRecord[];
}

function makeSilentBenchLogger(): Logger {
  return {
    info: () => undefined,
    error: () => undefined,
  };
}

export function makeBenchDeps(jira: JiraPort): Deps {
  const clock = new SystemClock();
  return {
    jira,
    store: new MemoryStore(clock),
    clock,
    ids: new UlidIdGen(),
    log: makeSilentBenchLogger(),
    features: FEATURES,
  };
}

export async function assertNotUsedByControl(jira: JiraPort, issueKey: string): Promise<void> {
  const issue = await jira.asUser().getIssue(issueKey);
  if (issue.labels.includes(CONTROL_DONE_LABEL)) {
    throw new RedlineError(
      'INVALID_INPUT',
      `Issue ${issueKey} carries '${CONTROL_DONE_LABEL}'. Reseed before running Redline.`,
      {
        details: {
          issues: [
            {
              path: 'labels',
              message: `Issue ${issueKey} already used by control; run bench:seed -- --reseed`,
            },
          ],
        },
      }
    );
  }
}

export async function runRedlineOnIssue(
  deps: Deps,
  actor: Actor,
  issueKey: string,
  spec: BenchIssueSpec
): Promise<BenchIssueResult> {
  await assertNotUsedByControl(deps.jira, issueKey);

  const client = deps.jira.asUser();
  const beforeIssue = await client.getIssue(issueKey);
  const beforeDoc = beforeIssue.description ?? { type: 'doc', version: 1, content: [] };
  const beforeCounts = countAllBenchNodes(beforeDoc);

  try {
    const reqId = `bench-${spec.index}-${deps.ids.ulid()}`;
    const proposed = await propose(deps, actor, 'rovo', {
      issueKey,
      rationale: spec.rationale,
      changes: spec.ops,
      requestId: reqId,
    });

    if (!proposed.autoMerged) {
      const cs = await deps.store.get<Changeset>(keys.cs(beforeIssue.id, proposed.changesetId));
      if (!cs) {
        throw new Error(`Proposed changeset ${proposed.changesetId} missing in store`);
      }
      const v = await view(deps, actor, cs, beforeIssue, true);
      await merge(deps, actor, {
        changesetId: proposed.changesetId,
        expectedCurrentTokens: v.currentTokens,
        expectedResultTokens: v.resultTokens,
      });
    }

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

export async function runRedlineSuite(options: {
  jira: JiraPort;
  seedManifest: SeedManifest;
  actor?: Actor;
  pauseMs?: number;
  resultsDir?: string;
  now?: Date;
}): Promise<RedlineRunOutput> {
  const actor: Actor = options.actor ?? { accountId: 'bench-runner', kind: 'person' };
  const specs = buildBenchCorpus(options.seedManifest.count);
  const pauseMs = options.pauseMs ?? 150;
  const now = options.now ?? new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const deps = makeBenchDeps(options.jira);
  const results: BenchIssueResult[] = [];

  for (const entry of options.seedManifest.issues) {
    const spec = specs.find((s) => s.index === entry.index);
    if (!spec) continue;
    const r = await runRedlineOnIssue(deps, actor, entry.key, spec);
    results.push(r);
    if (pauseMs > 0) await new Promise((res) => setTimeout(res, pauseMs));
  }

  const lostIssues = results.filter((r) => r.lostAny).length;
  const output: RedlineRunOutput = {
    date: now.toISOString(),
    projectKey: options.seedManifest.projectKey,
    total: results.length,
    lostIssues,
    results,
  };

  if (options.resultsDir) {
    mkdirSync(options.resultsDir, { recursive: true });
    writeFileSync(
      resolve(options.resultsDir, `redline-${dateStr}.json`),
      `${JSON.stringify(output, null, 2)}\n`,
      'utf8'
    );
  }

  return output;
}

export async function runInterleaveTrial(options: {
  primaryJira: JiraPort;
  secondJira: JiraPort;
  seedManifest: SeedManifest;
  runs?: number;
  actor?: Actor;
  resultsDir?: string;
  now?: Date;
}): Promise<InterleaveOutput> {
  const runs = options.runs ?? 30;
  const actor: Actor = options.actor ?? { accountId: 'bench-runner', kind: 'person' };
  const now = options.now ?? new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const deps = makeBenchDeps(options.primaryJira);
  const records: InterleaveRunRecord[] = [];

  for (let i = 0; i < runs; i++) {
    const entry = options.seedManifest.issues[i % options.seedManifest.issues.length]!;
    const offsetMs = -200 + Math.round(((i % 13) / 12) * 600);
    const marker = `Bench interleave marker #${i + 1}`;
    const issue = await deps.jira.asUser().getIssue(entry.key);
    await assertNotUsedByControl(deps.jira, entry.key);

    const proposed = await propose(deps, actor, 'rovo', {
      issueKey: entry.key,
      rationale: `Interleave trial run ${i + 1}`,
      changes: [
        {
          field: 'description',
          op: 'insert_block_after',
          position: 'end',
          markdown: marker,
        },
      ],
      requestId: `interleave-${i + 1}-${deps.ids.ulid()}`,
    });

    const cs = await deps.store.get<Changeset>(keys.cs(issue.id, proposed.changesetId));
    const v = await view(deps, actor, cs!, issue, true);

    const secondWrite = async () => {
      const targetDoc = issue.description ?? { type: 'doc', version: 1, content: [] };
      const appended = {
        ...targetDoc,
        content: [
          ...targetDoc.content,
          { type: 'paragraph', content: [{ type: 'text', text: `Second writer edit #${i + 1}` }] },
        ],
      };
      await options.secondJira.asUser().putFields(entry.key, { description: appended });
    };

    const doMerge = async (): Promise<{ mergeStatus: 'merged' | 'error'; errorCode?: string }> => {
      try {
        await merge(deps, actor, {
          changesetId: proposed.changesetId,
          expectedCurrentTokens: v.currentTokens,
          expectedResultTokens: v.resultTokens,
        });
        return { mergeStatus: 'merged' };
      } catch (err) {
        return {
          mergeStatus: 'error',
          errorCode: err instanceof RedlineError ? err.code : 'ERROR',
        };
      }
    };

    let mergeOutcome: { mergeStatus: 'merged' | 'error'; errorCode?: string };
    if (offsetMs < 0) {
      await secondWrite();
      await new Promise((r) => setTimeout(r, Math.abs(offsetMs)));
      mergeOutcome = await doMerge();
    } else {
      const mPromise = doMerge();
      const sPromise = new Promise<void>((r) => setTimeout(r, offsetMs)).then(secondWrite);
      const [mRes] = await Promise.all([mPromise, sPromise]);
      mergeOutcome = mRes;
    }

    const updatedCs = await deps.store.get<Changeset>(keys.cs(issue.id, proposed.changesetId));
    let outcome: InterleaveOutcome = 'undetected';
    if (
      mergeOutcome.mergeStatus === 'error' &&
      (mergeOutcome.errorCode === 'STALE_VIEW' || mergeOutcome.errorCode === 'INTERLEAVED')
    ) {
      outcome = 'caught-before-write';
    } else if (updatedCs?.flags?.interleaved || updatedCs?.merge?.verification.interleaved) {
      outcome = 'flagged-after-write';
    }

    records.push({
      run: i + 1,
      issueKey: entry.key,
      offsetMs,
      outcome,
      mergeStatus: mergeOutcome.mergeStatus,
      ...(mergeOutcome.errorCode ? { errorCode: mergeOutcome.errorCode } : {}),
    });
    await new Promise((r) => setTimeout(r, 200));
  }

  const caughtBeforeWrite = records.filter((r) => r.outcome === 'caught-before-write').length;
  const flaggedAfterWrite = records.filter((r) => r.outcome === 'flagged-after-write').length;
  const undetected = records.filter((r) => r.outcome === 'undetected').length;

  const output: InterleaveOutput = {
    date: now.toISOString(),
    projectKey: options.seedManifest.projectKey,
    runs: records.length,
    caughtBeforeWrite,
    flaggedAfterWrite,
    undetected,
    records,
  };

  if (options.resultsDir) {
    mkdirSync(options.resultsDir, { recursive: true });
    writeFileSync(
      resolve(options.resultsDir, `interleave-${dateStr}.json`),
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
  const interleaveIdx = args.indexOf('--interleave');
  const interleaveMode = interleaveIdx >= 0;
  const interleaveRuns =
    interleaveMode && args[interleaveIdx + 1] && !args[interleaveIdx + 1]!.startsWith('--')
      ? Number.parseInt(args[interleaveIdx + 1]!, 10)
      : 30;

  const env = loadBenchEnv();
  const jira = new RestJira({
    baseUrl: env.baseUrl,
    email: env.email,
    apiToken: env.apiToken,
    projectKey: env.projectKey,
  });

  const resultsDir = resolve(process.cwd(), 'bench/results');
  const seedManifest = loadLatestSeedManifest(resultsDir, seedFile);

  if (interleaveMode) {
    if (!env.secondEmail || !env.secondApiToken) {
      throw new RedlineError(
        'INVALID_INPUT',
        'BENCH_SECOND_EMAIL and BENCH_SECOND_API_TOKEN are required for --interleave'
      );
    }
    const secondJira = new RestJira({
      baseUrl: env.baseUrl,
      email: env.secondEmail,
      apiToken: env.secondApiToken,
      projectKey: env.projectKey,
    });
    const out = await runInterleaveTrial({
      primaryJira: jira,
      secondJira,
      seedManifest,
      runs: interleaveRuns,
      resultsDir,
    });
    console.info(
      JSON.stringify({
        op: 'bench:redline:interleave',
        runs: out.runs,
        caughtBeforeWrite: out.caughtBeforeWrite,
        flaggedAfterWrite: out.flaggedAfterWrite,
        undetected: out.undetected,
      })
    );
    return;
  }

  const out = await runRedlineSuite({ jira, seedManifest, resultsDir });
  console.info(
    JSON.stringify({
      op: 'bench:redline',
      projectKey: out.projectKey,
      total: out.total,
      lostIssues: out.lostIssues,
    })
  );
  if (out.lostIssues > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
