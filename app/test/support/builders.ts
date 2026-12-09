import { FEATURES_FULL, type Features } from '../../src/core/features.js';
import type { Deps } from '../../src/core/ports.js';
import type { ProposeToolInput } from '../../src/core/api.js';
import type { Actor, AdfDoc, AdfNode, Change } from '../../src/core/types.js';
import { FakeJira, type FakeIssueRecord } from './fake-jira.js';
import { FakeClock, SeqIds, SilentLogger } from './fixtures.js';
import { MemoryStore } from './memory-store.js';

export function p(text: string): AdfNode {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

export function heading(level: number, text: string): AdfNode {
  return { type: 'heading', attrs: { level }, content: [{ type: 'text', text }] };
}

export function mention(id: string, text: string): AdfNode {
  return { type: 'mention', attrs: { id, text } };
}

export function docOf(blocks: Array<AdfNode | string>): AdfDoc {
  return {
    type: 'doc',
    version: 1,
    content: blocks.map((b) => (typeof b === 'string' ? p(b) : b)),
  };
}

export function actorOf(accountId = 'user-1', displayName = 'Alice Reviewer'): Actor {
  return { accountId, displayName, kind: 'person' };
}

export function issueWith(opts: {
  key?: string;
  id?: string;
  projectKey?: string;
  summary?: string;
  doc?: AdfDoc | null;
  labels?: string[];
  priority?: string | null;
  attachmentCount?: number;
}): Partial<FakeIssueRecord> & { key: string } {
  return {
    key: opts.key ?? 'SW-12',
    ...(opts.id ? { id: opts.id } : {}),
    projectKey: opts.projectKey ?? 'SW',
    summary: opts.summary ?? 'Checkout fails on Safari',
    description:
      opts.doc !== undefined
        ? opts.doc
        : docOf([
            'Customers on Safari cannot complete checkout.',
            'Open the store in Safari 17.',
            'Click on the clck button, checkout hangs.',
            'Workaround: use Chrome until this is fixed.',
          ]),
    labels: opts.labels ?? ['bug'],
    priority: opts.priority !== undefined ? opts.priority : 'Medium',
    attachmentCount: opts.attachmentCount ?? 0,
  };
}

export function proposeInput(overrides: {
  issueKey?: string;
  rationale?: string;
  changes?: Change[];
  agent?: string;
  requestId?: string;
  baseTokensJson?: string;
}): ProposeToolInput {
  const changes: Change[] = overrides.changes ?? [
    {
      field: 'description',
      op: 'replace_text',
      find: 'Click on the clck button, checkout hangs.',
      replace: 'Click the Pay button, checkout hangs.',
    },
  ];
  return {
    issueKey: overrides.issueKey ?? 'SW-12',
    rationale: overrides.rationale ?? 'Fix typo in repro steps',
    changesJson: JSON.stringify(changes),
    ...(overrides.agent !== undefined ? { agent: overrides.agent } : { agent: 'Planner' }),
    ...(overrides.requestId !== undefined ? { requestId: overrides.requestId } : {}),
    ...(overrides.baseTokensJson !== undefined ? { baseTokensJson: overrides.baseTokensJson } : {}),
  };
}

export interface TestEnv {
  clock: FakeClock;
  ids: SeqIds;
  store: MemoryStore;
  jira: FakeJira;
  log: SilentLogger;
  features: Features;
  deps: Deps;
  depsFor: (accountId: string) => Deps;
}

export function makeTestEnv(opts?: { features?: Partial<Features>; initialIso?: string }): TestEnv {
  const clock = new FakeClock(opts?.initialIso);
  const ids = new SeqIds();
  const store = new MemoryStore(clock);
  const jira = new FakeJira(clock);
  const log = new SilentLogger();
  const features: Features = { ...FEATURES_FULL, ...(opts?.features ?? {}) };

  const deps: Deps = { jira, store, clock, ids, log, features };
  const depsFor = (accountId: string): Deps => ({
    jira: jira.forUser(accountId),
    store,
    clock,
    ids,
    log,
    features,
  });

  jira.seedIssue(issueWith({ key: 'SW-12', id: '10012' }));

  return { clock, ids, store, jira, log, features, deps, depsFor };
}
