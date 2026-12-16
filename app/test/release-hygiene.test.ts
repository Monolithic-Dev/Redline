import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONTRACT_VERSION } from '../src/core/version.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(HERE, '..');
const ROOT_DIR = resolve(APP_DIR, '..');

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'build' || entry.name === 'dist') continue;
      out.push(...walkFiles(full));
    } else if (/\.(ts|tsx|js|mjs|cjs|yml|yaml|md|json)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('release hygiene, honest limits, and license checks (T-F02, T-F06)', () => {
  it('LICENSE is MIT and package.json version matches CONTRACT_VERSION', () => {
    const license = readFileSync(resolve(ROOT_DIR, 'LICENSE'), 'utf8');
    expect(license).toContain('MIT License');

    const pkg = JSON.parse(readFileSync(resolve(APP_DIR, 'package.json'), 'utf8')) as {
      version: string;
      license?: string;
    };
    expect(pkg.license).toBe('MIT');
    expect(pkg.version).toBe(CONTRACT_VERSION);
  });

  it('T-F02: Honest limits sentence 1 matches word for word across README.md, strings.ts, and submission.md', () => {
    const firstSentence =
      'Redline reviews changes that come through it: from the Redline panel, Redline Assistant or an MCP client.';

    const readme = readFileSync(resolve(ROOT_DIR, 'README.md'), 'utf8');
    const stringsTs = readFileSync(resolve(APP_DIR, 'static/panel/src/strings.ts'), 'utf8');
    const submission = readFileSync(resolve(ROOT_DIR, 'docs/submission.md'), 'utf8');

    expect(readme.split(firstSentence).length - 1).toBe(1);
    expect(stringsTs.split(firstSentence).length - 1).toBe(1);
    expect(submission.split(firstSentence).length - 1).toBe(1);
  });

  it('T-F02: README.md contains zero FILL markers and zero banned never-say claims', () => {
    const readme = readFileSync(resolve(ROOT_DIR, 'README.md'), 'utf8');
    expect(readme).not.toMatch(/\[FILL/i);

    const bannedPhrases = [
      /\bprevents edits\b/i,
      /\bblocks all\b/i,
      /\bsecure by design\b/i,
      /\bguarantees\b/i,
      /\benterprise-grade\b/i,
      /\bAI-powered\b/i,
      /\bzero data loss\b/i,
      /\bnobody has built\b/i,
    ];
    for (const pattern of bannedPhrases) {
      expect(readme, `README matched banned phrase ${pattern}`).not.toMatch(pattern);
    }
  });

  it('T-F06: source and UI files contain zero dangerous DOM/eval sinks and zero leaked secret prefixes', () => {
    const codeDirs = [
      resolve(APP_DIR, 'src'),
      resolve(APP_DIR, 'static/panel/src'),
      resolve(APP_DIR, 'static/settings/src'),
      resolve(APP_DIR, 'bench'),
    ];
    const dangerousRe = /dangerouslySetInnerHTML|\.innerHTML\b|\beval\s*\(|new\s+Function\s*\(/;
    const secretRe = /ATATT[A-Za-z0-9_-]{10,}|ghp_[A-Za-z0-9]{10,}|FORGE_API_TOKEN\s*=\s*\S+|JIRA_API_TOKEN\s*=\s*\S+/;

    for (const dir of codeDirs) {
      for (const file of walkFiles(dir)) {
        const text = readFileSync(file, 'utf8');
        expect(text, `Dangerous sink in ${file}`).not.toMatch(dangerousRe);
        expect(text, `Secret prefix in ${file}`).not.toMatch(secretRe);
      }
    }
  });
});
