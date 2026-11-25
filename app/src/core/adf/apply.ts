import type { AdfDoc, AdfMark, AdfNode, FieldSet } from '../types.js';
import { canonicalJson } from './canonical.js';
import { isLeaf, runsOf } from './plain.js';
import type { Resolved } from './resolve.js';

function cloneLeaf(node: AdfNode): AdfNode {
  return JSON.parse(JSON.stringify(node));
}

function mergeAdjacentText(nodes: AdfNode[]): AdfNode[] {
  const out: AdfNode[] = [];
  for (const n of nodes) {
    if (n.type === 'text') {
      if (!n.text || n.text.length === 0) continue;
      const prev = out[out.length - 1];
      if (
        prev &&
        prev.type === 'text' &&
        canonicalJson(prev.marks ?? []) === canonicalJson(n.marks ?? [])
      ) {
        prev.text = (prev.text ?? '') + (n.text ?? '');
        continue;
      }
    }
    out.push(n);
  }
  return out;
}

export function spliceRuns(
  leaf: AdfNode,
  start: number,
  end: number,
  replacement: string
): void {
  const runs = runsOf(leaf);
  const out: AdfNode[] = [];
  let inserted = false;
  let firstMarks: AdfMark[] | undefined;

  for (const run of runs) {
    if (run.end <= start || run.start >= end) {
      out.push(run.node);
      continue;
    }

    if (!firstMarks && run.marks) {
      firstMarks = run.marks;
    }

    const runText = run.node.text ?? run.text;
    const leftLen = Math.max(0, start - run.start);
    const rightOffset = Math.min(runText.length, Math.max(0, end - run.start));

    const left = runText.slice(0, leftLen);
    const right = runText.slice(rightOffset);

    if (left.length > 0) {
      out.push({
        type: 'text',
        text: left,
        ...(run.marks ? { marks: run.marks } : {}),
      });
    }

    if (!inserted) {
      if (replacement.length > 0) {
        out.push({
          type: 'text',
          text: replacement,
          ...(firstMarks ?? run.marks ? { marks: firstMarks ?? run.marks } : {}),
        });
      }
      inserted = true;
    }

    if (right.length > 0) {
      out.push({
        type: 'text',
        text: right,
        ...(run.marks ? { marks: run.marks } : {}),
      });
    }
  }

  // If codeBlock, strip all marks from text nodes
  if (leaf.type === 'codeBlock') {
    for (const n of out) {
      delete n.marks;
    }
  }

  leaf.content = mergeAdjacentText(out);
}

function updateLeafAtPath(
  node: AdfNode,
  path: number[],
  fn: (targetLeaf: AdfNode) => void
): AdfNode {
  const clone = cloneLeaf(node);

  let current = clone;
  for (const idx of path) {
    if (!current.content || !current.content[idx]) {
      break;
    }
    current = current.content[idx];
  }

  if (isLeaf(current)) {
    fn(current);
  }
  return clone;
}

export function applyResolved(state: FieldSet, r: Resolved): FieldSet {
  switch (r.kind) {
    case 'set': {
      if (r.field === 'summary') {
        return { ...state, summary: r.value };
      }
      if (r.field === 'priority') {
        return { ...state, priority: r.value };
      }
      return state;
    }

    case 'summary-text': {
      const prev = state.summary;
      const next = prev.slice(0, r.start) + r.replace + prev.slice(r.end);
      return { ...state, summary: next };
    }

    case 'label': {
      const set = new Set(state.labels);
      if (r.add) {
        set.add(r.value);
      } else {
        set.delete(r.value);
      }
      return { ...state, labels: Array.from(set).sort() };
    }

    case 'text': {
      const currentDoc = state.description ?? { version: 1, type: 'doc', content: [] };
      const newContent = [...currentDoc.content];
      const targetBlock = newContent[r.top];
      if (!targetBlock) return state;

      newContent[r.top] = updateLeafAtPath(targetBlock, r.leafPath, (leaf) => {
        spliceRuns(leaf, r.start, r.end, r.replace);
      });

      return {
        ...state,
        description: {
          version: 1,
          type: 'doc',
          content: newContent,
        },
      };
    }

    case 'insert': {
      const currentDoc = state.description ?? { version: 1, type: 'doc', content: [] };
      const newContent = [...currentDoc.content];
      newContent.splice(r.at, 0, ...r.nodes);
      return {
        ...state,
        description: {
          version: 1,
          type: 'doc',
          content: newContent,
        },
      };
    }

    case 'delete': {
      const currentDoc = state.description ?? { version: 1, type: 'doc', content: [] };
      const newContent = [...currentDoc.content];
      if (r.top >= 0 && r.top < newContent.length) {
        newContent.splice(r.top, 1);
      }
      const newDoc: AdfDoc = {
        version: 1,
        type: 'doc',
        content: newContent,
      };
      return {
        ...state,
        description: newDoc,
      };
    }
  }
}
