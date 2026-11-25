import MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import { RedlineError } from '../errors.js';
import { MAX_BLOCKS, MAX_MARKDOWN_CHARS } from '../limits.js';
import type { AdfMark, AdfNode } from '../types.js';

interface MarkdownToken {
  type: string;
  tag: string;
  attrs: [string, string][] | null;
  content: string;
  info?: string;
  children: MarkdownToken[] | null;
  attrGet: (name: string) => string | null;
}

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

function isSafeUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return SAFE_PROTOCOLS.has(parsed.protocol);
  } catch {
    // Relative URLs or mailto without slashes
    if (urlStr.startsWith('mailto:')) return true;
    if (urlStr.startsWith('/') || urlStr.startsWith('./') || urlStr.startsWith('../')) return true;
    return false;
  }
}

export function markdownToAdf(md: string, opIndex = 0): AdfNode[] {
  if (md.length > MAX_MARKDOWN_CHARS) {
    throw new RedlineError('INVALID_INPUT', {
      opIndex,
      message: `Markdown exceeds maximum character limit of ${MAX_MARKDOWN_CHARS}`,
    });
  }

  // Check for raw HTML tags before parsing
  if (/<[a-zA-Z][^>]*>/.test(md) || /<\/[a-zA-Z]+>/.test(md)) {
    throw new RedlineError('UNSUPPORTED_MARKDOWN', {
      opIndex,
      construct: 'html',
    });
  }

  const mdParser = new MarkdownIt({
    html: false,
    linkify: false,
    typographer: false,
    breaks: false,
  });
  // Allow all links to be parsed as link tokens so our isSafeUrl can validate protocols
  mdParser.validateLink = () => true;

  const tokens = mdParser.parse(md, {}) as unknown as MarkdownToken[];
  const adfBlocks: AdfNode[] = [];

  let tokenIdx = 0;
  let currentDepth = 0;

  function parseInline(inlineToken: MarkdownToken): AdfNode[] {
    const children = inlineToken.children ?? [];
    const inlineNodes: AdfNode[] = [];
    const activeMarks: AdfMark[] = [];

    for (const child of children) {
      switch (child.type) {
        case 'text': {
          if (!child.content) continue;
          inlineNodes.push({
            type: 'text',
            text: child.content,
            ...(activeMarks.length > 0 ? { marks: [...activeMarks] } : {}),
          });
          break;
        }
        case 'code_inline': {
          // In ADF code mark restricts other marks; code combines only with link
          const linkMark = activeMarks.find((m) => m.type === 'link');
          const codeMarks: AdfMark[] = [{ type: 'code' }];
          if (linkMark) {
            codeMarks.push(linkMark);
          }
          inlineNodes.push({
            type: 'text',
            text: child.content,
            marks: codeMarks,
          });
          break;
        }
        case 'strong_open': {
          activeMarks.push({ type: 'strong' });
          break;
        }
        case 'strong_close': {
          const idx = activeMarks.findIndex((m) => m.type === 'strong');
          if (idx !== -1) activeMarks.splice(idx, 1);
          break;
        }
        case 'em_open': {
          activeMarks.push({ type: 'em' });
          break;
        }
        case 'em_close': {
          const idx = activeMarks.findIndex((m) => m.type === 'em');
          if (idx !== -1) activeMarks.splice(idx, 1);
          break;
        }
        case 's_open': {
          activeMarks.push({ type: 'strike' });
          break;
        }
        case 's_close': {
          const idx = activeMarks.findIndex((m) => m.type === 'strike');
          if (idx !== -1) activeMarks.splice(idx, 1);
          break;
        }
        case 'link_open': {
          const href = child.attrGet('href') ?? '';
          if (!isSafeUrl(href)) {
            throw new RedlineError('UNSUPPORTED_MARKDOWN', {
              opIndex,
              construct: 'unsafe_url',
              message: `Unsafe link URL protocol: ${href}`,
            });
          }
          activeMarks.push({ type: 'link', attrs: { href } });
          break;
        }
        case 'link_close': {
          const idx = activeMarks.findIndex((m) => m.type === 'link');
          if (idx !== -1) activeMarks.splice(idx, 1);
          break;
        }
        case 'hardbreak':
        case 'softbreak': {
          inlineNodes.push({ type: 'hardBreak' });
          break;
        }
        case 'image': {
          throw new RedlineError('UNSUPPORTED_MARKDOWN', {
            opIndex,
            construct: 'image',
          });
        }
        case 'html_inline': {
          throw new RedlineError('UNSUPPORTED_MARKDOWN', {
            opIndex,
            construct: 'html',
          });
        }
        default: {
          if (child.type.includes('html')) {
            throw new RedlineError('UNSUPPORTED_MARKDOWN', {
              opIndex,
              construct: 'html',
            });
          }
          if (child.content) {
            inlineNodes.push({
              type: 'text',
              text: child.content,
              ...(activeMarks.length > 0 ? { marks: [...activeMarks] } : {}),
            });
          }
          break;
        }
      }
    }

    return inlineNodes;
  }

  function parseBlock(): AdfNode | null {
    if (tokenIdx >= tokens.length) return null;
    const token = tokens[tokenIdx];
    if (!token) return null;

    if (token.type.includes('html')) {
      throw new RedlineError('UNSUPPORTED_MARKDOWN', {
        opIndex,
        construct: 'html',
      });
    }

    if (token.type.startsWith('table')) {
      throw new RedlineError('UNSUPPORTED_MARKDOWN', {
        opIndex,
        construct: 'table',
      });
    }

    if (token.type.startsWith('footnote')) {
      throw new RedlineError('UNSUPPORTED_MARKDOWN', {
        opIndex,
        construct: 'footnote',
      });
    }

    if (token.type === 'heading_open') {
      const level = parseInt(token.tag.slice(1), 10) || 1;
      tokenIdx++;
      const inlineToken = tokens[tokenIdx];
      const inlineChildren = inlineToken ? parseInline(inlineToken) : [];
      // Headings must not contain hardBreak
      const sanitizedChildren = inlineChildren.filter((n) => n.type !== 'hardBreak');
      tokenIdx += 2; // skip inline and heading_close
      return {
        type: 'heading',
        attrs: { level },
        content: sanitizedChildren.length > 0 ? sanitizedChildren : undefined,
      };
    }

    if (token.type === 'paragraph_open') {
      tokenIdx++;
      const inlineToken = tokens[tokenIdx];
      const inlineChildren = inlineToken ? parseInline(inlineToken) : [];
      tokenIdx += 2; // skip inline and paragraph_close
      return {
        type: 'paragraph',
        content: inlineChildren.length > 0 ? inlineChildren : undefined,
      };
    }

    if (token.type === 'fence' || token.type === 'code_block') {
      const lang = token.info?.trim() || undefined;
      const text = token.content.endsWith('\n') ? token.content.slice(0, -1) : token.content;
      tokenIdx++;
      return {
        type: 'codeBlock',
        ...(lang ? { attrs: { language: lang } } : {}),
        content: [{ type: 'text', text }],
      };
    }

    if (token.type === 'hr') {
      tokenIdx++;
      return { type: 'rule' };
    }

    if (token.type === 'blockquote_open') {
      currentDepth++;
      if (currentDepth > 5) {
        throw new RedlineError('UNSUPPORTED_MARKDOWN', {
          opIndex,
          construct: 'too_deep',
        });
      }
      tokenIdx++;
      const blockquoteChildren: AdfNode[] = [];
      while (tokenIdx < tokens.length && tokens[tokenIdx]?.type !== 'blockquote_close') {
        const blk = parseBlock();
        if (blk) blockquoteChildren.push(blk);
      }
      tokenIdx++; // skip blockquote_close
      currentDepth--;
      return {
        type: 'blockquote',
        content: blockquoteChildren,
      };
    }

    if (token.type === 'bullet_list_open' || token.type === 'ordered_list_open') {
      const isOrdered = token.type === 'ordered_list_open';
      const order = isOrdered
        ? parseInt(String(token.attrGet('start') || '1'), 10)
        : undefined;

      currentDepth++;
      if (currentDepth > 5) {
        throw new RedlineError('UNSUPPORTED_MARKDOWN', {
          opIndex,
          construct: 'too_deep',
        });
      }

      tokenIdx++;
      const listItems: AdfNode[] = [];

      while (
        tokenIdx < tokens.length &&
        tokens[tokenIdx]?.type !== 'bullet_list_close' &&
        tokens[tokenIdx]?.type !== 'ordered_list_close'
      ) {
        if (tokens[tokenIdx]?.type === 'list_item_open') {
          tokenIdx++;
          const itemContent: AdfNode[] = [];
          while (tokenIdx < tokens.length && tokens[tokenIdx]?.type !== 'list_item_close') {
            const blk = parseBlock();
            if (blk) itemContent.push(blk);
          }
          tokenIdx++; // skip list_item_close
          listItems.push({
            type: 'listItem',
            content: itemContent,
          });
        } else {
          tokenIdx++;
        }
      }
      tokenIdx++; // skip list close
      currentDepth--;

      return {
        type: isOrdered ? 'orderedList' : 'bulletList',
        ...(order !== undefined ? { attrs: { order } } : {}),
        content: listItems,
      };
    }

    tokenIdx++;
    return null;
  }

  while (tokenIdx < tokens.length) {
    const block = parseBlock();
    if (block) {
      adfBlocks.push(block);
      if (adfBlocks.length > MAX_BLOCKS) {
        throw new RedlineError('INVALID_INPUT', {
          opIndex,
          message: `Markdown produces more than ${MAX_BLOCKS} blocks`,
        });
      }
    }
  }

  return adfBlocks;
}
