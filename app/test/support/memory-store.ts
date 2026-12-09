import { KVS_PAGE } from '../../src/core/limits.js';
import type { Clock, Store } from '../../src/core/ports.js';

interface Entry {
  value: unknown;
  expiresAtMs?: number;
}

export type StoreOpName = 'get' | 'set' | 'putIfAbsent' | 'delete' | 'list' | 'transact';

function cloneValue<T>(v: T): T {
  if (v === undefined) return v;
  return JSON.parse(JSON.stringify(v)) as T;
}

export class MemoryStore implements Store {
  private readonly map = new Map<string, Entry>();
  private readonly failures = new Map<StoreOpName, Error>();
  public readonly callCounts: Record<StoreOpName, number> = {
    get: 0,
    set: 0,
    putIfAbsent: 0,
    delete: 0,
    list: 0,
    transact: 0,
  };
  private onAfterSetHook?: (key: string, value: unknown) => Promise<void> | void;

  constructor(private readonly clock: Clock) {}

  failNext(opName: StoreOpName, err?: Error): void {
    this.failures.set(opName, err ?? new Error(`Simulated store failure on ${opName}`));
  }

  setOnAfterSet(hook?: (key: string, value: unknown) => Promise<void> | void): void {
    this.onAfterSetHook = hook;
  }

  private consumeFailure(opName: StoreOpName): void {
    const err = this.failures.get(opName);
    if (err) {
      this.failures.delete(opName);
      throw err;
    }
  }

  private isLive(key: string, entry: Entry): boolean {
    if (entry.expiresAtMs !== undefined && this.clock.now().getTime() >= entry.expiresAtMs) {
      this.map.delete(key);
      return false;
    }
    return true;
  }

  private writeEntry(key: string, value: unknown, ttlSeconds?: number): void {
    if (key.length > 500) {
      throw new Error(`KVS key exceeds 500 chars: ${key.length}`);
    }
    const serialized = JSON.stringify(value);
    if (serialized !== undefined && Buffer.byteLength(serialized, 'utf8') > 240 * 1024) {
      throw new Error('KVS value exceeds 240 KiB');
    }
    const expiresAtMs =
      ttlSeconds !== undefined ? this.clock.now().getTime() + ttlSeconds * 1000 : undefined;
    this.map.set(key, {
      value: cloneValue(value),
      ...(expiresAtMs !== undefined ? { expiresAtMs } : {}),
    });
  }

  async get<T>(key: string): Promise<T | undefined> {
    this.callCounts.get++;
    this.consumeFailure('get');
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (!this.isLive(key, entry)) return undefined;
    return cloneValue(entry.value) as T;
  }

  async set(key: string, value: unknown, o?: { ttlSeconds?: number }): Promise<void> {
    this.callCounts.set++;
    this.consumeFailure('set');
    this.writeEntry(key, value, o?.ttlSeconds);
    if (this.onAfterSetHook) {
      await this.onAfterSetHook(key, value);
    }
  }

  async putIfAbsent(key: string, value: unknown, o?: { ttlSeconds?: number }): Promise<boolean> {
    this.callCounts.putIfAbsent++;
    this.consumeFailure('putIfAbsent');
    const existing = this.map.get(key);
    if (existing && this.isLive(key, existing)) {
      return false;
    }
    this.writeEntry(key, value, o?.ttlSeconds);
    return true;
  }

  async delete(key: string): Promise<void> {
    this.callCounts.delete++;
    this.consumeFailure('delete');
    this.map.delete(key);
  }

  async list<T>(
    prefix: string,
    o?: { limit?: number; cursor?: string }
  ): Promise<{ items: { key: string; value: T }[]; nextCursor?: string }> {
    this.callCounts.list++;
    this.consumeFailure('list');
    const limit = Math.max(1, Math.min(o?.limit ?? KVS_PAGE, KVS_PAGE));
    const offset = o?.cursor ? Number.parseInt(o.cursor, 10) : 0;
    const start = Number.isFinite(offset) && offset >= 0 ? offset : 0;

    const matchingKeys: string[] = [];
    for (const [k, entry] of Array.from(this.map.entries())) {
      if (k.startsWith(prefix) && this.isLive(k, entry)) {
        matchingKeys.push(k);
      }
    }
    matchingKeys.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    const slice = matchingKeys.slice(start, start + limit);
    const items = slice.map((k) => {
      const entry = this.map.get(k)!;
      return { key: k, value: cloneValue(entry.value) as T };
    });

    const nextIdx = start + slice.length;
    const nextCursor = nextIdx < matchingKeys.length ? String(nextIdx) : undefined;
    return { items, ...(nextCursor !== undefined ? { nextCursor } : {}) };
  }

  async transact(
    ops: Array<{ op: 'set'; key: string; value: unknown; ttlSeconds?: number } | { op: 'delete'; key: string }>
  ): Promise<void> {
    this.callCounts.transact++;
    this.consumeFailure('transact');
    if (ops.length > 25) {
      throw new Error(`KVS transact exceeds maximum of 25 operations (got ${ops.length})`);
    }
    const seen = new Set<string>();
    let totalBytes = 0;
    for (const op of ops) {
      if (seen.has(op.key)) {
        throw new Error(`KVS transact duplicate key: ${op.key}`);
      }
      seen.add(op.key);
      if (op.op === 'set') {
        if (op.key.length > 500) {
          throw new Error(`KVS key exceeds 500 chars: ${op.key.length}`);
        }
        const serialized = JSON.stringify(op.value);
        if (serialized !== undefined) {
          const bytes = Buffer.byteLength(serialized, 'utf8');
          if (bytes > 240 * 1024) {
            throw new Error(`KVS value exceeds 240 KiB for key ${op.key}`);
          }
          totalBytes += bytes;
        }
      }
    }
    if (totalBytes > 4 * 1024 * 1024) {
      throw new Error('KVS transact exceeds 4 MB');
    }

    for (const op of ops) {
      if (op.op === 'set') {
        this.writeEntry(op.key, op.value, op.ttlSeconds);
      } else {
        this.map.delete(op.key);
      }
    }
  }

  keys(): string[] {
    return Array.from(this.map.keys()).sort();
  }

  clear(): void {
    this.map.clear();
  }
}
