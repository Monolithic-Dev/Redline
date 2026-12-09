import { describe, expect, it } from 'vitest';
import { needEdit, needProjectAdmin, needView, parseChangesetId } from '../../src/core/service/authorize.js';
import { actorOf, makeTestEnv } from '../support/builders.js';

describe('authorize (T-B02)', () => {
  it('authorize: 404 and 403 on an issue read both give ISSUE_NOT_FOUND', async () => {
    const env = makeTestEnv();

    // Missing issue -> 404 -> ISSUE_NOT_FOUND
    await expect(needView(env.depsFor('user-1'), actorOf('user-1'), 'SW-999')).rejects.toMatchObject({
      code: 'ISSUE_NOT_FOUND',
    });

    // Hidden issue -> 403 -> ISSUE_NOT_FOUND
    env.jira.setPermissions('viewer-1', 'SW-12', { browse: false, edit: false });
    await expect(needView(env.depsFor('viewer-1'), actorOf('viewer-1'), 'SW-12')).rejects.toMatchObject({
      code: 'ISSUE_NOT_FOUND',
    });
  });

  it('authorize: a browse-only user may propose but needEdit throws PERMISSION_DENIED', async () => {
    const env = makeTestEnv();

    const snap = await needView(env.depsFor('viewer-1'), actorOf('viewer-1'), 'SW-12');
    expect(snap.key).toBe('SW-12');

    await expect(needEdit(env.depsFor('viewer-1'), actorOf('viewer-1'), 'SW-12')).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      details: { needs: 'edit' },
    });
  });

  it('authorize: needProjectAdmin checks project admin permission', async () => {
    const env = makeTestEnv();

    await expect(needProjectAdmin(env.depsFor('user-1'), actorOf('user-1'), 'SW')).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      details: { needs: 'project-admin' },
    });

    await expect(needProjectAdmin(env.depsFor('admin-1'), actorOf('admin-1'), 'SW')).resolves.toBeUndefined();
  });

  it('parseChangesetId parses valid ids and throws INVALID_INPUT on malformed ones', () => {
    const valid = 'cs_10012_01JHXK3M8Q4Z7T5V2N9R6B1WYD';
    expect(parseChangesetId(valid)).toEqual({
      issueId: '10012',
      ulid: '01JHXK3M8Q4Z7T5V2N9R6B1WYD',
    });

    expect(() => parseChangesetId('bad-id')).toThrow();
  });
});
