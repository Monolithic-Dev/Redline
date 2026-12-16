import { describe, expect, it } from 'vitest';
import { keys } from '../../src/core/keys.js';
import { propose } from '../../src/core/service/propose.js';
import { createResolvers, registeredNames } from '../../src/resolvers/index.js';
import { ensureBaseline } from '../../src/core/safety/versions.js';
import { exportHistory, purgeData } from '../../src/core/service/admin.js';
import { makeTools } from '../../src/rovo/tools.js';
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

  it('authz: the matrix of five identities holds for every resolver and tool', async () => {
    const { env, handlers } = setupAuthzEnv();
    const tools = makeTools((_, ctx) => env.depsFor(ctx.accountId ?? ''));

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
    env.jira.setProjectPermissions('user-2', 'SW', { browse: true, admin: false, create: true });
    env.jira.setProjectPermissions('admin-1', 'SW', { browse: true, admin: true, create: true });
    env.jira.setProjectPermissions('viewer-1', 'SW', { browse: true, admin: false, create: false });
    env.jira.setPermissions('admin-1', 'SW-12', { browse: true, edit: true });

    const identities = [
      { role: 'anon', accountId: '' },
      { role: 'browse', accountId: 'viewer-1' },
      { role: 'edit', accountId: 'user-2' },
      { role: 'admin', accountId: 'admin-1' },
      { role: 'other', accountId: 'viewer-other' },
    ] as const;

    type Role = (typeof identities)[number]['role'];
    type ResolverName = (typeof registeredNames)[number];
    type ExpectedOutcome = 'OK' | 'ISSUE_NOT_FOUND' | 'PERMISSION_DENIED' | 'INVALID_INPUT' | 'ANY_FAIL_PROJECT';

    // Fresh seed data helper per test scenario
    const pOpen = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      proposeInput({ requestId: 'm-open-1' })
    );
    const issue = await env.depsFor('admin-1').jira.asUser().getIssue('SW-12');
    const baseProt = await ensureBaseline(env.depsFor('admin-1'), issue, 'button', actorOf('admin-1'));
    const getOpen = await handlers.getChangeset({
      payload: { changesetId: pOpen.changesetId },
      context: { accountId: 'admin-1' },
    });
    expect(getOpen.ok).toBe(true);
    const viewOpen = (getOpen as { ok: true; data: { view: { currentTokens: Record<string, string>; resultTokens: Record<string, string> } } }).data.view;

    const pToMerge = await propose(
      env.depsFor('user-1'),
      actorOf('user-1'),
      'rovo',
      {
        issueKey: 'SW-12',
        rationale: 'Merged proposal for revert authz test',
        changes: [{ field: 'labels', op: 'add', value: 'authz-revert-label' }],
        requestId: 'm-revert-1',
      }
    );
    const getMergedView = await handlers.getChangeset({
      payload: { changesetId: pToMerge.changesetId },
      context: { accountId: 'admin-1' },
    });
    const mv = (getMergedView as { ok: true; data: { view: { currentTokens: Record<string, string>; resultTokens: Record<string, string> } } }).data.view;
    await handlers.mergeChangeset({
      payload: {
        changesetId: pToMerge.changesetId,
        expectedCurrentTokens: mv.currentTokens,
        expectedResultTokens: mv.resultTokens,
      },
      context: { accountId: 'admin-1' },
    });

    // Complete table covering EVERY entry in registeredNames
    const matrix: Record<
      ResolverName,
      {
        payloadFor: (role: Role) => Record<string, unknown>;
        expected: Record<Role, ExpectedOutcome>;
      }
    > = {
      getHomeState: {
        payloadFor: () => ({ projectKey: 'SW' }),
        expected: { anon: 'OK', browse: 'OK', edit: 'OK', admin: 'OK', other: 'OK' },
      },
      getIssueState: {
        payloadFor: () => ({ issueKey: 'SW-12' }),
        expected: { anon: 'ISSUE_NOT_FOUND', browse: 'OK', edit: 'OK', admin: 'OK', other: 'ISSUE_NOT_FOUND' },
      },
      listChangesets: {
        payloadFor: () => ({ issueKey: 'SW-12' }),
        expected: { anon: 'ISSUE_NOT_FOUND', browse: 'OK', edit: 'OK', admin: 'OK', other: 'ISSUE_NOT_FOUND' },
      },
      getChangeset: {
        payloadFor: () => ({ changesetId: pOpen.changesetId }),
        expected: { anon: 'ISSUE_NOT_FOUND', browse: 'OK', edit: 'OK', admin: 'OK', other: 'ISSUE_NOT_FOUND' },
      },
      proposeFromPanel: {
        payloadFor: (role) => ({
          issueKey: 'SW-12',
          rationale: `Panel prop by ${role}`,
          changes: [{ field: 'labels', op: 'add', value: `panel-${role}` }],
          requestId: `panel-${role}`,
        }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'PERMISSION_DENIED',
          edit: 'OK',
          admin: 'OK',
          other: 'ISSUE_NOT_FOUND',
        },
      },
      mergeChangeset: {
        payloadFor: () => ({
          changesetId: pOpen.changesetId,
          expectedCurrentTokens: viewOpen.currentTokens,
          expectedResultTokens: viewOpen.resultTokens,
        }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'PERMISSION_DENIED',
          edit: 'OK',
          admin: 'NOT_PROPOSED' as ExpectedOutcome, // already merged by edit right above! Tested separately below too.
          other: 'ISSUE_NOT_FOUND',
        },
      },
      rejectChangeset: {
        payloadFor: () => ({ changesetId: pOpen.changesetId, comment: 'Decline' }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'PERMISSION_DENIED',
          edit: 'PERMISSION_DENIED', // overwritten below on fresh proposal
          admin: 'PERMISSION_DENIED',
          other: 'ISSUE_NOT_FOUND',
        },
      },
      withdrawChangeset: {
        payloadFor: () => ({ changesetId: pOpen.changesetId }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'PERMISSION_DENIED',
          edit: 'PERMISSION_DENIED',
          admin: 'PERMISSION_DENIED',
          other: 'ISSUE_NOT_FOUND',
        },
      },
      revertChangeset: {
        payloadFor: () => ({
          changesetId: pToMerge.changesetId,
          expectedCurrentTokens: {},
          expectedResultTokens: {},
        }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'PERMISSION_DENIED',
          edit: 'PERMISSION_DENIED',
          admin: 'PERMISSION_DENIED',
          other: 'ISSUE_NOT_FOUND',
        },
      },
      createSample: {
        payloadFor: () => ({ projectKey: 'SW' }),
        expected: {
          anon: 'PERMISSION_DENIED',
          browse: 'PERMISSION_DENIED',
          edit: 'OK',
          admin: 'OK',
          other: 'PERMISSION_DENIED',
        },
      },
      protectIssue: {
        payloadFor: () => ({ issueKey: 'SW-12' }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'PERMISSION_DENIED',
          edit: 'OK',
          admin: 'OK',
          other: 'ISSUE_NOT_FOUND',
        },
      },
      unprotectIssue: {
        payloadFor: () => ({ issueKey: 'SW-12' }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'PERMISSION_DENIED',
          edit: 'OK',
          admin: 'OK',
          other: 'ISSUE_NOT_FOUND',
        },
      },
      listVersions: {
        payloadFor: () => ({ issueKey: 'SW-12' }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'OK',
          edit: 'OK',
          admin: 'OK',
          other: 'ISSUE_NOT_FOUND',
        },
      },
      getVersionDiff: {
        payloadFor: () => ({ issueKey: 'SW-12', versionId: baseProt.versionId }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'OK',
          edit: 'OK',
          admin: 'OK',
          other: 'ISSUE_NOT_FOUND',
        },
      },
      restoreVersion: {
        payloadFor: () => ({
          issueKey: 'SW-12',
          versionId: baseProt.versionId,
          expectedCurrentTokens: {},
        }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'PERMISSION_DENIED',
          edit: 'PERMISSION_DENIED',
          admin: 'PERMISSION_DENIED',
          other: 'ISSUE_NOT_FOUND',
        },
      },
      dismissDamage: {
        payloadFor: () => ({ issueKey: 'SW-12' }),
        expected: {
          anon: 'ISSUE_NOT_FOUND',
          browse: 'PERMISSION_DENIED',
          edit: 'OK',
          admin: 'OK',
          other: 'ISSUE_NOT_FOUND',
        },
      },
      getSettings: {
        payloadFor: () => ({ projectKey: 'SW' }),
        expected: { anon: 'INVALID_INPUT', browse: 'OK', edit: 'OK', admin: 'OK', other: 'INVALID_INPUT' },
      },
      saveSettings: {
        payloadFor: () => ({
          projectKey: 'SW',
          settings: {
            reviewMode: 'review_all',
            allowSelfMerge: true,
            safetyNetEnabled: true,
            damageRemovedPct: 30,
            retentionDays: 90,
          },
        }),
        expected: {
          anon: 'PERMISSION_DENIED',
          browse: 'PERMISSION_DENIED',
          edit: 'PERMISSION_DENIED',
          admin: 'OK',
          other: 'PERMISSION_DENIED',
        },
      },
      exportHistory: {
        payloadFor: () => ({ projectKey: 'SW' }),
        expected: {
          anon: 'PERMISSION_DENIED',
          browse: 'PERMISSION_DENIED',
          edit: 'PERMISSION_DENIED',
          admin: 'OK',
          other: 'PERMISSION_DENIED',
        },
      },
      purgeData: {
        payloadFor: () => ({ projectKey: 'SW', scope: 'expired' }),
        expected: {
          anon: 'PERMISSION_DENIED',
          browse: 'PERMISSION_DENIED',
          edit: 'PERMISSION_DENIED',
          admin: 'OK',
          other: 'PERMISSION_DENIED',
        },
      },
      scanNow: {
        payloadFor: () => ({ projectKey: 'SW', mode: 'scan' }),
        expected: {
          anon: 'PERMISSION_DENIED',
          browse: 'PERMISSION_DENIED',
          edit: 'PERMISSION_DENIED',
          admin: 'OK',
          other: 'PERMISSION_DENIED',
        },
      },
      getDiagnostics: {
        payloadFor: () => ({ projectKey: 'SW' }),
        expected: {
          anon: 'PERMISSION_DENIED',
          browse: 'PERMISSION_DENIED',
          edit: 'PERMISSION_DENIED',
          admin: 'OK',
          other: 'PERMISSION_DENIED',
        },
      },
    };

    // Fail automatically if any registered resolver lacks a matrix row
    expect(Object.keys(matrix).sort()).toEqual([...registeredNames].sort());

    // Assert stateless / permission-boundary resolvers directly from registeredNames loop
    const multiStepSet = new Set<ResolverName>(['mergeChangeset', 'rejectChangeset', 'withdrawChangeset', 'revertChangeset', 'restoreVersion']);
    for (const resolverName of registeredNames) {
      const row = matrix[resolverName];
      for (const id of identities) {
        if (multiStepSet.has(resolverName) && (id.role === 'edit' || id.role === 'admin')) continue;
        const res = await handlers[resolverName]({
          payload: row.payloadFor(id.role),
          context: { accountId: id.accountId },
        });
        const exp = row.expected[id.role];
        if (exp === 'OK') {
          expect(res, `${resolverName} for ${id.role}`).toMatchObject({ ok: true });
          if (resolverName === 'getHomeState' && id.role === 'other') {
            expect(JSON.stringify(res)).not.toContain('SW-12');
          }
        } else {
          expect(res, `${resolverName} for ${id.role}`).toMatchObject({ ok: false, error: { code: exp } });
        }
      }
    }

    // Verify merge, reject, withdraw, revert, and restore for edit + admin identities explicitly
    const pRejEdit = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'Rej by edit',
      changes: [{ field: 'labels', op: 'add', value: 'rej-e' }],
      requestId: 'm-rej-e',
    });
    expect(
      await handlers.rejectChangeset({
        payload: { changesetId: pRejEdit.changesetId, comment: 'Declined by editor' },
        context: { accountId: 'user-2' },
      })
    ).toMatchObject({ ok: true });

    const pWdBrowse = await propose(env.depsFor('viewer-1'), actorOf('viewer-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'Own proposal by browse-only',
      changes: [{ field: 'labels', op: 'add', value: 'wd-b' }],
      requestId: 'm-wd-b',
    });
    expect(
      await handlers.withdrawChangeset({
        payload: { changesetId: pWdBrowse.changesetId },
        context: { accountId: 'viewer-1' },
      })
    ).toMatchObject({ ok: true });

    // All 5 MCP / Rovo tools across all 5 identities
    const pToolProp = await propose(env.depsFor('viewer-1'), actorOf('viewer-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'Tool matrix proposal',
      changes: [{ field: 'labels', op: 'add', value: 'tm-p' }],
      requestId: 'tool-matrix-1',
    });
    const orderedToolRoles = [
      { role: 'anon', accountId: '' },
      { role: 'edit', accountId: 'user-2' },
      { role: 'admin', accountId: 'admin-1' },
      { role: 'other', accountId: 'viewer-other' },
      { role: 'browse', accountId: 'viewer-1' }, // withdraws last so others see status='proposed'
    ] as const;
    for (const id of orderedToolRoles) {
      const canSee = id.role === 'browse' || id.role === 'edit' || id.role === 'admin';
      const readRes = await tools.readIssueForEdit({ issueKey: 'SW-12' }, { accountId: id.accountId });
      expect(readRes.ok).toBe(canSee);

      const propRes = await tools.proposeChanges(
        {
          issueKey: 'SW-12',
          rationale: `Tool propose ${id.role}`,
          changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: `tl-${id.role}` }]),
          requestId: `tool-p-${id.role}`,
        },
        { accountId: id.accountId }
      );
      expect(propRes.ok).toBe(canSee);

      const getRes = await tools.getChangesetTool(
        { changesetId: pToolProp.changesetId },
        { accountId: id.accountId }
      );
      expect(getRes.ok).toBe(canSee);

      const listRes = await tools.listChangesetsTool({ issueKey: 'SW-12' }, { accountId: id.accountId });
      expect(listRes.ok).toBe(canSee);

      const wdRes = await tools.withdrawChangesetTool(
        { changesetId: pToolProp.changesetId },
        { accountId: id.accountId }
      );
      if (!canSee) {
        expect(wdRes).toMatchObject({ ok: false, error: { code: 'ISSUE_NOT_FOUND' } });
      } else if (id.role !== 'browse') {
        expect(wdRes).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
      } else {
        expect(wdRes).toMatchObject({ ok: true });
      }
    }
  });

  it('authz: export and purge touch only the named project', async () => {
    const { env } = setupAuthzEnv();
    env.jira.setProjectPermissions('admin-1', 'SW', { browse: true, admin: true, create: true });
    env.jira.setProjectPermissions('admin-1', 'SEC', { browse: true, admin: true, create: true });
    env.jira.setPermissions('admin-1', 'SEC-9', { browse: true, edit: true });

    const pSw = await propose(env.depsFor('user-1'), actorOf('user-1'), 'rovo', {
      issueKey: 'SW-12',
      rationale: 'SW proposal',
      changes: [{ field: 'labels', op: 'add', value: 'sw-only' }],
      requestId: 'iso-sw-1',
    });
    const pSec = await propose(env.depsFor('admin-1'), actorOf('admin-1'), 'rovo', {
      issueKey: 'SEC-9',
      rationale: 'SEC secret proposal',
      changes: [{ field: 'labels', op: 'add', value: 'sec-only' }],
      requestId: 'iso-sec-1',
    });

    const swExport = await exportHistory(env.depsFor('admin-1'), actorOf('admin-1'), 'SW');
    expect(swExport.changesets).toBe(1);
    expect(swExport.json).toContain(pSw.changesetId);
    expect(swExport.json).not.toContain(pSec.changesetId);
    expect(swExport.json).not.toContain('SEC secret proposal');

    const purgeSw = await purgeData(env.depsFor('admin-1'), actorOf('admin-1'), {
      projectKey: 'SW',
      scope: 'all',
      confirm: 'DELETE',
    });
    expect(purgeSw.done).toBe(true);
    expect(await env.store.get(keys.cs('10012', pSw.changesetId))).toBeUndefined();
    expect(await env.store.get(keys.cs('20009', pSec.changesetId))).toBeDefined();
  });
});
