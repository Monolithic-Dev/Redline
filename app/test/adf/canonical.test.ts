import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  normalizeDoc,
  normalizeNode,
  tokenOf,
  tokensOf,
} from '../../src/core/adf/canonical.js';
import type { AdfDoc, FieldSet } from '../../src/core/types.js';

describe('canonical representation and hashing', () => {
  it('canonical: canonicalJson is idempotent and independent of key order (P6)', () => {
    const objA = { z: 1, a: 2, m: { y: 'hello', x: 'world' } };
    const objB = { a: 2, m: { x: 'world', y: 'hello' }, z: 1 };

    const jsonA = canonicalJson(objA);
    const jsonB = canonicalJson(objB);

    expect(jsonA).toBe(jsonB);
    expect(canonicalJson(JSON.parse(jsonA))).toBe(jsonA);
  });

  it('canonical: tokenOf changes if and only if the content changes (P6)', () => {
    const doc1: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }],
    };
    const doc2: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }],
    };
    const doc3: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'World' }] }],
    };

    expect(tokenOf('description', doc1)).toBe(tokenOf('description', doc2));
    expect(tokenOf('description', doc1)).not.toBe(tokenOf('description', doc3));
  });

  it('canonical: volatile attributes do not change a token', () => {
    const docWithoutVolatile: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Text with volatile ids' }],
        },
      ],
    };

    const docWithVolatile: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { localId: 'volatile-id-123', occurrenceKey: 'occ-456' },
          content: [{ type: 'text', text: 'Text with volatile ids' }],
        },
      ],
    };

    expect(tokenOf('description', docWithVolatile)).toBe(tokenOf('description', docWithoutVolatile));
  });

  it('canonical: a null description reads as the empty document', () => {
    const emptyDoc: AdfDoc = { version: 1, type: 'doc', content: [] };
    expect(tokenOf('description', null)).toBe(tokenOf('description', emptyDoc));
    expect(tokenOf('description', undefined)).toBe(tokenOf('description', emptyDoc));
  });

  it('known: an unknown node survives normalizeDoc unchanged', () => {
    const docWithUnknown: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'futureExtensionNode',
          attrs: { customField: 'preserved', num: 42 },
          content: [{ type: 'text', text: 'Preserved inner text' }],
        },
      ],
    };

    const normalized = normalizeDoc(docWithUnknown);
    expect(normalized.content[0]?.type).toBe('futureExtensionNode');
    expect(normalized.content[0]?.attrs).toEqual({ customField: 'preserved', num: 42 });
    expect(normalized.content[0]?.content?.[0]?.text).toBe('Preserved inner text');
  });

  it('tokensOf computes tokens for all fields', () => {
    const fieldSet: FieldSet = {
      description: { version: 1, type: 'doc', content: [] },
      summary: 'Task summary',
      labels: ['bug', 'urgent'],
      priority: 'High',
    };

    const tokens = tokensOf(fieldSet);
    expect(tokens.description).toBeDefined();
    expect(tokens.summary).toBeDefined();
    expect(tokens.labels).toBeDefined();
    expect(tokens.priority).toBeDefined();
  });
});
