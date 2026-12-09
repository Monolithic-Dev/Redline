import { kvs, WhereConditions, type ListResult, type Result } from '@forge/kvs';
import { KVS_PAGE } from '../core/limits.js';
import type { Store } from '../core/ports.js';

function isAlreadyExistsError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as {
    code?: string;
    message?: string;
    responseDetails?: { status?: number };
    status?: number;
  };
  if (e.code === 'KEY_ALREADY_EXISTS' || e.code === 'FAIL_IF_EXISTS') return true;
  if (e.responseDetails?.status === 409 || e.status === 409) return true;
  if (typeof e.message === 'string' && /already exists|FAIL_IF_EXISTS|409/i.test(e.message)) {
    return true;
  }
  return false;
}

export class ForgeKvsStore implements Store {
  constructor(private readonly client: Pick<typeof kvs, 'get' | 'set' | 'delete' | 'query' | 'transact'> = kvs) {}

  async get<T>(key: string): Promise<T | undefined> {
    return this.client.get<T>(key);
  }

  async set(key: string, value: unknown, o?: { ttlSeconds?: number }): Promise<void> {
    if (o?.ttlSeconds !== undefined) {
      await this.client.set(key, value, {
        ttl: { value: o.ttlSeconds, unit: 'SECONDS' },
      });
    } else {
      await this.client.set(key, value);
    }
  }

  async putIfAbsent(key: string, value: unknown, o?: { ttlSeconds?: number }): Promise<boolean> {
    try {
      await this.client.set(key, value, {
        keyPolicy: 'FAIL_IF_EXISTS',
        ...(o?.ttlSeconds !== undefined
          ? { ttl: { value: o.ttlSeconds, unit: 'SECONDS' as const } }
          : {}),
      });
      return true;
    } catch (err) {
      if (isAlreadyExistsError(err)) {
        return false;
      }
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.delete(key);
  }

  async list<T>(
    prefix: string,
    o?: { limit?: number; cursor?: string }
  ): Promise<{ items: { key: string; value: T }[]; nextCursor?: string }> {
    const limit = Math.max(1, Math.min(o?.limit ?? KVS_PAGE, KVS_PAGE));
    let query = this.client
      .query()
      .where('key', WhereConditions.beginsWith(prefix))
      .limit(limit);
    if (o?.cursor) {
      query = query.cursor(o.cursor);
    }
    const res = (await query.getMany<T>()) as ListResult<T>;
    return {
      items: res.results.map((r: Result<T>) => ({ key: r.key, value: r.value })),
      ...(res.nextCursor ? { nextCursor: res.nextCursor } : {}),
    };
  }

  async transact(
    ops: Array<{ op: 'set'; key: string; value: unknown; ttlSeconds?: number } | { op: 'delete'; key: string }>
  ): Promise<void> {
    if (ops.length === 0) return;
    if (ops.length > 25) {
      throw new Error(`KVS transact exceeds 25 operations (got ${ops.length})`);
    }
    let tx = this.client.transact();
    for (const item of ops) {
      if (item.op === 'set') {
        tx = tx.set(
          item.key,
          item.value,
          undefined,
          item.ttlSeconds !== undefined
            ? { ttl: { value: item.ttlSeconds, unit: 'SECONDS' } }
            : undefined
        );
      } else {
        tx = tx.delete(item.key);
      }
    }
    await tx.execute();
  }
}
