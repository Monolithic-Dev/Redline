import type { AdfNode } from '../types.js';

export const KNOWN_NODES = new Set<string>([
  // Top-level or nested blocks
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'taskList',
  'decisionList',
  'blockquote',
  'codeBlock',
  'rule',
  'panel',
  'table',
  'mediaSingle',
  'mediaGroup',
  'expand',
  'layoutSection',
  'blockCard',
  'embedCard',
  'extension',
  'bodiedExtension',

  // Structural children
  'listItem',
  'taskItem',
  'decisionItem',
  'tableRow',
  'tableHeader',
  'tableCell',
  'nestedExpand',
  'layoutColumn',
  'media',

  // Inline
  'text',
  'hardBreak',
  'mention',
  'emoji',
  'inlineCard',
  'status',
  'date',
  'mediaInline',
  'inlineExtension',
  'placeholder',
]);

export const KNOWN_MARKS = new Set<string>([
  'strong',
  'em',
  'code',
  'link',
  'strike',
  'underline',
  'textColor',
  'backgroundColor',
  'subsup',
  'annotation',
  'alignment',
  'indentation',
  'breakout',
  'border',
  'dataConsumer',
  'fragment',
]);

export const INLINE_ATOM_TYPES = new Set<string>([
  'mention',
  'emoji',
  'inlineCard',
  'status',
  'date',
  'mediaInline',
  'inlineExtension',
  'hardBreak',
]);

export function isInlineAtom(node: AdfNode): boolean {
  if (node.type === 'text') return false;
  return INLINE_ATOM_TYPES.has(node.type) || !KNOWN_NODES.has(node.type);
}

export function atomToken(node: AdfNode): string {
  const attrs = node.attrs ?? {};
  switch (node.type) {
    case 'mention': {
      if (typeof attrs.text === 'string' && attrs.text) {
        return attrs.text;
      }
      return `@${attrs.id ?? 'unknown'}`;
    }
    case 'emoji': {
      if (typeof attrs.text === 'string' && attrs.text) {
        return attrs.text;
      }
      const short = typeof attrs.shortName === 'string' ? attrs.shortName : 'emoji';
      return short.startsWith(':') && short.endsWith(':') ? short : `:${short}:`;
    }
    case 'inlineCard': {
      return `[card:${attrs.url ?? ''}]`;
    }
    case 'status': {
      return `[status:${attrs.text ?? ''}]`;
    }
    case 'date': {
      const ts = Number(attrs.timestamp);
      if (!Number.isNaN(ts) && ts > 0) {
        const d = new Date(ts);
        const yyyy = d.getUTCFullYear();
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(d.getUTCDate()).padStart(2, '0');
        return `[date:${yyyy}-${mm}-${dd}]`;
      }
      return '[date:invalid]';
    }
    case 'mediaInline': {
      return '[file]';
    }
    case 'inlineExtension': {
      return `[extension:${attrs.extensionKey ?? ''}]`;
    }
    case 'hardBreak': {
      return '\n';
    }
    default: {
      return `[unsupported:${node.type}]`;
    }
  }
}
