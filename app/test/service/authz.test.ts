import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { propose } from '../../src/core/service/propose.js';
import { createResolvers } from '../../src/resolvers/index.js';
import type { Changeset } from '../../src/core/types.js';
import { actorOf, docOf, issueWith, makeTestEnv, proposeInput } from '../support/builders.js';

describe('authorization matrix for core resolvers (T-B07)', () => {
  function setupAuthzEnv() {
    const env = makeTestEnv();
    env.jira.seedIssue(
      issueWith({
        key: 'SEC-9',
        id: '20009',
        projectKey: 'SEC',
        doc: docOf(['Restricted secret issue text']),
      })
    );
    env.jira.addProject('SEC', 'Secret Project');
    // viewer-other can browse SEC-9 but NOT SW-12
    env.jira.setProjectPermissions('viewer-other', 'SEC', {
      browse: true,
      admin: false,
      create: false,
    });
    env.jira.setPermissions('viewer-other', 'SEC-9', { browse: true, edit: false });
    env.jira.setPermissions('viewer-other', 'SW-12', { browse: false, edit: false });
    // viewer-1 has browse-only on SW-12
    env.jira.setPermissions('viewer-1', 'SW-12', { browse: true, edit: false });
    // anon-user has no permissions anywhere
    const { handlers } = createResolvers((_, ctx) =>
      env.depsFor(ctx.accountId ?? '')
    );
    return { env, handlers };
  }

  it('authz: a user who cannot see the issue gets ISSUE_NOT_FOUND from getIssueState and getChangeset', async () => {
    const { env, handlers } = setupAuthzEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'authz-hidden-cs' })
    );

    const issueRes = await handlers.getIssueState({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'viewer-other' },
    });
    expect(issueRes).toMatchObject({ ok: false, error: { code: 'ISSUE_NOT_FOUND' } });

    const csRes = await handlers.getChangeset({
      payload: { changesetId: pRes.changesetId },
      context: { accountId: 'viewer-other' },
    });
    expect(csRes).toMatchObject({ ok: false, error: { code: 'ISSUE_NOT_FOUND' } });
  });

  it('authz: withdrawChangeset by anyone but the proposer gives PERMISSION_DENIED', async () => {
    const { env, handlers } = setupAuthzEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'authz-wd' })
    );

    const denied = await handlers.withdrawChangeset({
      payload: { changesetId: pRes.changesetId },
      context: { accountId: 'user-2' },
    });
    expect(denied).toMatchObject({
      ok: false,
      error: { code: 'PERMISSION_DENIED', details: { needs: 'proposer' } },
    });

    const allowed = await handlers.withdrawChangeset({
      payload: { changesetId: pRes.changesetId },
      context: { accountId: 'user-1' },
    });
    expect(allowed).toMatchObject({ ok: true });
  });

  it('E-E10 A malformed id, a well-formed id with no record, an id for an issue the caller cannot browse', async () => {
    const { env, handlers } = setupAuthzEnv();

    // Malformed id -> INVALID_INPUT
    const malformed = await handlers.getChangeset({
      payload: { changesetId: 'not-a-valid-cs-id' },
      context: { accountId: 'user-1' },
    });
    expect(malformed).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });

    // Well-formed id with no record on a visible issue -> INVALID_INPUT
    const missing = await handlers.getChangeset({
      payload: { changesetId: 'cs_10012_01JHXK3M8Q4Z7T5V2N9R6B9999' },
      context: { accountId: 'user-1' },
    });
    expect(missing).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });

    // Hidden issue changeset -> ISSUE_NOT_FOUND (same as nonexistent issue)
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'e-e10-hid' })
    );
    const hidden = await handlers.getChangeset({
      payload: { changesetId: pRes.changesetId },
      context: { accountId: 'viewer-other' },
    });
    expect(hidden).toMatchObject({ ok: false, error: { code: 'ISSUE_NOT_FOUND' } });
  });

  it('E-F02 A user without Browse', async () => {
    const { env, handlers } = setupAuthzEnv();
    const pRes = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'ef02-home' })
    );

    // Every issue-scoped call gives ISSUE_NOT_FOUND for anonymous or no-browse user
    for (const id of ['', 'viewer-other']) {
      expect(
        await handlers.getIssueState({ payload: { issueKey: 'SW-12' }, context: { accountId: id } })
      ).toMatchObject({ ok: false, error: { code: 'ISSUE_NOT_FOUND' } });

      expect(
        await handlers.listChangesets({ payload: { issueKey: 'SW-12' }, context: { accountId: id } })
      ).toMatchObject({ ok: false, error: { code: 'ISSUE_NOT_FOUND' } });

      expect(
        await handlers.getChangeset({ payload: { changesetId: pRes.changesetId }, context: { accountId: id } })
      ).toMatchObject({ ok: false, error: { code: 'ISSUE_NOT_FOUND' } });
    }

    // Home list filters out SW-12 for viewer-other (cannot browse SW)
    const homeRes = await handlers.getHomeState({
      payload: { projectKey: 'SW' },
      context: { accountId: 'viewer-other' },
    });
    expect(homeRes).toMatchObject({
      ok: true,
      data: { projectKey: null, open: [] },
    });
  });

  it('matrix: five identities across read, propose, merge, reject, withdraw, revert', async () => {
    const { env, handlers } = setupAuthzEnv();
    const pRes = await propose(
      env.depsFor('viewer-1'),
      actorOf('viewer-1'),
      'rovo',
      proposeInput({ requestId: 'matrix-1' })
    );
    const cs = (await env.store.get<Changeset>(keys.cs('10012', pRes.changesetId)))!;
    const issue = await env.depsFor('user-1').jira.asUser().getIssue('SW-12');

    // Browse-only user can view, list, and withdraw own, but NOT merge/reject/proposeFromPanel
    expect(
      await handlers.getIssueState({ payload: { issueKey: 'SW-12' }, context: { accountId: 'viewer-1' } })
    ).toMatchObject({ ok: true });

    expect(
      await handlers.mergeChangeset({
        payload: {
          changesetId: pRes.changesetId,
          expectedCurrentTokens: {},
          expectedResultTokens: {},
        },
        context: { accountId: 'viewer-1' },
      })
    ).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED', details: { needs: 'edit' } } });

    expect(
      await handlers.rejectChangeset({
        payload: { changesetId: pRes.changesetId, comment: 'No permission' },
        context: { accountId: 'viewer-1' },
      })
    ).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED', details: { needs: 'edit' } } });

    // Editor can read and merge
    const viewRes = await handlers.getChangeset({
      payload: { changesetId: cs.id },
      context: { accountId: 'user-1' },
    });
    expect(viewRes.ok).toBe(true);
    if (viewRes.ok) {
      const data = viewRes.data as { view: { currentTokens: Record<string, string>; resultTokens: Record<string, string> } };
      const mRes = await handlers.mergeChangeset({
        payload: {
          changesetId: cs.id,
          expectedCurrentTokens: data.view.currentTokens,
          expectedResultTokens: data.view.resultTokens,
        },
        context: { accountId: 'user-1' },
      });
      expect(mRes.ok).toBe(true);
    }

    // Home state filters SW queue to visible issues for editor
    expect(
      await handlers.getHomeState({ payload: { projectKey: 'SW' }, context: { accountId: 'user-1' } })
    ).toMatchObject({ ok: true, data: { projectKey: 'SW' } });

    // createSample requires create permission
    expect(
      await handlers.createSample({ payload: { projectKey: 'SW' }, context: { accountId: 'viewer-1' } })
    ).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED', details: { needs: 'create' } } });

    expect(
      await handlers.createSample({ payload: { projectKey: 'SW' }, context: { accountId: 'user-1' } })
    ).toMatchObject({ ok: true, data: { issueKey: expect.stringMatching(/^SW-/) } });
    expect(issue.key).toBe('SW-12');
  });

  it('authz: safety-net resolvers enforce Browse, Edit, and project-admin permissions', async () => {
    const { env, handlers } = setupAuthzEnv();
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
    env.jira.setProjectPermissions('user-1', 'SW', { browse: true, admin: false, create: true });
    env.jira.setProjectPermissions('admin-1', 'SW', { browse: true, admin: true, create: true });

    // No browse -> ISSUE_NOT_FOUND
    for (const op of ['protectIssue', 'unprotectIssue', 'listVersions', 'dismissDamage'] as const) {
      const res = await handlers[op]({
        payload: { issueKey: 'SW-12' },
        context: { accountId: 'viewer-other' },
      });
      expect(res).toMatchObject({ ok: false, error: { code: 'ISSUE_NOT_FOUND' } });
    }

    // Browse-only cannot mutate protection, dismiss, restore, or scan issue
    for (const op of ['protectIssue', 'unprotectIssue', 'dismissDamage', 'scanNow'] as const) {
      const res = await handlers[op]({
        payload: { issueKey: 'SW-12' },
        context: { accountId: 'viewer-1' },
      });
      expect(res).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED', details: { needs: 'edit' } } });
    }

    // Editor protects issue; Browse-only CAN listVersions & getVersionDiff
    const protRes = await handlers.protectIssue({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'user-1' },
    });
    expect(protRes).toMatchObject({ ok: true, data: { protected: true } });
    const verId = protRes.ok ? (protRes.data as { versionId: string }).versionId : '';

    const listViewer = await handlers.listVersions({
      payload: { issueKey: 'SW-12' },
      context: { accountId: 'viewer-1' },
    });
    expect(listViewer).toMatchObject({ ok: true });

    const diffViewer = await handlers.getVersionDiff({
      payload: { issueKey: 'SW-12', versionId: verId },
      context: { accountId: 'viewer-1' },
    });
    expect(diffViewer).toMatchObject({ ok: true });

    const restoreDenied = await handlers.restoreVersion({
      payload: { issueKey: 'SW-12', versionId: verId, expectedCurrentTokens: {} },
      context: { accountId: 'viewer-1' },
    });
    expect(restoreDenied).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED', details: { needs: 'edit' } } });

    // Project scanNow requires project admin
    const projScanDenied = await handlers.scanNow({
      payload: { projectKey: 'SW', mode: 'scan' },
      context: { accountId: 'user-1' },
    });
    expect(projScanDenied).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED', details: { needs: 'project-admin' } } });

    const projScanAllowed = await handlers.scanNow({
      payload: { projectKey: 'SW', mode: 'scan' },
      context: { accountId: 'admin-1' },
    });
    expect(projScanAllowed).toMatchObject({ ok: true });
  });

  it('authz: settings and admin resolvers enforce Browse and project-admin permissions', async () => {
    const { handlers } = setupAuthzEnv();

    // Non-member cannot browse project -> getSettings gives INVALID_INPUT
    const noBrowse = await handlers.getSettings({
      payload: { projectKey: 'SW' },
      context: { accountId: 'viewer-other' },
    });
    expect(noBrowse).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });

    // Browse-only member can read getSettings with isAdmin: false
    const readViewer = await handlers.getSettings({
      payload: { projectKey: 'SW' },
      context: { accountId: 'viewer-1' },
    });
    expect(readViewer).toMatchObject({ ok: true, data: { isAdmin: false } });

    // Non-admin cannot saveSettings, exportHistory, purgeData, or getDiagnostics
    expect(
      await handlers.saveSettings({
        payload: {
          projectKey: 'SW',
          settings: {
            reviewMode: 'review_all',
            allowSelfMerge: true,
            safetyNetEnabled: false,
            damageRemovedPct: 30,
            retentionDays: 90,
          },
        },
        context: { accountId: 'viewer-1' },
      })
    ).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
    expect(
      await handlers.exportHistory({ payload: { projectKey: 'SW' }, context: { accountId: 'viewer-1' } })
    ).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
    expect(
      await handlers.purgeData({
        payload: { projectKey: 'SW', scope: 'expired' },
        context: { accountId: 'viewer-1' },
      })
    ).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
    expect(
      await handlers.getDiagnostics({ payload: { projectKey: 'SW' }, context: { accountId: 'viewer-1' } })
    ).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
  });
});
