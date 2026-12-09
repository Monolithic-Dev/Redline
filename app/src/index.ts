/**
 * Redline Forge Handler Exports
 * Must export exactly the 8 handlers declared in manifest.yml
 */

export { resolver } from './resolvers/index.js';

export const onIssueUpdated = async (event: unknown) => {
  return { ok: true, event };
};

export const scheduledScan = async () => {
  return { statusCode: 204 };
};

export const readIssueForEdit = async (payload: unknown) => {
  return { ok: true, payload };
};

export const proposeChanges = async (payload: unknown) => {
  return { ok: true, payload };
};

export const getChangesetTool = async (payload: unknown) => {
  return { ok: true, payload };
};

export const listChangesetsTool = async (payload: unknown) => {
  return { ok: true, payload };
};

export const withdrawChangesetTool = async (payload: unknown) => {
  return { ok: true, payload };
};
