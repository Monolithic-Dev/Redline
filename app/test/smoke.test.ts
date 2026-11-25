import { describe, it, expect } from 'vitest';
import * as canonical from '../src/core/adf/canonical.js';
import * as blocks from '../src/core/adf/blocks.js';
import * as resolve from '../src/core/adf/resolve.js';
import * as apply from '../src/core/adf/apply.js';
import * as markdown from '../src/core/adf/markdown.js';
import * as diff from '../src/core/adf/diff.js';
import * as preserve from '../src/core/adf/preserve.js';
import * as risk from '../src/core/adf/risk.js';
import * as patches from '../src/core/adf/patches.js';
import * as merge from '../src/core/adf/merge.js';

describe('smoke', () => {
  it('smoke: the test runner runs', () => {
    expect(1 + 1).toBe(2);
  });

  it('smoke: all phase 2 adf modules are exported', () => {
    expect(canonical.canonicalJson).toBeDefined();
    expect(blocks.blocksOf).toBeDefined();
    expect(resolve.resolveOp).toBeDefined();
    expect(apply.applyResolved).toBeDefined();
    expect(markdown.markdownToAdf).toBeDefined();
    expect(diff.diffFields).toBeDefined();
    expect(preserve.preserveReport).toBeDefined();
    expect(risk.assessRisk).toBeDefined();
    expect(patches.derivePatches).toBeDefined();
    expect(merge.planMerge).toBeDefined();
  });
});
