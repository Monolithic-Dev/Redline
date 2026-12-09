import { describe, expect, it } from 'vitest';
import { ForgeKvsStore } from '../../src/adapters/forge-kvs.js';
import { KVS_PAGE } from '../../src/core/limits.js';

describe('ForgeKvsStore adapter (T-B06)', () => {
  it('forge-kvs: putIfAbsent returns false when the key exists', async () => {
    let calls = 0;
    const mockKvs = {
      get: async () => undefined,
      set: async (_key: string, _val: unknown, opts?: { keyPolicy?: string; ttl?: unknown }) => {
        calls++;
        if (opts?.keyPolicy === 'FAIL_IF_EXISTS' && calls > 1) {
          const err = Object.assign(new Error('Key already exists'), {
            responseDetails: { status: 409 },
          });
          throw err;
        }
      },
      delete: async () => {},
      query: () => ({
        where: () => ({
          limit: () => ({
            cursor: () => ({ getMany: async () => ({ results: [] }) }),
            getMany: async () => ({ results: [] }),
          }),
        }),
      }),
      transact: () => ({
        set: function () {
          return this;
        },
        delete: function () {
          return this;
        },
        execute: async () => {},
      }),
    };

    const store = new ForgeKvsStore(mockKvs as never);
    expect(await store.putIfAbsent('req:1', { a: 1 }, { ttlSeconds: 60 })).toBe(true);
    expect(await store.putIfAbsent('req:1', { a: 2 }, { ttlSeconds: 60 })).toBe(false);
  });

  it('forge-kvs: list uses beginsWith and the KVS_PAGE limit', async () => {
    let recordedLimit = 0;
    let recordedCursor: string | undefined;

    const builder = {
      where: (_prop: string, cond: { condition: string; values: unknown[] }) => {
        expect(cond.condition).toBe('BEGINS_WITH');
        expect(cond.values[0]).toBe('cs:10012:');
        return builder;
      },
      limit: (n: number) => {
        recordedLimit = n;
        return builder;
      },
      cursor: (c: string) => {
        recordedCursor = c;
        return builder;
      },
      getMany: async () => ({
        results: [{ key: 'cs:10012:cs_1', value: { id: 'cs_1' } }],
        nextCursor: 'next-tok',
      }),
    };

    const mockKvs = {
      get: async () => undefined,
      set: async () => {},
      delete: async () => {},
      query: () => builder,
      transact: () => ({
        set: function () {
          return this;
        },
        delete: function () {
          return this;
        },
        execute: async () => {},
      }),
    };

    const store = new ForgeKvsStore(mockKvs as never);
    const page = await store.list('cs:10012:', { limit: 100, cursor: 'c0' });
    expect(recordedLimit).toBe(KVS_PAGE);
    expect(recordedCursor).toBe('c0');
    expect(page.items.length).toBe(1);
    expect(page.nextCursor).toBe('next-tok');
  });
});
