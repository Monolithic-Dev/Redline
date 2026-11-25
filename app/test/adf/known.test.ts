import { describe, expect, it } from 'vitest';
import { atomToken, isInlineAtom, KNOWN_MARKS, KNOWN_NODES } from '../../src/core/adf/known.js';

describe('known nodes and marks', () => {
  it('known: atomToken is defined for mention, media, status, date, emoji and inlineCard', () => {
    expect(atomToken({ type: 'mention', attrs: { text: '@alice', id: '123' } })).toBe('@alice');
    expect(atomToken({ type: 'mention', attrs: { id: '456' } })).toBe('@456');

    expect(atomToken({ type: 'emoji', attrs: { text: '✨', shortName: ':sparkles:' } })).toBe('✨');
    expect(atomToken({ type: 'emoji', attrs: { shortName: ':tada:' } })).toBe(':tada:');

    expect(atomToken({ type: 'inlineCard', attrs: { url: 'https://example.com' } })).toBe(
      '[card:https://example.com]'
    );

    expect(atomToken({ type: 'status', attrs: { text: 'DONE' } })).toBe('[status:DONE]');

    // Date in UTC YYYY-MM-DD
    expect(atomToken({ type: 'date', attrs: { timestamp: '1764115200000' } })).toMatch(
      /^\[date:\d{4}-\d{2}-\d{2}\]$/
    );

    expect(atomToken({ type: 'mediaInline', attrs: { id: 'med-1' } })).toBe('[file]');
    expect(atomToken({ type: 'hardBreak' })).toBe('\n');
  });

  it('known: unknown node produces fallback atom token and is recognized as unknown', () => {
    const unknownNode = { type: 'customExtensionWidget', attrs: { foo: 'bar' } };
    expect(KNOWN_NODES.has(unknownNode.type)).toBe(false);
    expect(atomToken(unknownNode)).toBe('[unsupported:customExtensionWidget]');
    expect(isInlineAtom(unknownNode)).toBe(true);
  });

  it('known: KNOWN_MARKS contains standard marks', () => {
    expect(KNOWN_MARKS.has('strong')).toBe(true);
    expect(KNOWN_MARKS.has('em')).toBe(true);
    expect(KNOWN_MARKS.has('code')).toBe(true);
    expect(KNOWN_MARKS.has('link')).toBe(true);
    expect(KNOWN_MARKS.has('strike')).toBe(true);
  });
});
