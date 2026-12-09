import { describe, expect, it } from 'vitest';
import { KVS_PAGE } from '../../src/core/limits.js';
import { MemoryStore } from './memory-store.js';
import { FakeJira } from './fake-jira.js';
import { FakeClock } from './fixtures.js';
import { issueWith } from './builders.js';

describe('test support: MemoryStore and FakeJira (T-B01)', () => {
  it('memory-store: putIfAbsent returns false for an existing live key', async () => {
    const clock = new FakeClock();
    const store = new MemoryStore(clock);

    expect(await store.putIfAbsent('req:r1', { v: 1 })).toBe(true);
    expect(await store.putIfAbsent('req:r1', { v: 2 })).toBe(false);
    expect(await store.get<{ v: number }>('req:r1')).toEqual({ v: 1 });
  });

  it('memory-store: a ttl key disappears after FakeClock.advance', async () => {
    const clock = new FakeClock();
    const store = new MemoryStore(clock);

    await store.set('lock:10012', { holder: 'c1' }, { ttlSeconds: 90 });
    expect(await store.get('lock:10012')).toEqual({ holder: 'c1' });

    clock.advance(89);
    expect(await store.get('lock:10012')).toEqual({ holder: 'c1' });

    clock.advance(1);
    expect(await store.get('lock:10012')).toBeUndefined();
    expect(await store.putIfAbsent('lock:10012', { holder: 'c2' }, { ttlSeconds: 90 })).toBe(true);
  });

  it('memory-store: list pages at KVS_PAGE and returns nextCursor', async () => {
    const clock = new FakeClock();
    const store = new MemoryStore(clock);

    for (let i = 0; i < KVS_PAGE + 5; i++) {
      await store.set(`item:${String(i).padStart(2, '0')}`, { i });
    }

    const p1 = await store.list<{ i: number }>('item:');
    expect(p1.items.length).toBe(KVS_PAGE);
    expect(p1.nextCursor).toBeDefined();

    const p2 = await store.list<{ i: number }>('item:', { cursor: p1.nextCursor });
    expect(p2.items.length).toBe(5);
    expect(p2.nextCursor).toBeUndefined();
  });

  it('memory-store: transact is all-or-nothing and rejects more than 25 operations', async () => {
    const clock = new FakeClock();
    const store = new MemoryStore(clock);

    await store.set('k1', 'before');
    await expect(
      store.transact([
        { op: 'set', key: 'k1', value: 'after' },
        { op: 'set', key: 'k1', value: 'dup' },
      ])
    ).rejects.toThrow(/duplicate/i);
    expect(await store.get('k1')).toBe('before');

    const tooMany = Array.from({ length: 26 }, (_, i) => ({
      op: 'set' as const,
      key: `bulk:${i}`,
      value: i,
    }));
    await expect(store.transact(tooMany)).rejects.toThrow(/25/);
    expect(await store.get('bulk:0')).toBeUndefined();
  });

  it('fake-jira: updated changes on every write and not on a read', async () => {
    const clock = new FakeClock();
    const jira = new FakeJira(clock);
    jira.seedIssue(issueWith({ key: 'SW-12', id: '10012' }));

    const client = jira.forUser('user-1').asUser();
    const t0 = await client.getUpdated('SW-12');
    const snap1 = await client.getIssue('SW-12');
    expect(snap1.updated).toBe(t0);

    await client.putFields('SW-12', { summary: 'Updated summary' });
    const t1 = await client.getUpdated('SW-12');
    expect(t1).not.toBe(t0);

    const log = await client.getChangelogSince('SW-12', t0);
    expect(log.length).toBe(1);
    expect(log[0]?.fields).toEqual(['summary']);
  });

  it('fake-jira: a hook can edit the issue between two chosen calls', async () => {
    const clock = new FakeClock();
    const jira = new FakeJira(clock);
    jira.seedIssue(issueWith({ key: 'SW-12', id: '10012', summary: 'Initial' }));

    jira.setHooks({
      beforePreWriteCheck: (key) => {
        jira.editAsColleague(key, 'user-2', { summary: 'Colleague edit' });
      },
    });

    const client = jira.forUser('user-1').asUser();
    const t0 = (await client.getIssue('SW-12')).updated;
    const tBeforeWrite = await client.getUpdated('SW-12');
    expect(tBeforeWrite).not.toBe(t0);
    expect((await client.getIssue('SW-12')).summary).toBe('Colleague edit');
  });

  it('fake-jira: a user without edit permission gets a 403 on putFields', async () => {
    const clock = new FakeClock();
    const jira = new FakeJira(clock);
    jira.seedIssue(issueWith({ key: 'SW-12', id: '10012' }));

    const viewer = jira.forUser('viewer-1').asUser();
    await expect(viewer.putFields('SW-12', { summary: 'Denied' })).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      status: 403,
    });
  });

  it('fake-jira: the call counter counts putFields separately from getIssue', async () => {
    const clock = new FakeClock();
    const jira = new FakeJira(clock);
    jira.seedIssue(issueWith({ key: 'SW-12', id: '10012' }));

    const client = jira.forUser('user-1').asUser();
    await client.getIssue('SW-12');
    await client.getIssue('SW-12');
    await client.putFields('SW-12', { labelsAdd: ['triage'] });

    expect(jira.callCounts.getIssue).toBe(2);
    expect(jira.callCounts.putFields).toBe(1);
  });
});
