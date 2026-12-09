import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Clock, IdGen, Logger } from '../../src/core/ports.js';
import type { AdfDoc } from '../../src/core/types.js';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const HERE = dirname(fileURLToPath(import.meta.url));
const ADF_FIXTURES_DIR = resolve(HERE, '../fixtures/adf');

export class FakeClock implements Clock {
  private ms: number;

  constructor(initialIso = '2026-12-01T10:00:00.000Z') {
    this.ms = Date.parse(initialIso);
  }

  now(): Date {
    return new Date(this.ms);
  }

  advance(seconds: number): void {
    this.ms += seconds * 1000;
  }

  set(iso: string): void {
    this.ms = Date.parse(iso);
  }
}

export class SeqIds implements IdGen {
  private seq = 1;

  constructor(start = 1) {
    this.seq = start;
  }

  ulid(): string {
    const n = this.seq++;
    let out = '';
    let v = n;
    for (let i = 0; i < 10; i++) {
      out = CROCKFORD[v % 32] + out;
      v = Math.floor(v / 32);
    }
    return `01JHXK3M8Q4Z7T5V${out}`;
  }
}

export class SilentLogger implements Logger {
  public readonly entries: Array<{ level: 'info' | 'error'; data: Record<string, unknown> }> = [];

  info(o: Record<string, unknown>): void {
    this.entries.push({ level: 'info', data: o });
  }

  error(o: Record<string, unknown>): void {
    this.entries.push({ level: 'error', data: o });
  }
}

export function loadFixture(prefix: string): AdfDoc {
  const files = readdirSync(ADF_FIXTURES_DIR);
  const match = files.find((f) => f.startsWith(`${prefix}-`) || f === `${prefix}.json`);
  if (!match) {
    throw new Error(`Fixture not found for ${prefix} in ${ADF_FIXTURES_DIR}`);
  }
  const raw = readFileSync(join(ADF_FIXTURES_DIR, match), 'utf8');
  return JSON.parse(raw) as AdfDoc;
}
