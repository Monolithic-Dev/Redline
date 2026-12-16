/**
 * Naive Markdown round-trip model used strictly as our own comparison baseline.
 * Demonstrates what a plain-text rewrite loses compared to structural ADF splicing.
 * Pure TypeScript (zero Forge imports, zero Clock/Math.random).
 */

import type { NaiveLossReport } from '../api.js';
import type { AdfDoc, AdfNode, Change } from '../types.js';
import { markdownToAdf } from './markdown.js';
import { countNodes } from './preserve.js';

export interface ExtendedCounts {
  media: number;
  mentions: number;
  links: number;
  tables: number;
  panels: number;
  codeBlocks: number;
  statuses: number;
  dates: number;
  emojis: number;
  unknown: number;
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
    // Non-Markdown inline atoms (mediaInline, mention, status, date, emoji, inlineCard) are dropped.
  }
  return out;
}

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
    // Structured blocks (table, panel, mediaSingle, mediaGroup, expand, unknown extensions) are dropped.
  }

  return blocks.join('\n\n');
}

export function applyOpsToMarkdown(md: string, ops: Change[]): string {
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

export function naiveRoundTrip(doc: AdfDoc | null | undefined, ops: Change[] = []): AdfDoc {
  const md = adfToNaiveMarkdown(doc);
  const editedMd = applyOpsToMarkdown(md, ops);
  if (!editedMd.trim()) {
    return { type: 'doc', version: 1, content: [] };
  }
  try {
    return { type: 'doc', version: 1, content: markdownToAdf(editedMd) };
  } catch {
    return {
      type: 'doc',
      version: 1,
      content: editedMd
        .split(/\n{2,}/)
        .filter((p) => p.trim().length > 0)
        .map((p) => ({
          type: 'paragraph',
          content: [{ type: 'text', text: p }],
        })),
    };
  }
}

export function countExtendedNodes(doc: AdfDoc | null | undefined): ExtendedCounts {
  const base = countNodes(doc);
  let panels = 0;
  let codeBlocks = 0;

  const walk = (node: AdfNode): void => {
    if (node.type === 'panel') panels++;
    if (node.type === 'codeBlock') codeBlocks++;
    for (const child of node.content ?? []) {
      walk(child);
    }
  };

  for (const block of doc?.content ?? []) {
    walk(block);
  }

  return {
    media: base.media,
    mentions: base.mentions,
    links: base.links,
    tables: base.tables,
    panels,
    codeBlocks,
    statuses: base.statuses,
    dates: base.dates,
    emojis: base.emojis,
    unknown: base.unknown,
  };
}

/**
 * Computes how many structured non-target nodes Redline kept in `planned`
 * that our own naive text round-trip would lose for the same `ops`.
 */
export function naiveLoss(
  before: AdfDoc | null | undefined,
  planned: AdfDoc | null | undefined,
  ops: Change[] = []
): NaiveLossReport {
  const naiveDoc = naiveRoundTrip(before, ops);
  const plannedCounts = countExtendedNodes(planned);
  const naiveCounts = countExtendedNodes(naiveDoc);

  const media = Math.max(0, plannedCounts.media - naiveCounts.media);
  const mentions = Math.max(0, plannedCounts.mentions - naiveCounts.mentions);
  const links = Math.max(0, plannedCounts.links - naiveCounts.links);
  const tables = Math.max(0, plannedCounts.tables - naiveCounts.tables);
  const panels = Math.max(0, plannedCounts.panels - naiveCounts.panels);
  const codeBlocks = Math.max(0, plannedCounts.codeBlocks - naiveCounts.codeBlocks);
  const statuses = Math.max(0, plannedCounts.statuses - naiveCounts.statuses);
  const dates = Math.max(0, plannedCounts.dates - naiveCounts.dates);
  const emojis = Math.max(0, plannedCounts.emojis - naiveCounts.emojis);
  const unknown = Math.max(0, plannedCounts.unknown - naiveCounts.unknown);

  const totalLost =
    media + mentions + links + tables + panels + codeBlocks + statuses + dates + emojis + unknown;

  return {
    media,
    mentions,
    links,
    tables,
    panels,
    codeBlocks,
    statuses,
    dates,
    emojis,
    unknown,
    totalLost,
  };
}
