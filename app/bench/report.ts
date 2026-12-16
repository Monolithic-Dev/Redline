import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ControlRunOutput } from './run-control.js';
import type { InterleaveOutput, RedlineRunOutput } from './run-redline.js';

export interface BenchmarkReportInput {
  date: string;
  siteType: string;
  commitHash: string;
  nodeVersion: string;
  control: ControlRunOutput;
  redline: RedlineRunOutput;
  interleave?: InterleaveOutput;
}

export interface BenchmarkReportData {
  header: {
    date: string;
    siteType: string;
    commitHash: string;
    nodeVersion: string;
  };
  totals: {
    N: number;
    redlineLost: number;
    controlLost: number;
    interleaveRuns: number;
    caughtBeforeWrite: number;
    flaggedAfterWrite: number;
    undetected: number;
  };
  paragraph: string;
  markdown: string;
}

function findLatestResult<T>(resultsDir: string, prefix: string): T | undefined {
  if (!existsSync(resultsDir)) return undefined;
  const files = readdirSync(resultsDir)
    .filter((f) => f.startsWith(`${prefix}-`) && f.endsWith('.json'))
    .sort()
    .reverse();
  if (!files[0]) return undefined;
  return JSON.parse(readFileSync(resolve(resultsDir, files[0]), 'utf8')) as T;
}

function summarizeLost(lost: Record<string, number | undefined>): string {
  const entries = Object.entries(lost).filter(([, v]) => typeof v === 'number' && v > 0);
  if (entries.length === 0) return 'none';
  return entries.map(([k, v]) => `${k}:${v}`).join(', ');
}

export function buildBenchmarkReport(input: BenchmarkReportInput): BenchmarkReportData {
  const N = input.redline.total;
  const redlineLost = input.redline.lostIssues;
  const controlLost = input.control.lostIssues;
  const interleaveRuns = input.interleave?.runs ?? 0;
  const caughtBeforeWrite = input.interleave?.caughtBeforeWrite ?? 0;
  const flaggedAfterWrite = input.interleave?.flaggedAfterWrite ?? 0;
  const undetected = input.interleave?.undetected ?? 0;

  let paragraph =
    `We measured on ${N} synthetic issues containing tables, mentions, inline images, panels and code. ` +
    `Applying the same edits through Redline, ${redlineLost} issues lost any content outside the edit. ` +
    `Through our own naive text round trip, a control we wrote to show the class of failure and not a measurement of Atlassian's tools, ${controlLost} did.`;

  if (input.interleave && interleaveRuns > 0) {
    paragraph +=
      ` In ${interleaveRuns} real-site runs where a second writer edited the issue around the merge, ` +
      `${caughtBeforeWrite} were caught before the write, ${flaggedAfterWrite} were flagged after it, and ${undetected} went undetected. ` +
      `Jira has no conditional update, so that last number cannot be zero by design; we report it as measured.`;
  }

  const controlByIndex = new Map(input.control.results.map((r) => [r.index, r]));
  const tableRows = input.redline.results.map((r) => {
    const ctrl = controlByIndex.get(r.index);
    const ctrlSummary = ctrl
      ? ctrl.lostAny
        ? `lost (${summarizeLost(ctrl.lost)})`
        : ctrl.untouchedByteIdentical
          ? 'intact'
          : 'modified'
      : 'n/a';
    const redlineSummary = r.lostAny
      ? `lost (${summarizeLost(r.lost)})`
      : r.untouchedByteIdentical
        ? 'intact'
        : 'modified';
    return `| ${r.index} | ${r.issueKey} | ${r.docKind} | ${redlineSummary} | ${ctrlSummary} |`;
  });

  const markdown = [
    '# Redline Benchmark Report',
    '',
    '## Header',
    `- **Date:** ${input.date}`,
    `- **Jira site type:** ${input.siteType}`,
    `- **Commit:** ${input.commitHash}`,
    `- **Node version:** ${input.nodeVersion}`,
    '',
    '## Totals',
    `- **N (seeded issues):** ${N}`,
    `- **n (Redline lost content outside edit):** ${redlineLost}`,
    `- **m (our own naive control lost content):** ${controlLost}`,
    `- **R (interleaving runs):** ${interleaveRuns}`,
    `  - caught before write (a): ${caughtBeforeWrite}`,
    `  - flagged after write (b): ${flaggedAfterWrite}`,
    `  - undetected (c): ${undetected}`,
    '',
    '## Publishable Paragraph (`docs/submission.md` section 8)',
    '',
    `> ${paragraph}`,
    '',
    '## Per-Issue Results',
    '| # | Issue Key | Document Kind | Redline | Naive Control |',
    '|---|---|---|---|---|',
    ...tableRows,
    '',
  ].join('\n');

  return {
    header: {
      date: input.date,
      siteType: input.siteType,
      commitHash: input.commitHash,
      nodeVersion: input.nodeVersion,
    },
    totals: {
      N,
      redlineLost,
      controlLost,
      interleaveRuns,
      caughtBeforeWrite,
      flaggedAfterWrite,
      undetected,
    },
    paragraph,
    markdown,
  };
}

function currentCommitHash(): string {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

async function main() {
  const resultsDir = resolve(process.cwd(), 'bench/results');
  const control = findLatestResult<ControlRunOutput>(resultsDir, 'control');
  const redline = findLatestResult<RedlineRunOutput>(resultsDir, 'redline');
  const interleave = findLatestResult<InterleaveOutput>(resultsDir, 'interleave');

  if (!control || !redline) {
    throw new Error('Missing control-*.json or redline-*.json in bench/results/. Run control and redline benchmarks first.');
  }

  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const commitHash = currentCommitHash();
  const report = buildBenchmarkReport({
    date: now.toISOString(),
    siteType: process.env.BENCH_SITE_TYPE || 'Jira Cloud Free/Standard',
    commitHash,
    nodeVersion: process.version,
    control,
    redline,
    interleave,
  });

  mkdirSync(resultsDir, { recursive: true });
  writeFileSync(resolve(resultsDir, 'report.md'), report.markdown, 'utf8');
  writeFileSync(
    resolve(resultsDir, `report-${dateStr}-${commitHash}.json`),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8'
  );

  console.info(JSON.stringify({ op: 'bench:report', ...report.totals }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
