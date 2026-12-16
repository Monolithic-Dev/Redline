import { describe, expect, it } from 'vitest';
import { MAX_OPS } from '../../src/core/limits.js';
import { keys } from '../../src/core/keys.js';
import { propose } from '../../src/core/service/propose.js';
import type { Changeset } from '../../src/core/types.js';
import { actorOf, docOf, issueWith, makeTestEnv, proposeInput } from '../support/builders.js';

describe('propose service (T-B02)', () => {
  it('propose: nothing is written to Jira (FakeJira putFields count is 0)', async () => {
    const env = makeTestEnv();
    const res = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'req-001' })
    );

    expect(res.status).toBe('proposed');
    expect(res.changesetId).toMatch(/^cs_10012_/);
    expect(env.jira.callCounts.putFields).toBe(0);
    expect(env.jira.writeLog.length).toBe(0);
  });

  it('propose: an unsupported field gives UNSUPPORTED_FIELD', async () => {
    const env = makeTestEnv();
    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: 'Bad field',
        changesJson: JSON.stringify([{ field: 'assignee', op: 'set', value: 'user-2' }]),
      })
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_FIELD' });
  });

  it('E-H01 propose: a result over FIELD_MAX_BYTES gives FIELD_TOO_LARGE with field, bytes and max', async () => {
    const env = makeTestEnv();
    const hugeBlocks = Array.from({ length: 12 }, (_, i) => `Block ${i} ${'x'.repeat(18000)}`);
    env.jira.seedIssue(issueWith({ key: 'SW-13', id: '10013', doc: docOf(hugeBlocks) }));

    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-13',
        rationale: 'Grow over 200KB',
        changesJson: JSON.stringify([
          { field: 'description', op: 'replace_text', find: 'Block 0', replace: 'Updated 0' },
        ]),
      })
    ).rejects.toMatchObject({
      code: 'FIELD_TOO_LARGE',
      details: { field: 'description', max: 200000 },
    });
  });

  it('propose: without a requestId a derived id makes a repeat within five minutes idempotent', async () => {
    const env = makeTestEnv();
    const input = proposeInput({});
    delete input.requestId;

    const first = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);
    expect(first.idempotent).toBe(false);

    env.clock.advance(60);
    const second = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', input);
    expect(second.idempotent).toBe(true);
    expect(second.changesetId).toBe(first.changesetId);
  });

  it('E-A17 Input out of range: empty find, find equal to replace, summary empty or over 255 characters or …', async () => {
    const env = makeTestEnv();

    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: 'Empty find',
        changesJson: JSON.stringify([{ field: 'description', op: 'replace_text', find: '', replace: 'x' }]),
      })
    ).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      details: { issues: expect.arrayContaining([expect.objectContaining({ path: 'changes[0].find' })]) },
    });

    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: 'Equal find/replace',
        changesJson: JSON.stringify([{ field: 'description', op: 'replace_text', find: 'abc', replace: 'abc' }]),
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: 'Long summary',
        changesJson: JSON.stringify([{ field: 'summary', op: 'set', value: 'A'.repeat(256) }]),
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: 'Space in label',
        changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: 'bad label' }]),
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    const tooManyOps = Array.from({ length: MAX_OPS + 1 }, (_, i) => ({
      field: 'labels',
      op: 'add',
      value: `l-${i}`,
    }));
    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: 'Too many ops',
        changesJson: JSON.stringify(tooManyOps),
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('E-A18 An op that does not fit the field (add on description), or a field outside the four', async () => {
    const env = makeTestEnv();
    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: 'Wrong op for field',
        changesJson: JSON.stringify([{ field: 'description', op: 'add', value: 'x' }]),
      })
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_FIELD' });
  });

  it('E-A19 A serialized field, or the changeset record, is over FIELD_MAX_BYTES', async () => {
    const env = makeTestEnv();
    const bigBlocks = Array.from({ length: 12 }, (_, i) => `Para ${i} ${'z'.repeat(18000)}`);
    env.jira.seedIssue(issueWith({ key: 'SW-14', id: '10014', doc: docOf(bigBlocks) }));

    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'panel', {
        issueKey: 'SW-14',
        rationale: 'Oversized field',
        changes: [{ field: 'description', op: 'replace_text', find: 'Para 0', replace: 'New 0' }],
      })
    ).rejects.toMatchObject({ code: 'FIELD_TOO_LARGE' });
  });

  it('E-A21 set priority to a name Jira does not know', async () => {
    const env = makeTestEnv();
    const res = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'Set unknown priority',
      changesJson: JSON.stringify([{ field: 'priority', op: 'set', value: 'UltraUrgent' }]),
    });
    expect(res.status).toBe('proposed');
  });

  it('E-E05 changesJson is not valid JSON, not an array, or has non-object items', async () => {
    const env = makeTestEnv();

    for (const bad of ['{not json', '{"field":"summary"}', '["string-item"]']) {
      await expect(
        propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
          issueKey: 'SW-12',
          rationale: 'Malformed',
          changesJson: bad,
        })
      ).rejects.toMatchObject({
        code: 'INVALID_INPUT',
        details: { issues: expect.any(Array) },
      });
    }
  });

  it('E-E06 The same agent label and person propose again for the same targets', async () => {
    const env = makeTestEnv();
    const p1 = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ agent: 'Planner', requestId: 'r1' })
    );
    const p2 = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ agent: 'Planner', requestId: 'r2', rationale: 'Revised typo' })
    );
    const p3 = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ agent: 'OtherAgent', requestId: 'r3', rationale: 'Different agent' })
    );

    const cs1 = await env.store.get<Changeset>(keys.cs('10012', p1.changesetId));
    const cs2 = await env.store.get<Changeset>(keys.cs('10012', p2.changesetId));
    const cs3 = await env.store.get<Changeset>(keys.cs('10012', p3.changesetId));

    expect(cs1?.status).toBe('superseded');
    expect(cs1?.supersededBy).toBe(p2.changesetId);
    expect(cs2?.status).toBe('proposed');
    expect(cs3?.status).toBe('proposed');
  });

  it('E-E07 An issue has 25 open or 100 total changesets', async () => {
    const env = makeTestEnv();
    for (let i = 0; i < 25; i++) {
      await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: `Proposal ${i}`,
        agent: `agent-${i}`,
        changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: `lbl-${i}` }]),
        requestId: `cap-${i}`,
      });
    }

    await expect(
      propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
        issueKey: 'SW-12',
        rationale: 'Proposal 26',
        agent: 'agent-25',
        changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: 'lbl-25' }]),
        requestId: 'cap-25',
      })
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      message: expect.stringContaining('25'),
      details: { reason: 'cap' },
    });
  });

  it('E-E08 baseTokensJson differs from the current tokens', async () => {
    const env = makeTestEnv();
    const res = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({
        requestId: 'stale-tok-1',
        baseTokensJson: JSON.stringify({ description: '00000000000000000000000000000000' }),
      })
    );
    expect(res.status).toBe('proposed');
    expect(res.nextStep.startsWith('The issue changed since you read it.')).toBe(true);
  });

  it('E-F01 A user with Browse but not Edit', async () => {
    const env = makeTestEnv();
    const res = await propose(
      env.depsFor('viewer-1'),
      actorOf('viewer-1', 'Dave Viewer'),
      'rovo',
      proposeInput({ requestId: 'viewer-prop' })
    );
    expect(res.status).toBe('proposed');
  });

  it('E-F02 A user without Browse', async () => {
    const env = makeTestEnv();
    env.jira.setPermissions('viewer-1', 'SW-12', { browse: false, edit: false });
    await expect(
      propose(
        env.depsFor('viewer-1'),
        actorOf('viewer-1', 'Dave Viewer'),
        'rovo',
        proposeInput({ requestId: 'hidden-prop' })
      )
    ).rejects.toMatchObject({ code: 'ISSUE_NOT_FOUND' });
  });

  it('E-F03 allowSelfMerge is off and the reviewer is the proposer (policy check context)', async () => {
    const env = makeTestEnv();
    await env.store.set(keys.cfg('SW'), {
      schema: 1,
      projectKey: 'SW',
      reviewMode: 'review_all',
      allowSelfMerge: false,
      safetyNetEnabled: false,
      damageRemovedPct: 30,
      retentionDays: 90,
      updatedAt: env.clock.now().toISOString(),
      scan: {},
    });
    const res = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'self-merge-prop' })
    );
    expect(res.status).toBe('proposed');
    expect(res.autoMerged).toBe(false);
  });

  it('E-F05 A non-admin calls settings, export, purge, diagnostics or a project scan', async () => {
    const { needProjectAdmin } = await import('../../src/core/service/authorize.js');
    const env = makeTestEnv();
    await expect(needProjectAdmin(env.depsFor('user-1'), actorOf('user-1'), 'SW')).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      details: { needs: 'project-admin' },
    });
  });
});
