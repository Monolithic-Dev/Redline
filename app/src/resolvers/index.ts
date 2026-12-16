import Resolver from '@forge/resolver';
import { makeAdminResolvers } from './admin.js';
import { makeChangesetResolvers } from './changesets.js';
import type { DepsFactory, GuardedHandler } from './guard.js';
import { makeHomeResolvers } from './home.js';
import { makeIssueResolvers } from './issue.js';
import { makeSafetyResolvers } from './safety.js';

export const ALL_22_RESOLVERS = [
  'getHomeState',
  'getIssueState',
  'listChangesets',
  'getChangeset',
  'proposeFromPanel',
  'mergeChangeset',
  'rejectChangeset',
  'withdrawChangeset',
  'revertChangeset',
  'createSample',
  'protectIssue',
  'unprotectIssue',
  'listVersions',
  'getVersionDiff',
  'restoreVersion',
  'dismissDamage',
  'getSettings',
  'saveSettings',
  'exportHistory',
  'purgeData',
  'scanNow',
  'getDiagnostics',
] as const;

export const registeredNames = [
  'getHomeState',
  'getIssueState',
  'listChangesets',
  'getChangeset',
  'proposeFromPanel',
  'mergeChangeset',
  'rejectChangeset',
  'withdrawChangeset',
  'revertChangeset',
  'createSample',
  'protectIssue',
  'unprotectIssue',
  'listVersions',
  'getVersionDiff',
  'restoreVersion',
  'dismissDamage',
  'getSettings',
  'saveSettings',
  'exportHistory',
  'purgeData',
  'scanNow',
  'getDiagnostics',
] as const;

export function createResolvers(depsFactory?: DepsFactory) {
  const home = makeHomeResolvers(depsFactory);
  const issue = makeIssueResolvers(depsFactory);
  const changesets = makeChangesetResolvers(depsFactory);
  const safety = makeSafetyResolvers(depsFactory);
  const admin = makeAdminResolvers(depsFactory);

  const handlers: Record<(typeof registeredNames)[number], GuardedHandler<unknown>> = {
    getHomeState: home.getHomeState,
    getIssueState: issue.getIssueState,
    listChangesets: changesets.listChangesets,
    getChangeset: changesets.getChangeset,
    proposeFromPanel: changesets.proposeFromPanel,
    mergeChangeset: changesets.mergeChangeset,
    rejectChangeset: changesets.rejectChangeset,
    withdrawChangeset: changesets.withdrawChangeset,
    revertChangeset: changesets.revertChangeset,
    createSample: home.createSample,
    protectIssue: safety.protectIssue,
    unprotectIssue: safety.unprotectIssue,
    listVersions: safety.listVersions,
    getVersionDiff: safety.getVersionDiff,
    restoreVersion: safety.restoreVersion,
    dismissDamage: safety.dismissDamage,
    getSettings: admin.getSettings,
    saveSettings: admin.saveSettings,
    exportHistory: admin.exportHistory,
    purgeData: admin.purgeData,
    scanNow: safety.scanNow,
    getDiagnostics: admin.getDiagnostics,
  };

  const r = new Resolver();
  for (const name of registeredNames) {
    r.define(name, async (req) => {
      return handlers[name](req);
    });
  }

  return {
    resolver: r,
    definitions: r.getDefinitions(),
    registeredNames: [...registeredNames],
    handlers,
  };
}

export const resolver = createResolvers().definitions;
