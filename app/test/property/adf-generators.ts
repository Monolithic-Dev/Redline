import fc from 'fast-check';
import type { AdfDoc, AdfMark, AdfNode } from '../../src/core/types.js';

export const safeTextArbitrary = fc
  .string({ minLength: 1, maxLength: 50 })
  .filter((s) => !/[\r\n\t\0]/.test(s) && s.trim().length > 0);

export const markArbitrary: fc.Arbitrary<AdfMark> = fc.oneof(
  fc.constant({ type: 'strong' }),
  fc.constant({ type: 'em' }),
  fc.constant({ type: 'code' }),
  fc.constant({ type: 'strike' }),
  fc.webUrl().map((url) => ({ type: 'link', attrs: { href: url } }))
);

export const textNodeArbitrary: fc.Arbitrary<AdfNode> = fc
  .tuple(safeTextArbitrary, fc.array(markArbitrary, { maxLength: 2 }))
  .map(([text, marks]) => ({
    type: 'text',
    text,
    ...(marks.length > 0 ? { marks } : {}),
  }));

export const paragraphArbitrary: fc.Arbitrary<AdfNode> = fc
  .array(textNodeArbitrary, { minLength: 1, maxLength: 4 })
  .map((content) => ({
    type: 'paragraph',
    content,
  }));

export const headingArbitrary: fc.Arbitrary<AdfNode> = fc
  .tuple(
    fc.integer({ min: 1, max: 6 }),
    fc.array(textNodeArbitrary, { minLength: 1, maxLength: 2 })
  )
  .map(([level, content]) => ({
    type: 'heading',
    attrs: { level },
    content,
  }));

export const codeBlockArbitrary: fc.Arbitrary<AdfNode> = safeTextArbitrary.map((code) => ({
  type: 'codeBlock',
  attrs: { language: 'javascript' },
  content: [{ type: 'text', text: code }],
}));

export const ruleArbitrary: fc.Arbitrary<AdfNode> = fc.constant({
  type: 'rule',
});

export const blockArbitrary: fc.Arbitrary<AdfNode> = fc.oneof(
  paragraphArbitrary,
  headingArbitrary,
  codeBlockArbitrary,
  ruleArbitrary
);

export const adfDocArbitrary: fc.Arbitrary<AdfDoc> = fc
  .array(blockArbitrary, { minLength: 1, maxLength: 10 })
  .map((content) => ({
    version: 1,
    type: 'doc',
    content,
  }));
