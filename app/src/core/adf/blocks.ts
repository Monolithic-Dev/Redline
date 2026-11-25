import type { AdfDoc, AdfNode } from '../types.js';
import { canonicalJson, normalizeNode, sha256hex } from './canonical.js';

export interface BlockInfo {
  index: number;
  node: AdfNode;
  type: string;
  fp: string;
  ref: string;
}

export function fp8(node: AdfNode): string {
  return sha256hex(canonicalJson(normalizeNode(node))).slice(0, 8);
}

export function makeBlockRef(index: number, node: AdfNode): string {
  return `b${index}-${fp8(node)}`;
}

export function parseBlockRef(ref: string): { index: number; fp: string } | null {
  const match = /^b(\d+)-([0-9a-f]{8})$/.exec(ref);
  if (!match || !match[1] || !match[2]) return null;
  return {
    index: parseInt(match[1], 10),
    fp: match[2],
  };
}

export function blocksOf(doc: AdfDoc | null | undefined): BlockInfo[] {
  if (!doc || !doc.content || !Array.isArray(doc.content)) {
    return [];
  }
  return doc.content.map((node, index) => {
    const fp = fp8(node);
    return {
      index,
      node,
      type: node.type,
      fp,
      ref: `b${index}-${fp}`,
    };
  });
}
