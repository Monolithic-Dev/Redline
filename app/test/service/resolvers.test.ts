import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { guard } from '../../src/resolvers/guard.js';
import { ALL_22_RESOLVERS, createResolvers, registeredNames } from '../../src/resolvers/index.js';
import { handleGetIssueState } from '../../src/resolvers/issue.js';
import { actorOf, docOf, issueWith, makeTestEnv } from '../support/builders.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_MODEL_PATH = resolve(HERE, '../../../docs/data-model.md');

describe('guard wrapper and resolver registry (T-B07)', () => {
  it('guard: an invalid payload gives INVALID_INPUT with the issues list', async () => {
    const env = makeTestEnv();
    const fn = guard(
      'testOp',
      z.object({ issueKey: z.string().min(1) }).strict(),
      async (req) => ({ okKey: req.issueKey }),
      () => env.deps
    );

    // Missing required field
    const missing = await fn({ payload: {}, context: { accountId: 'user-1' } });
    expect(missing).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        details: { issues: expect.arrayContaining([expect.objectContaining({ path: 'issueKey' })]) },
      },
    });

    // Extra strict key
    const extraKey = await fn({
      payload: { issueKey: 'SW-12', rogueKey: 'nope' },
      context: { accountId: 'user-1' },
    });
    expect(extraKey).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    });
  });

  it('guard: the actor comes from context.accountId and a payload accountId is ignored', async () => {
    const env = makeTestEnv();
    let seenAccountId = '';
    const fn = guard(
      'actorTest',
      z.object({ issueKey: z.string().min(1) }),
      async (_req, { actor }) => {
        seenAccountId = actor.accountId;
        return { actorId: actor.accountId };
      },
      () => env.deps
    );

    const res = await fn({
      payload: { issueKey: 'SW-12', accountId: 'spoofed-admin' },
      context: { accountId: 'real-user-1' },
    });
    expect(seenAccountId).toBe('real-user-1');
    expect(res).toEqual({ ok: true, data: { actorId: 'real-user-1' } });
  });

  it('guard: an unexpected exception logs only the operation name and rejects with a generic Error', async () => {
    const env = makeTestEnv();
    const fn = guard(
      'boomOp',
      z.object({}).strict(),
      async () => {
        throw new TypeError('Sensitive DB crash message with SECRET_TOKEN');
      },
      () => env.deps
    );

    await expect(fn({ payload: {}, context: { accountId: 'user-1' } })).rejects.toThrow(
      /^Internal server error$/
    );

    expect(env.log.entries.length).toBe(1);
    const entry = env.log.entries[0]!;
    expect(entry.level).toBe('error');
    expect(entry.data.op).toBe('boomOp');
    expect(JSON.stringify(entry.data)).not.toContain('SECRET_TOKEN');
    expect(JSON.stringify(entry.data)).not.toContain('Sensitive DB crash');
  });

  it('E-H06 An exception nobody expected', async () => {
    const env = makeTestEnv();
    const fn = guard(
      'unexpectedOp',
      z.object({}).strict(),
      async () => {
        throw new Error('Unhandled runtime bug');
      },
      () => env.deps
    );

    await expect(fn({ payload: {}, context: { accountId: 'user-1' } })).rejects.toThrow(
      'Internal server error'
    );
    expect(env.log.entries[0]?.data.op).toBe('unexpectedOp');
  });

  it('resolvers: every registered name is one of the 22 in data-model.md', () => {
    const md = readFileSync(DATA_MODEL_PATH, 'utf8');
    const reg = createResolvers();
    expect(reg.registeredNames.length).toBe(22);
    for (const name of registeredNames) {
      expect(ALL_22_RESOLVERS).toContain(name);
      expect(md).toContain(`\`${name}\``);
    }
  });

  it('resolvers: all 22 names are registered', () => {
    expect(registeredNames.length).toBe(22);
  });

  it('getIssueState: returns numbered AST blocks with refs and structured docCounts after authorization', async () => {
    const env = makeTestEnv();
    env.jira.seedIssue(
      issueWith({
        key: 'SW-55',
        id: '10055',
        doc: {
          version: 1,
          type: 'doc',
          content: [
            ...docOf(['Intro paragraph line']).content,
            {
              type: 'table',
              attrs: {},
              content: [
                {
                  type: 'tableRow',
                  content: [
                    { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Col A' }] }] },
                  ],
                },
              ],
            },
          ],
        },
      })
    );

    const state = await handleGetIssueState({ issueKey: 'SW-55' }, env.depsFor('user-1'), actorOf('user-1'));
    expect(state.blocks?.length).toBe(2);
    expect(state.blocks?.[0]?.ref).toMatch(/^b0-[0-9a-f]{8}$/);
    expect(state.blocks?.[1]?.type).toBe('table');
    expect(state.docCounts?.tables).toBe(1);
  });

  it('getHomeState: auto-loads first creatable project when projectKey is omitted', async () => {
    const env = makeTestEnv();
    const reg = createResolvers(() => env.depsFor('user-1'));

    const created = await reg.handlers.createSample({
      payload: { projectKey: 'SW' },
      context: { accountId: 'user-1' },
    });
    expect(created.ok).toBe(true);

    const homeRes = await reg.handlers.getHomeState({
      payload: {},
      context: { accountId: 'user-1' },
    });
    expect(homeRes.ok).toBe(true);
    if (homeRes.ok) {
      const data = homeRes.data as {
        projectKey: string | null;
        open: unknown[];
        sampleIssues: { key: string }[];
      };
      expect(data.projectKey).toBe('SW');
      expect(data.open.length).toBeGreaterThanOrEqual(1);
      expect(data.sampleIssues.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('proposeFromPanel: disambiguates duplicate phrases using blockRef', async () => {
    const env = makeTestEnv();
    const reg = createResolvers(() => env.depsFor('user-1'));

    env.jira.seedIssue(
      issueWith({
        key: 'SW-77',
        id: '10077',
        doc: docOf(['Repeated line item', 'Repeated line item']),
      })
    );
    const issueState = await handleGetIssueState({ issueKey: 'SW-77' }, env.depsFor('user-1'), actorOf('user-1'));
    const secondRef = issueState.blocks?.[1]?.ref;
    expect(secondRef).toMatch(/^b1-/);

    const propRes = await reg.handlers.proposeFromPanel({
      payload: {
        issueKey: 'SW-77',
        rationale: 'Update second identical block by AST ref',
        changes: [
          {
            field: 'description',
            op: 'replace_text',
            find: 'Repeated line item',
            replace: 'Targeted second line item',
            blockRef: secondRef,
          },
        ],
      },
      context: { accountId: 'user-1' },
    });
    expect(propRes.ok).toBe(true);
  });
});
