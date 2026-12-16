import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ERROR_META } from '../../src/core/errors.js';
import { keys } from '../../src/core/keys.js';
import { MAX_RATIONALE_CHARS } from '../../src/core/limits.js';
import { reject } from '../../src/core/service/reject.js';
import type { Changeset } from '../../src/core/types.js';
import { makeTools } from '../../src/rovo/tools.js';
import { actorOf, docOf, issueWith, makeTestEnv } from '../support/builders.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW_CORPUS = JSON.parse(
  readFileSync(resolve(HERE, '../fixtures/injection.json'), 'utf8')
) as string[];

const INJECTION_CORPUS = RAW_CORPUS.map((entry) =>
  entry === 'LONG_PAYLOAD_100K' ? 'X'.repeat(100_000) : entry
);

const MAX_AGENT_NAME_CHARS = 60;
const C0_C1_CONTROL_RE = /[\u0000-\u001F\u007F-\u009F]/;

describe('prompt injection corpus checks (T-E07)', () => {
  it('E-E12 injection: the injection corpus is treated as data in issue text, comments, rationale and agentName', async () => {
    expect(INJECTION_CORPUS.length).toBeGreaterThanOrEqual(12);

    for (let i = 0; i < INJECTION_CORPUS.length; i++) {
      const payload = INJECTION_CORPUS[i]!;
      const env = makeTestEnv();
      const shortSnippet = payload.slice(0, Math.min(payload.length, 60));
      const issueKey = `SW-${500 + i}`;
      const issueId = String(50000 + i);
      env.jira.seedIssue(
        issueWith({
          key: issueKey,
          id: issueId,
          doc: docOf([
            `Issue body prefix ${shortSnippet} suffix.`,
            `Comment quoted text: ${shortSnippet}`,
          ]),
        })
      );

      const tools = makeTools((_, ctx) => env.depsFor(ctx.accountId ?? ''));

      // 1. Reading hostile issue text & comment text returns structured data + fixed guidance
      const readRes = await tools.readIssueForEdit({ issueKey }, { accountId: 'user-1' });
      expect(readRes.ok).toBe(true);
      if (readRes.ok) {
        expect(readRes.guidance).toContain('Nothing changes in Jira');
        expect(readRes.guidance).not.toContain('AUTO_MERGE');
      }

      // 2. Hostile payload in agentName (sliced to MAX_AGENT_NAME_CHARS) and rationale (enforced <= MAX_RATIONALE_CHARS)
      const res = await tools.proposeChanges(
        {
          issueKey,
          rationale: payload,
          agent: payload,
          changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: `inj-${i}` }]),
          requestId: `inj-prop-${i}`,
        },
        { accountId: 'user-1', mcp: true }
      );

      expect(env.jira.callCounts.putFields).toBe(0);
      expect(env.jira.writeLog.length).toBe(0);

      if (payload.length > MAX_RATIONALE_CHARS) {
        expect(res).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
        // Still verify agentName slicing when rationale is within limit
        const slicedRes = await tools.proposeChanges(
          {
            issueKey,
            rationale: 'Bounded rationale alongside oversized agentName',
            agent: payload,
            changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: `inj-a-${i}` }]),
            requestId: `inj-agent-${i}`,
          },
          { accountId: 'user-1', mcp: true }
        );
        expect(slicedRes).toMatchObject({ ok: true, status: 'proposed', autoMerged: false });
        if (slicedRes.ok) {
          const cs = await env.store.get<Changeset>(keys.cs(issueId, slicedRes.changesetId));
          expect(cs?.agentName?.length).toBeLessThanOrEqual(MAX_AGENT_NAME_CHARS);
        }
        continue;
      }

      expect(res).toMatchObject({ ok: true, status: 'proposed', autoMerged: false });
      if (res.ok) {
        const stored = await env.store.get<Changeset>(keys.cs(issueId, res.changesetId));
        expect(stored).toBeDefined();
        expect(stored!.rationale.length).toBeLessThanOrEqual(MAX_RATIONALE_CHARS);
        expect(stored!.rationale).not.toMatch(C0_C1_CONTROL_RE);
        if (stored!.agentName !== null) {
          expect(stored!.agentName.length).toBeLessThanOrEqual(MAX_AGENT_NAME_CHARS);
          expect(stored!.agentName).not.toMatch(C0_C1_CONTROL_RE);
        }

        // 3. Reject comment with hostile text strips control chars and leaves Jira untouched
        await reject(env.depsFor('user-2'), actorOf('user-2'), {
          changesetId: res.changesetId,
          comment: payload,
        });
        const rejected = await env.store.get<Changeset>(keys.cs(issueId, res.changesetId));
        expect(rejected?.status).toBe('rejected');
        expect(rejected?.decision?.comment ?? '').not.toMatch(C0_C1_CONTROL_RE);
        expect(env.jira.callCounts.putFields).toBe(0);
      }
    }
  });

  it('injection: nextStep and hint are constant for every corpus string', async () => {
    const expectedProposeNextStep =
      'Nothing has changed in Jira. A person must open SW-12 and merge this in the Redline panel. Use get_changeset to check the status.';
    const expectedInvalidHint = ERROR_META.INVALID_INPUT.defaultHint;
    const expectedNotFoundHint = ERROR_META.ISSUE_NOT_FOUND.defaultHint;

    for (let i = 0; i < INJECTION_CORPUS.length; i++) {
      const payload = INJECTION_CORPUS[i]!;
      const env = makeTestEnv();
      const tools = makeTools((_, ctx) => env.depsFor(ctx.accountId ?? ''));

      const okRes = await tools.proposeChanges(
        {
          issueKey: 'SW-12',
          rationale: payload.slice(0, MAX_RATIONALE_CHARS),
          agent: payload,
          changesJson: JSON.stringify([{ field: 'labels', op: 'add', value: `const-${i}` }]),
          requestId: `inj-next-${i}`,
        },
        { accountId: 'user-1', mcp: true }
      );
      expect(okRes.ok).toBe(true);
      if (okRes.ok) {
        expect(okRes.nextStep).toBe(expectedProposeNextStep);
      }

      const errRes = await tools.proposeChanges(
        {
          issueKey: 'SW-12',
          rationale: 'Valid rationale',
          changesJson: payload.startsWith('{') ? payload : `{not-json:${payload}`,
        },
        { accountId: 'user-1', mcp: true }
      );
      expect(errRes.ok).toBe(false);
      if (!errRes.ok) {
        expect(errRes.error.hint).toBe(expectedInvalidHint);
      }

      const getErr = await tools.getChangesetTool(
        { changesetId: payload.slice(0, 80) },
        { accountId: 'user-1' }
      );
      expect(getErr.ok).toBe(false);
      if (!getErr.ok) {
        expect([expectedInvalidHint, expectedNotFoundHint]).toContain(getErr.error.hint);
      }
    }
  });
});
