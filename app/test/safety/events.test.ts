import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { handleIssueUpdated, parseUpdatedEvent } from '../../src/core/safety/events.js';
import { ensureBaseline } from '../../src/core/safety/versions.js';
import { merge } from '../../src/core/service/merge.js';
import { propose } from '../../src/core/service/propose.js';
import type { DamageFlag, LastWrite, VersionRecord } from '../../src/core/types.js';
import { actorOf, docOf, makeTestEnv } from '../support/builders.js';

describe('events handler and self-write detection (T-E02)', () => {
  function updateIssue(
    env: ReturnType<typeof makeTestEnv>,
    key: string,
    patch: Partial<{ description: ReturnType<typeof docOf>; updated: string }>
  ) {
    const cur = env.jira.getStoredIssue(key)!;
    env.jira.seedIssue({ ...cur, ...patch });
  }

  async function enableSafetyNet(env: ReturnType<typeof makeTestEnv>) {
    await env.store.set(keys.cfg('SW'), {
      schema: 1,
      projectKey: 'SW',
      reviewMode: 'review_all',
      allowSelfMerge: true,
      safetyNetEnabled: true,
      damageRemovedPct: 30,
      retentionDays: 90,
      updatedAt: env.clock.now().toISOString(),
      scan: {},
    });
  }

  it('events: parseUpdatedEvent accepts three payload variants and missing keys', () => {
    const v1 = parseUpdatedEvent({
      issue: { id: '10012', key: 'SW-12', fields: { updated: '2026-12-03T10:00:00.000Z' } },
      atlassianId: 'acc-1',
      selfGenerated: true,
    });
    expect(v1).toEqual({
      issueId: '10012',
      issueKey: 'SW-12',
      actorId: 'acc-1',
      selfGenerated: true,
      jiraUpdated: '2026-12-03T10:00:00.000Z',
    });

    const v2 = parseUpdatedEvent({
      issueId: '10012',
      issueKey: 'SW-12',
      user: { accountId: 'acc-2' },
    });
    expect(v2).toMatchObject({ issueId: '10012', issueKey: 'SW-12', actorId: 'acc-2', selfGenerated: false });

    const v3 = parseUpdatedEvent({
      context: { issue: { id: '10012', key: 'SW-12' } },
      associatedUsers: [{ accountId: 'acc-3' }],
    });
    expect(v3).toMatchObject({ issueId: '10012', issueKey: 'SW-12', actorId: 'acc-3', selfGenerated: false });

    expect(parseUpdatedEvent({})).toEqual({ selfGenerated: false });
    expect(parseUpdatedEvent(null)).toEqual({ selfGenerated: false });
  });

  it('E-G01 An event for an unprotected issue', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const jiraReadsBefore = env.jira.callCounts.getIssue;
    const writesBefore = env.store.callCounts.set + env.store.callCounts.transact;

    const res = await handleIssueUpdated(env.depsFor(''), {
      issue: { id: '10012', key: 'SW-12' },
      atlassianId: 'user-2',
    });

    expect(res).toMatchObject({ skipped: 'unprotected', recorded: false });
    expect(env.jira.callCounts.getIssue).toBe(jiraReadsBefore);
    expect(env.store.callCounts.set + env.store.callCounts.transact).toBe(writesBefore);
  });

  it('events: a self-generated event, a held lock and a pending lastwrite are skipped', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');
    const issue = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, issue, 'button', actorOf('user-1'));

    updateIssue(env, 'SW-12', { description: docOf([]) });

    expect(
      await handleIssueUpdated(deps, { issue: { id: issue.id, key: issue.key }, selfGenerated: true })
    ).toMatchObject({ skipped: 'self_generated', recorded: false });

    await env.store.set(keys.lock(issue.id), { holder: 'h1', at: env.clock.now().toISOString() });
    expect(
      await handleIssueUpdated(deps, { issue: { id: issue.id, key: issue.key } })
    ).toMatchObject({ skipped: 'lock', recorded: false });
    await env.store.delete(keys.lock(issue.id));

    await env.store.set(keys.lastwrite(issue.id), {
      kind: 'merge',
      changesetId: 'cs_1',
      expectedTokens: {},
      status: 'pending',
      startedAt: env.clock.now().toISOString(),
    } satisfies LastWrite);
    expect(
      await handleIssueUpdated(deps, { issue: { id: issue.id, key: issue.key } })
    ).toMatchObject({ skipped: 'lastwrite_pending', recorded: false });
  });

  it("E-G03 The event comes from Redline's own write", async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');

    updateIssue(env, 'SW-12', {
      description: docOf([
        'Keep this intro paragraph.',
        'Delete this entire secret paragraph now to test high risk block deletion safely.',
      ]),
    });
    const baseIssue = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, baseIssue, 'button', actorOf('user-1'));

    // Approve & merge a High-risk delete_block (> 50% text removed!)
    const pRes = await propose(deps, actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'Remove obsolete section',
      changesJson: JSON.stringify([
        { field: 'description', op: 'delete_block', blockText: 'Delete this entire secret paragraph now to test high risk block deletion safely.' },
      ]),
      requestId: 'e-g03-del',
    });
    expect(pRes.riskTier).toBe('high');

    await merge(deps, actorOf('user-1'), {
      changesetId: pRes.changesetId,
      expectedCurrentTokens: {},
      expectedResultTokens: {},
    });

    // Jira delivers the delayed event after lock released & lastwrite finished
    const ev = await handleIssueUpdated(deps, {
      issue: { id: baseIssue.id, key: baseIssue.key },
      atlassianId: 'user-1',
    });
    expect(ev.recorded).toBe(false);
    expect(ev.damaged).toBe(false);
    expect(await env.store.get<DamageFlag>(keys.dmg(baseIssue.id))).toBeUndefined();
  });

  it('events: an event after our own finished write with equal expectedTokens is skipped and a High delete_block the reviewer approved is not flagged', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');
    const baseIssue = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, baseIssue, 'button', actorOf('user-1'));

    // Simulate Redline write where vlast is stale, only lastwrite.expectedTokens matches
    updateIssue(env, 'SW-12', { description: docOf([]) });
    const afterIssue = await deps.jira.asApp().getIssue('SW-12');
    const { tokenOf } = await import('../../src/core/adf/canonical.js');
    await env.store.set(keys.lastwrite(baseIssue.id), {
      kind: 'merge',
      changesetId: 'cs_x',
      expectedTokens: { description: tokenOf('description', afterIssue.description ?? docOf([])) },
      status: 'done',
      startedAt: env.clock.now().toISOString(),
      finishedAt: env.clock.now().toISOString(),
    } satisfies LastWrite);

    const res = await handleIssueUpdated(deps, {
      issue: { id: baseIssue.id, key: baseIssue.key },
      atlassianId: 'user-1',
    });
    expect(res).toMatchObject({ skipped: 'lastwrite_tokens', recorded: false, damaged: false });
    expect(await env.store.get(keys.dmg(baseIssue.id))).toBeUndefined();
  });

  it('E-G12 The safety net is off for the project', async () => {
    const env = makeTestEnv();
    // safetyNetEnabled is false by default
    const deps = env.depsFor('user-1');
    const issue = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, issue, 'button', actorOf('user-1'));
    updateIssue(env, 'SW-12', { description: docOf([]) });

    const res = await handleIssueUpdated(deps, {
      issue: { id: issue.id, key: issue.key },
      atlassianId: 'user-2',
    });
    expect(res).toMatchObject({ skipped: 'disabled', recorded: false });
    // Data kept
    expect(await env.store.get(keys.prot(issue.id))).toBeDefined();
    const vers = await env.store.list<VersionRecord>(keys.prefix('ver', issue.id));
    expect(vers.items.length).toBe(1);
  });

  it('events: the handler never throws and logs one line without issue text', async () => {
    const env = makeTestEnv();
    await enableSafetyNet(env);
    const deps = env.depsFor('user-1');
    const issue = await deps.jira.asUser().getIssue('SW-12');
    await ensureBaseline(deps, issue, 'button', actorOf('user-1'));

    updateIssue(env, 'SW-12', {
      description: docOf(['SUPER_SECRET_ISSUE_CONTENT_DO_NOT_LOG']),
    });
    const okRes = await handleIssueUpdated(deps, {
      issue: { id: issue.id, key: issue.key },
      atlassianId: 'user-2',
    });
    expect(okRes.recorded).toBe(true);
    expect(env.log.entries.length).toBe(1);
    expect(JSON.stringify(env.log.entries)).not.toContain('SUPER_SECRET_ISSUE_CONTENT_DO_NOT_LOG');

    // Inject hard failure on getIssue: handler must catch and never throw
    env.jira.failNext('getIssue', { status: 500, messages: ['Jira down SECRET_ERR'] });
    updateIssue(env, 'SW-12', { description: docOf(['Changed again']) });
    const errRes = await handleIssueUpdated(deps, {
      issue: { id: issue.id, key: issue.key },
      atlassianId: 'user-2',
    });
    expect(errRes.handled).toBe(false);
    expect(JSON.stringify(env.log.entries)).not.toContain('SECRET_ERR');
  });
});
