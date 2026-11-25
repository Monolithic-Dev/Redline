import { createHash } from 'node:crypto';
import type { AdfDoc, AdfMark, AdfNode, FieldName, FieldSet, Tokens } from '../types.js';

export const VOLATILE_ATTRS = new Set<string>([
  'localId',
  'occurrenceKey',
  'portalIssueActions',
]);

export function canonicalJson(v: unknown): string {
  if (v === null || v === undefined) {
    return 'null';
  }
  if (typeof v === 'number' || typeof v === 'boolean') {
    return JSON.stringify(v);
  }
  if (typeof v === 'string') {
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) {
    const items = v.map((item) => (item === undefined ? 'null' : canonicalJson(item)));
    return `[${items.join(',')}]`;
  }
  if (typeof v === 'object') {
    const entries = Object.entries(v as Record<string, unknown>)
      .filter(([_, val]) => val !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const parts = entries.map(([key, val]) => `${JSON.stringify(key)}:${canonicalJson(val)}`);
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(v);
}

export function sha256hex(s: string): string {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}

function normalizeMarks(marks?: AdfMark[]): AdfMark[] | undefined {
  if (!marks || marks.length === 0) return undefined;
  const cleaned: AdfMark[] = [];
  for (const m of marks) {
    const normAttrs = m.attrs ? normalizeAttrs(m.attrs) : undefined;
    cleaned.push({
      type: m.type,
      ...(normAttrs && Object.keys(normAttrs).length > 0 ? { attrs: normAttrs } : {}),
    });
  }
  cleaned.sort((a, b) => {
    if (a.type !== b.type) return a.type < b.type ? -1 : 1;
    return canonicalJson(a.attrs ?? {}).localeCompare(canonicalJson(b.attrs ?? {}));
  });
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeAttrs(attrs?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!attrs) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(attrs)) {
    if (VOLATILE_ATTRS.has(k)) continue;
    if (val === null || val === undefined) continue;
    out[k] = val;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function normalizeNode(node: AdfNode): AdfNode {
  const normAttrs = normalizeAttrs(node.attrs);
  const normMarks = normalizeMarks(node.marks);

  const out: AdfNode = {
    type: node.type,
    ...(normAttrs ? { attrs: normAttrs } : {}),
    ...(normMarks ? { marks: normMarks } : {}),
  };

  if (node.text !== undefined) {
    out.text = node.text;
  }

  if (node.content && node.content.length > 0) {
    const normalizedChildren: AdfNode[] = [];
    for (const child of node.content) {
      const normChild = normalizeNode(child);
      if (normChild.type === 'text' && (!normChild.text || normChild.text.length === 0)) {
        continue; // drop empty text nodes
      }
      // merge adjacent text nodes with identical marks
      if (
        normChild.type === 'text' &&
        normalizedChildren.length > 0 &&
        normalizedChildren[normalizedChildren.length - 1].type === 'text' &&
        canonicalJson(normalizedChildren[normalizedChildren.length - 1].marks ?? []) ===
          canonicalJson(normChild.marks ?? [])
      ) {
        normalizedChildren[normalizedChildren.length - 1].text += normChild.text ?? '';
      } else {
        normalizedChildren.push(normChild);
      }
    }
    out.content = normalizedChildren;
  }

  return out;
}

export function emptyDoc(): AdfDoc {
  return {
    version: 1,
    type: 'doc',
    content: [],
  };
}

export function normalizeDoc(doc: AdfDoc | null | undefined): AdfDoc {
  if (!doc || !doc.content || doc.content.length === 0) {
    return emptyDoc();
  }
  return {
    version: 1,
    type: 'doc',
    content: doc.content.map(normalizeNode),
  };
}

export function tokenOf(field: FieldName, value: unknown): string {
  let canonicalStr: string;
  switch (field) {
    case 'description': {
      const doc = normalizeDoc(value as AdfDoc | null | undefined);
      canonicalStr = canonicalJson(doc);
      break;
    }
    case 'summary': {
      canonicalStr = canonicalJson(typeof value === 'string' ? value : '');
      break;
    }
    case 'labels': {
      const arr = Array.isArray(value) ? [...(value as string[])] : [];
      const sortedUnique = Array.from(new Set(arr)).sort();
      canonicalStr = canonicalJson(sortedUnique);
      break;
    }
    case 'priority': {
      canonicalStr = canonicalJson(typeof value === 'string' ? value : null);
      break;
    }
  }
  return sha256hex(canonicalStr).slice(0, 32);
}

export function tokensOf(fieldSet: FieldSet, fields?: FieldName[]): Tokens {
  const targetFields: FieldName[] = fields ?? ['description', 'summary', 'labels', 'priority'];
  const res: Tokens = {};
  for (const f of targetFields) {
    res[f] = tokenOf(f, fieldSet[f]);
  }
  return res;
}
