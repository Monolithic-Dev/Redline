import type { AdfMark, AdfNode } from '../types.js';
import { atomToken, isInlineAtom } from './known.js';

export const LEAF_NODE_TYPES = new Set<string>([
  'paragraph',
  'heading',
  'codeBlock',
  'taskItem',
  'decisionItem',
]);

export interface LeafInfo {
  path: number[];
  leaf: AdfNode;
}

export interface RunInfo {
  start: number;
  end: number;
  text: string;
  node: AdfNode;
  isAtom: boolean;
  marks?: AdfMark[];
}

export function isLeaf(node: AdfNode): boolean {
  return LEAF_NODE_TYPES.has(node.type);
}

export function leavesOf(topBlock: AdfNode): LeafInfo[] {
  const leaves: LeafInfo[] = [];

  function walk(node: AdfNode, currentPath: number[]) {
    if (isLeaf(node)) {
      leaves.push({ path: currentPath, leaf: node });
      return;
    }
    if (node.content && Array.isArray(node.content)) {
      node.content.forEach((child, idx) => {
        walk(child, [...currentPath, idx]);
      });
    }
  }

  walk(topBlock, []);
  return leaves;
}

export function runsOf(leaf: AdfNode): RunInfo[] {
  const runs: RunInfo[] = [];
  let currentOffset = 0;

  if (!leaf.content || !Array.isArray(leaf.content)) {
    return runs;
  }

  for (const child of leaf.content) {
    if (child.type === 'text') {
      const rawText = child.text ?? '';
      // Map U+00A0 to standard space
      const text = rawText.replace(/\u00a0/g, ' ');
      const start = currentOffset;
      const end = start + text.length;
      currentOffset = end;
      runs.push({
        start,
        end,
        text,
        node: child,
        isAtom: false,
        marks: child.marks,
      });
    } else {
      const text = atomToken(child).replace(/\u00a0/g, ' ');
      const start = currentOffset;
      const end = start + text.length;
      currentOffset = end;
      runs.push({
        start,
        end,
        text,
        node: child,
        isAtom: isInlineAtom(child),
        marks: child.marks,
      });
    }
  }

  return runs;
}

export function plainOf(leaf: AdfNode): string {
  return runsOf(leaf).map((r) => r.text).join('');
}

export function richOf(leaf: AdfNode): string {
  if (!leaf.content || leaf.content.length === 0) {
    return '';
  }
  return leaf.content
    .map((child) => {
      let text = child.type === 'text' ? child.text ?? '' : atomToken(child);
      if (child.marks && child.marks.length > 0) {
        for (const m of child.marks) {
          switch (m.type) {
            case 'strong':
              text = `**${text}**`;
              break;
            case 'em':
              text = `_${text}_`;
              break;
            case 'code':
              text = `\`${text}\``;
              break;
            case 'strike':
              text = `~~${text}~~`;
              break;
            case 'link':
              text = `[${text}](${m.attrs?.href ?? ''})`;
              break;
          }
        }
      }
      return text;
    })
    .join('');
}

export function displayLines(topBlock: AdfNode): string[] {
  switch (topBlock.type) {
    case 'paragraph': {
      return [richOf(topBlock)];
    }
    case 'heading': {
      const level = Math.max(1, Math.min(6, Number(topBlock.attrs?.level) || 1));
      return [`${'#'.repeat(level)} ${richOf(topBlock)}`];
    }
    case 'bulletList':
    case 'orderedList': {
      const lines: string[] = [];
      function walkList(listNode: AdfNode, depth: number) {
        if (!listNode.content) return;
        const indent = '  '.repeat(depth);
        listNode.content.forEach((item, idx) => {
          if (item.type === 'listItem' && item.content) {
            const prefix = listNode.type === 'orderedList'
              ? `${(Number(listNode.attrs?.order) || 1) + idx}. `
              : '- ';
            let first = true;
            for (const child of item.content) {
              if (child.type === 'bulletList' || child.type === 'orderedList') {
                walkList(child, depth + 1);
              } else if (isLeaf(child)) {
                if (first) {
                  lines.push(`${indent}${prefix}${richOf(child)}`);
                  first = false;
                } else {
                  lines.push(`${indent}  ${richOf(child)}`);
                }
              }
            }
          }
        });
      }
      walkList(topBlock, 0);
      return lines;
    }
    case 'taskList': {
      const lines: string[] = [];
      if (topBlock.content) {
        for (const item of topBlock.content) {
          if (item.type === 'taskItem') {
            const check = item.attrs?.state === 'DONE' ? '[x] ' : '[ ] ';
            lines.push(`${check}${richOf(item)}`);
          }
        }
      }
      return lines;
    }
    case 'blockquote': {
      const leaves = leavesOf(topBlock);
      return leaves.map((l) => `> ${richOf(l.leaf)}`);
    }
    case 'codeBlock': {
      const text = topBlock.content?.[0]?.text ?? '';
      const codeLines = text.split('\n');
      return codeLines.map((line) => `code> ${line}`);
    }
    case 'panel': {
      const panelType = String(topBlock.attrs?.panelType ?? 'info');
      const lines = [`[panel:${panelType}]`];
      const leaves = leavesOf(topBlock);
      for (const l of leaves) {
        lines.push(`│ ${richOf(l.leaf)}`);
      }
      return lines;
    }
    case 'table': {
      const rows: string[] = [];
      if (topBlock.content) {
        for (const row of topBlock.content) {
          if (row.type === 'tableRow' && row.content) {
            const cells = row.content.map((cell) => {
              const cellLeaves = leavesOf(cell);
              return cellLeaves.map((l) => richOf(l.leaf)).join(' / ');
            });
            rows.push(`| ${cells.join(' | ')} |`);
          }
        }
      }
      return rows;
    }
    case 'rule': {
      return ['---'];
    }
    case 'mediaSingle':
    case 'mediaGroup': {
      const lines: string[] = [];
      function findMedia(node: AdfNode) {
        if (node.type === 'media') {
          const isImg = node.attrs?.type === 'image' || !node.attrs?.type || node.attrs?.type === 'file';
          lines.push(isImg ? '[image]' : '[file]');
        }
        if (node.content) {
          node.content.forEach(findMedia);
        }
      }
      findMedia(topBlock);
      return lines.length > 0 ? lines : ['[file]'];
    }
    case 'expand': {
      const title = String(topBlock.attrs?.title ?? '');
      const lines = [`[expand: ${title}]`];
      const leaves = leavesOf(topBlock);
      for (const l of leaves) {
        lines.push(richOf(l.leaf));
      }
      return lines;
    }
    default: {
      return [`[unsupported:${topBlock.type}]`];
    }
  }
}
