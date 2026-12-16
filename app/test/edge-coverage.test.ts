import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FEATURES, type Features } from '../src/core/features.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const EDGE_CASES_PATH = resolve(HERE, '../../docs/edge-cases.md');
const CHANGES_PATH = resolve(HERE, '../../docs/CHANGES.md');
const TEST_ROOT = HERE;

const TEST_PROOF_FOLDERS = new Set([
  'adf',
  'service',
  'safety',
  'golden',
  'property',
  'interleaving',
  'idempotency',
  'ui',
]);

const LITE_WAIVABLE_PREFIXES = ['E-G', 'E-K', 'E-D09', 'E-D10', 'E-C20', 'E-F05'];

export interface EdgeCaseRow {
  id: string;
  proof: string;
  priority: 'P0' | 'P1' | 'P2';
}

export function parseEdgeCases(markdown: string): EdgeCaseRow[] {
  const rows: EdgeCaseRow[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cols = trimmed
      .split('|')
      .map((c) => c.trim())
      .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
    if (cols.length < 5) continue;
    const id = cols[0] ?? '';
    const proof = (cols[3] ?? '').replace(/`/g, '').trim();
    const priority = (cols[4] ?? '').trim();
    if (!/^E-[A-Z]\d+$/.test(id)) continue;
    if (priority !== 'P0' && priority !== 'P1' && priority !== 'P2') continue;
    rows.push({ id, proof, priority });
  }
  return rows;
}

function collectTestFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'fixtures') continue;
      files.push(...collectTestFiles(full));
    } else if (
      entry.name !== 'edge-coverage.test.ts' &&
      (entry.name.endsWith('.test.ts') || entry.name.endsWith('.spec.ts'))
    ) {
      files.push(full);
    }
  }
  return files;
}

export function canAcceptWaiver(
  row: EdgeCaseRow,
  changesMarkdown: string,
  features: Features
): boolean {
  if (row.priority === 'P2') {
    return new RegExp(`\\b${row.id}\\b`).test(changesMarkdown);
  }

  const hasLiteWaiver = new RegExp(`WAIVED-LITE\\s+${row.id}\\b`).test(changesMarkdown);
  if (!hasLiteWaiver) return false;

  const isLiteWaivable = LITE_WAIVABLE_PREFIXES.some((prefix) => row.id.startsWith(prefix));
  if (!isLiteWaivable) return false;

  if (row.id.startsWith('E-G') || row.id === 'E-D09' || row.id === 'E-D10') {
    return !features.safetyNet;
  }
  if (row.id === 'E-C20') {
    return !features.autoMerge;
  }
  if (row.id.startsWith('E-K') || row.id === 'E-F05') {
    return !features.settingsPage;
  }
  return false;
}

export function evaluateEdgeCoverage(options: {
  rows: EdgeCaseRow[];
  testCorpusText: string;
  changesMarkdown: string;
  features: Features;
}): { checked: EdgeCaseRow[]; missing: string[]; waived: string[] } {
  const checked = options.rows.filter(
    (r) => (r.priority === 'P0' || r.priority === 'P1') && TEST_PROOF_FOLDERS.has(r.proof)
  );
  const missing: string[] = [];
  const waived: string[] = [];

  for (const row of checked) {
    const pattern = new RegExp(`\\b${row.id}\\b`);
    if (pattern.test(options.testCorpusText)) {
      continue;
    }
    if (canAcceptWaiver(row, options.changesMarkdown, options.features)) {
      waived.push(row.id);
      continue;
    }
    missing.push(`${row.id} (${row.priority}, ${row.proof})`);
  }

  return { checked, missing, waived };
}

describe('edge-case coverage gate (T-E07)', () => {
  it('edge-coverage: every P0 and P1 ID with a test-folder proof appears in a test title', () => {
    const edgeMd = readFileSync(EDGE_CASES_PATH, 'utf8');
    const changesMd = readFileSync(CHANGES_PATH, 'utf8');
    const rows = parseEdgeCases(edgeMd);
    expect(rows.length).toBeGreaterThan(80);

    const testCorpusText = collectTestFiles(TEST_ROOT)
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n');

    const result = evaluateEdgeCoverage({
      rows,
      testCorpusText,
      changesMarkdown: changesMd,
      features: FEATURES,
    });

    expect(
      result.missing,
      `Missing P0/P1 edge-case IDs in app/test/: ${result.missing.join(', ')}`
    ).toEqual([]);
  });

  it('edge-coverage: a waiver in docs/CHANGES.md is accepted only for P2 rows (and for Lite-waived groups with the flag off)', () => {
    const fullFeatures: Features = {
      ...FEATURES,
      safetyNet: true,
      autoMerge: true,
      settingsPage: true,
    };
    const liteFeatures: Features = {
      ...FEATURES,
      safetyNet: false,
      autoMerge: false,
      settingsPage: false,
    };

    const p0Row: EdgeCaseRow = { id: 'E-A01', proof: 'adf', priority: 'P0' };
    const p1SafetyRow: EdgeCaseRow = { id: 'E-G05', proof: 'safety', priority: 'P1' };
    const p2Row: EdgeCaseRow = { id: 'E-A12', proof: 'adf', priority: 'P2' };

    const changes = [
      'WAIVED E-A01',
      'WAIVED-LITE E-G05',
      'WAIVED E-A12 for v1 scope',
    ].join('\n');

    // P0 cannot be waived
    expect(canAcceptWaiver(p0Row, changes, fullFeatures)).toBe(false);
    expect(canAcceptWaiver(p0Row, changes, liteFeatures)).toBe(false);

    // P1 Lite-waived group is rejected when Full flag is on, accepted only when flag is off
    expect(canAcceptWaiver(p1SafetyRow, changes, fullFeatures)).toBe(false);
    expect(canAcceptWaiver(p1SafetyRow, changes, liteFeatures)).toBe(true);

    // P2 waiver in CHANGES.md is accepted
    expect(canAcceptWaiver(p2Row, changes, fullFeatures)).toBe(true);
  });
});
