import { RedlineError } from '../errors.js';
import { MAX_FIND_CHARS, MAX_MARKDOWN_CHARS, MAX_REPLACE_CHARS } from '../limits.js';
import type { AdfDoc, AdfNode, Change, FieldSet } from '../types.js';
import { blocksOf, fp8, parseBlockRef } from './blocks.js';
import { markdownToAdf } from './markdown.js';
import { leavesOf, plainOf, runsOf } from './plain.js';

export type Resolved =
  | { kind: 'text'; top: number; leafPath: number[]; start: number; end: number; replace: string }
  | { kind: 'summary-text'; start: number; end: number; replace: string }
  | { kind: 'insert'; at: number; nodes: AdfNode[] }
  | { kind: 'delete'; top: number }
  | { kind: 'set'; field: 'summary' | 'priority'; value: string }
  | { kind: 'label'; add: boolean; value: string };

function wordOverlapScore(s1: string, s2: string): number {
  const w1 = new Set(s1.toLowerCase().split(/\s+/).filter(Boolean));
  const w2 = new Set(s2.toLowerCase().split(/\s+/).filter(Boolean));
  let common = 0;
  for (const w of w1) {
    if (w2.has(w)) common++;
  }
  return common;
}

export function findInLeaves(
  doc: AdfDoc | null | undefined,
  needle: string,
  targetBlockRef?: string
): { top: number; leafPath: number[]; start: number; end: number } {
  if (needle.length > MAX_FIND_CHARS) {
    throw new RedlineError('INVALID_INPUT', {
      field: 'find',
      message: `Find text exceeds maximum length of ${MAX_FIND_CHARS} characters`,
    });
  }

  const blocks = blocksOf(doc);
  let targetIndex: number | undefined;

  if (targetBlockRef) {
    const parsed = parseBlockRef(targetBlockRef);
    if (!parsed || parsed.index < 0 || parsed.index >= blocks.length || !blocks[parsed.index]) {
      throw new RedlineError('BLOCK_CHANGED', {
        ref: targetBlockRef,
        currentRef: parsed && blocks[parsed.index] ? blocks[parsed.index]!.ref : null,
      });
    }
    const currentBlock = blocks[parsed.index]!;
    if (currentBlock.fp !== parsed.fp) {
      throw new RedlineError('BLOCK_CHANGED', {
        ref: targetBlockRef,
        currentRef: currentBlock.ref,
      });
    }
    targetIndex = parsed.index;
  }

  const normalizedNeedle = needle.replace(/\u00a0/g, ' ');

  const matches: Array<{
    top: number;
    leafPath: number[];
    start: number;
    end: number;
    ref: string;
    context: string;
  }> = [];

  const searchBlocks = targetIndex !== undefined && blocks[targetIndex]
    ? [blocks[targetIndex]!]
    : blocks;

  for (const b of searchBlocks) {
    if (!b) continue;
    const leaves = leavesOf(b.node);
    for (const l of leaves) {
      const hay = plainOf(l.leaf);

      // Find all overlapping matches
      let idx = hay.indexOf(normalizedNeedle);
      while (idx !== -1) {
        const start = idx;
        const end = idx + normalizedNeedle.length;
        const ctxStart = Math.max(0, start - 40);
        const ctxEnd = Math.min(hay.length, end + 40);
        const context = hay.slice(ctxStart, ctxEnd);

        matches.push({
          top: b.index,
          leafPath: l.path,
          start,
          end,
          ref: b.ref,
          context,
        });

        idx = hay.indexOf(normalizedNeedle, idx + 1);
      }
    }
  }

  if (matches.length === 0) {
    const candidateLeaves: Array<{ ref: string; line: string; score: number }> = [];
    for (const b of searchBlocks) {
      if (!b) continue;
      for (const l of leavesOf(b.node)) {
        const hay = plainOf(l.leaf);
        candidateLeaves.push({
          ref: b.ref,
          line: hay.slice(0, 120),
          score: wordOverlapScore(hay, normalizedNeedle),
        });
      }
    }
    candidateLeaves.sort((a, b) => b.score - a.score);
    const nearest = candidateLeaves.slice(0, 3).map((c) => ({
      ref: c.ref,
      line: c.line.slice(0, 120),
    }));
    throw new RedlineError('ANCHOR_NOT_FOUND', { nearest });
  }

  if (matches.length > 1) {
    const previewMatches = matches.slice(0, 5).map((m) => ({
      ref: m.ref,
      context: m.context,
    }));
    throw new RedlineError('ANCHOR_AMBIGUOUS', { matches: previewMatches });
  }

  const match = matches[0];
  if (!match) {
    throw new RedlineError('ANCHOR_NOT_FOUND');
  }
  return {
    top: match.top,
    leafPath: match.leafPath,
    start: match.start,
    end: match.end,
  };
}

