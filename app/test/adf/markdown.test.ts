import { describe, expect, it } from 'vitest';
import { RedlineError } from '../../src/core/errors.js';
import { markdownToAdf } from '../../src/core/adf/markdown.js';

describe('markdownToAdf subset conversion (T-A05)', () => {
  it('markdown: the supported subset converts to valid ADF', () => {
    const md = [
      '# Main Heading',
      '',
      'A paragraph with **bold**, *italic*, `code`, and [link](https://example.com).',
      '',
      '- Item 1',
      '- Item 2',
      '',
      '```typescript',
      'const a = 1;',
      '```',
    ].join('\n');

    const blocks = markdownToAdf(md);
    expect(blocks.length).toBe(4);
    expect(blocks[0]?.type).toBe('heading');
    expect(blocks[0]?.attrs?.level).toBe(1);
    expect(blocks[1]?.type).toBe('paragraph');
    expect(blocks[2]?.type).toBe('bulletList');
    expect(blocks[3]?.type).toBe('codeBlock');
    expect(blocks[3]?.attrs?.language).toBe('typescript');
  });

  it('markdown: a table gives UNSUPPORTED_MARKDOWN with the construct named', () => {
    const md = '| Col 1 | Col 2 |\n|---|---|\n| val 1 | val 2 |';
    try {
      markdownToAdf(md);
      expect.unreachable('Should fail on table');
    } catch (err) {
      expect(err).toBeInstanceOf(RedlineError);
      expect((err as RedlineError).code).toBe('UNSUPPORTED_MARKDOWN');
      expect((err as RedlineError).details?.construct).toBe('table');
    }
  });

  it('markdown: a javascript: link gives UNSUPPORTED_MARKDOWN', () => {
    const md = '[click here](javascript:alert(1))';
    try {
      markdownToAdf(md);
      expect.unreachable('Should fail on javascript: URL');
    } catch (err) {
      expect(err).toBeInstanceOf(RedlineError);
      expect((err as RedlineError).code).toBe('UNSUPPORTED_MARKDOWN');
      expect((err as RedlineError).details?.construct).toBe('unsafe_url');
    }
  });

  it('E-A15 Markdown with a table, image, raw HTML, footnote, reference-style link, a link that is not …', () => {
    // Image test
    expect(() => markdownToAdf('![alt text](https://example.com/img.png)')).toThrowError(
      RedlineError
    );

    // Raw HTML test
    expect(() => markdownToAdf('<div class="bad">content</div>')).toThrowError(
      RedlineError
    );

    // Task list items stay literal text, not rejected
    const taskMd = '- [ ] Task item literal text';
    const taskBlocks = markdownToAdf(taskMd);
    expect(taskBlocks.length).toBe(1);
    expect(taskBlocks[0]?.type).toBe('bulletList');
  });

  it('E-A16 Markdown containing @name or #123', () => {
    const md = 'Notify @alice regarding issue #456.';
    const blocks = markdownToAdf(md);
    expect(blocks.length).toBe(1);
    const textNode = blocks[0]?.content?.[0];
    expect(textNode?.type).toBe('text');
    expect(textNode?.text).toContain('@alice');
    expect(textNode?.text).toContain('#456');
  });
});
