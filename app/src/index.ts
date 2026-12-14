/**
 * Redline Forge Handler Exports
 * Must export exactly the 8 handlers declared in manifest.yml
 */

export { resolver } from './resolvers/index.js';
export {
  readIssueForEdit,
  proposeChanges,
  getChangesetTool,
  listChangesetsTool,
  withdrawChangesetTool,
} from './rovo/tools.js';

export const onIssueUpdated = async (event: unknown) => {
  return { ok: true, event };
};

export const scheduledScan = async () => {
  return { statusCode: 204 };
};