export function resolveOp(state: FieldSet, change: Change, opIndex = 0): Resolved {
  switch (change.field) {
    case 'summary': {
      if (change.op === 'set') {
        const val = change.value;
        if (!val || val.length === 0 || val.length > 255 || val.includes('\n')) {
          throw new RedlineError('INVALID_INPUT', {
            opIndex,
            field: 'summary',
            message: 'Summary must be 1 to 255 characters with no newlines',
          });
        }
        return { kind: 'set', field: 'summary', value: val };
      }
      if (change.op === 'replace_text') {
        if (!change.find || change.find === change.replace) {
          throw new RedlineError('INVALID_INPUT', {
            opIndex,
            message: 'Find text must be non-empty and differ from replacement',
          });
        }
        const hay = state.summary;
        const idx = hay.indexOf(change.find);
        if (idx === -1) {
          throw new RedlineError('ANCHOR_NOT_FOUND', {
            opIndex,
            nearest: [{ ref: 'summary', line: hay.slice(0, 120) }],
          });
        }
        const nextIdx = hay.indexOf(change.find, idx + 1);
        if (nextIdx !== -1) {
          throw new RedlineError('ANCHOR_AMBIGUOUS', {
            opIndex,
            matches: [{ ref: 'summary', context: hay }],
          });
        }
        const newSummary = hay.slice(0, idx) + change.replace + hay.slice(idx + change.find.length);
        if (newSummary.length === 0 || newSummary.length > 255 || newSummary.includes('\n')) {
          throw new RedlineError('INVALID_INPUT', {
            opIndex,
            message: 'Resulting summary must be 1 to 255 characters without newlines',
          });
        }
        return {
          kind: 'summary-text',
          start: idx,
          end: idx + change.find.length,
          replace: change.replace,
        };
      }
      break;
    }

    case 'priority': {
      if (change.op === 'set') {
        return { kind: 'set', field: 'priority', value: change.value };
      }
      break;
    }

    case 'labels': {
      if (change.op === 'add' || change.op === 'remove') {
        if (!change.value || !/^\S{1,255}$/.test(change.value)) {
          throw new RedlineError('INVALID_INPUT', {
            opIndex,
            message: 'Label must be 1 to 255 non-whitespace characters',
          });
        }
        return { kind: 'label', add: change.op === 'add', value: change.value };
      }
      break;
    }

    case 'description': {
      if (change.op === 'replace_text') {
        if (!change.find || change.find === change.replace) {
          throw new RedlineError('INVALID_INPUT', {
            opIndex,
            message: 'Find text must be non-empty and differ from replacement',
          });
        }
        if (change.replace.length > MAX_REPLACE_CHARS) {
          throw new RedlineError('INVALID_INPUT', {
            opIndex,
            message: `Replacement exceeds ${MAX_REPLACE_CHARS} characters`,
          });
        }

        const match = findInLeaves(state.description, change.find, change.blockRef);

        // Check if match spans or intersects an inline atom
        const blockList = blocksOf(state.description);
        const block = blockList[match.top];
        if (block) {
          const leaves = leavesOf(block.node);
          const targetLeaf = leaves.find((l) => JSON.stringify(l.path) === JSON.stringify(match.leafPath));

          if (targetLeaf) {
            const runs = runsOf(targetLeaf.leaf);
            for (const run of runs) {
              if (run.isAtom) {
                // Intersection condition: max(run.start, match.start) < min(run.end, match.end)
                const overlapStart = Math.max(run.start, match.start);
                const overlapEnd = Math.min(run.end, match.end);
                if (overlapStart < overlapEnd) {
                  throw new RedlineError('SPANS_INLINE_NODE', {
                    opIndex,
                    node: run.node.type,
                  });
                }
              }
            }
          }
        }

        return {
          kind: 'text',
          top: match.top,
          leafPath: match.leafPath,
          start: match.start,
          end: match.end,
          replace: change.replace,
        };
      }

      if (change.op === 'insert_block_after') {
        if (change.markdown.length > MAX_MARKDOWN_CHARS) {
          throw new RedlineError('INVALID_INPUT', {
            opIndex,
            message: `Markdown exceeds ${MAX_MARKDOWN_CHARS} characters`,
          });
        }
        const hasAfterText = Boolean(change.afterText);
        const hasAfterBlockRef = Boolean(change.afterBlockRef);
        const hasPosition = Boolean(change.position);

        const count = [hasAfterText, hasAfterBlockRef, hasPosition].filter(Boolean).length;
        if (count !== 1) {
          throw new RedlineError('INVALID_INPUT', {
            opIndex,
            message: 'insert_block_after requires exactly one of afterText, afterBlockRef, position',
          });
        }

        const blocks = blocksOf(state.description);
        let atIndex = blocks.length;

        if (change.position === 'start') {
          atIndex = 0;
        } else if (change.position === 'end') {
          atIndex = blocks.length;
        } else if (change.afterBlockRef) {
          const parsed = parseBlockRef(change.afterBlockRef);
          if (!parsed || parsed.index < 0 || parsed.index >= blocks.length || !blocks[parsed.index]) {
            throw new RedlineError('BLOCK_CHANGED', {
              opIndex,
              ref: change.afterBlockRef,
              currentRef: parsed && blocks[parsed.index] ? blocks[parsed.index]!.ref : null,
            });
          }
          if (blocks[parsed.index]!.fp !== parsed.fp) {
            throw new RedlineError('BLOCK_CHANGED', {
              opIndex,
              ref: change.afterBlockRef,
              currentRef: blocks[parsed.index]!.ref,
            });
          }
          atIndex = parsed.index + 1;
        } else if (change.afterText) {
          const match = findInLeaves(state.description, change.afterText);
          atIndex = match.top + 1;
        }

        return {
          kind: 'insert',
          at: atIndex,
          nodes: markdownToAdf(change.markdown, opIndex),
        };
      }

      if (change.op === 'delete_block') {
        const hasBlockText = Boolean(change.blockText);
        const hasBlockRef = Boolean(change.blockRef);
        if ([hasBlockText, hasBlockRef].filter(Boolean).length !== 1) {
          throw new RedlineError('INVALID_INPUT', {
            opIndex,
            message: 'delete_block requires exactly one of blockText or blockRef',
          });
        }

        const blocks = blocksOf(state.description);
        let topIndex = -1;

        if (change.blockRef) {
          const parsed = parseBlockRef(change.blockRef);
          if (!parsed || parsed.index < 0 || parsed.index >= blocks.length || !blocks[parsed.index]) {
            throw new RedlineError('BLOCK_CHANGED', {
              opIndex,
              ref: change.blockRef,
              currentRef: parsed && blocks[parsed.index] ? blocks[parsed.index]!.ref : null,
            });
          }
          if (blocks[parsed.index]!.fp !== parsed.fp) {
            throw new RedlineError('BLOCK_CHANGED', {
              opIndex,
              ref: change.blockRef,
              currentRef: blocks[parsed.index]!.ref,
            });
          }
          topIndex = parsed.index;
        } else if (change.blockText) {
          const match = findInLeaves(state.description, change.blockText);
          topIndex = match.top;
        }

        return {
          kind: 'delete',
          top: topIndex,
        };
      }
      break;
    }
  }

  throw new RedlineError('INVALID_INPUT', { opIndex, message: 'Unrecognized operation' });
}
