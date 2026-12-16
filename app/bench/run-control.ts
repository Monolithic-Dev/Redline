import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { markdownToAdf } from '../src/core/adf/markdown.js';
import type { JiraPort } from '../src/core/ports.js';
import type { AdfDoc, AdfNode, Change } from '../src/core/types.js';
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

function inlineTextOnly(nodes: AdfNode[] | undefined): string {
  if (!nodes) return '';
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text') {
      const text = n.text ?? '';
      const linkMark = n.marks?.find((m) => m.type === 'link');
      const href = linkMark?.attrs?.href;
      if (typeof href === 'string') {
        out += `[${text}](${href})`;
      } else {
        out += text;
      }
    } else if (n.type === 'hardBreak') {
      out += '\n';
    } else if (n.content) {
      out += inlineTextOnly(n.content);
    }
    // Note: naive Markdown round-trip drops non-Markdown inline atoms such as mediaInline, mention, status, date, emoji, inlineCard.
  }
  return out;
}

/**
 * Naive ADF -> Markdown converter used intentionally as the benchmark's lossy control.
 * Drops structured non-Markdown ADF blocks/atoms (tables, panels, media, mentions, statuses, unknown extensions).
 */
export function adfToNaiveMarkdown(doc: AdfDoc | null | undefined): string {
  if (!doc || !Array.isArray(doc.content)) return '';
  const blocks: string[] = [];

  for (const node of doc.content) {
    if (node.type === 'paragraph') {
      const txt = inlineTextOnly(node.content).trim();
      if (txt) blocks.push(txt);
    } else if (node.type === 'heading') {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1)));
      blocks.push(`${'#'.repeat(level)} ${inlineTextOnly(node.content).trim()}`);
    } else if (node.type === 'bulletList' || node.type === 'orderedList') {
      const items = (node.content ?? []).map((item, idx) => {
        const prefix = node.type === 'orderedList' ? `${idx + 1}. ` : '- ';
        const text = (item.content ?? [])
          .filter((c) => c.type === 'paragraph')
          .map((c) => inlineTextOnly(c.content).trim())
          .join(' ');
        return `${prefix}${text}`;
      });
      blocks.push(items.join('\n'));
    } else if (node.type === 'codeBlock') {
      const lang = typeof node.attrs?.language === 'string' ? node.attrs.language : '';
      const code = inlineTextOnly(node.content);
      blocks.push(`\`\`\`${lang}\n${code}\n\`\`\``);
    } else if (node.type === 'blockquote') {
      const inner = (node.content ?? []).map((c) => `> ${inlineTextOnly(c.content).trim()}`).join('\n');
      if (inner) blocks.push(inner);
    }
    // Naive Markdown exporters drop table, panel, mediaSingle, mediaGroup, and unknown third-party extension nodes.
  }

  return blocks.join('\n\n');
}

function applyOpsToMarkdown(md: string, ops: Change[]): string {
  let text = md;
  for (const op of ops) {
    if (op.field !== 'description') continue;
    if (op.op === 'replace_text') {
      text = text.includes(op.find) ? text.replace(op.find, op.replace) : text;
    } else if (op.op === 'insert_block_after') {
      if (op.afterText && text.includes(op.afterText)) {
        text = text.replace(op.afterText, `${op.afterText}\n\n${op.markdown}`);
      } else {
        text = text ? `${text}\n\n${op.markdown}` : op.markdown;
      }
    } else if (op.op === 'delete_block' && op.blockText) {
      text = text
        .split('\n\n')
        .filter((b) => !b.includes(op.blockText!))
        .join('\n\n');
    }
  }
  return text;
}

function naiveMarkdownToAdf(md: string): AdfDoc {
  if (!md.trim()) {
    return { type: 'doc', version: 1, content: [] };
  }
  try {
    return { type: 'doc', version: 1, content: markdownToAdf(md) };
  } catch {
    return {
      type: 'doc',
      version: 1,
      content: md
        .split(/\n{2,}/)
        .filter((p) => p.trim().length > 0)
        .map((p) => ({
          type: 'paragraph',
          content: [{ type: 'text', text: p }],
        })),
    };
  }
}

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
    const md = adfToNaiveMarkdown(beforeDoc);
    const editedMd = applyOpsToMarkdown(md, spec.ops);
    const nextDoc = naiveMarkdownToAdf(editedMd);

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
