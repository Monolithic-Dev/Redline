/**
 * Storage Key Family Builders
 * Frozen by docs/data-model.md section 3
 */

export const KEY_FAMILIES = [
  'cs',
  'q',
  'snap',
  'ver',
  'vlast',
  'prot',
  'cfg',
  'req',
  'metrics',
  'lastwrite',
  'dmg',
  'lock',
] as const;

export type KeyFamily = (typeof KEY_FAMILIES)[number];

export const keys = {
  cs: (issueId: string, changesetId: string) => `cs:${issueId}:${changesetId}`,
  q: (projectKey: string, status: string, changesetId: string) => `q:${projectKey}:${status}:${changesetId}`,
  snap: (token: string) => `snap:${token}`,
  ver: (issueId: string, versionId: string) => `ver:${issueId}:${versionId}`,
  vlast: (issueId: string) => `vlast:${issueId}`,
  prot: (issueId: string) => `prot:${issueId}`,
  cfg: (projectKey: string) => `cfg:${projectKey}`,
  req: (requestId: string) => `req:${requestId}`,
  metrics: (day: string) => `metrics:${day}`,
  lastwrite: (issueId: string) => `lastwrite:${issueId}`,
  dmg: (issueId: string) => `dmg:${issueId}`,
  lock: (issueId: string) => `lock:${issueId}`,
  prefix: (family: KeyFamily, ...parts: string[]) => {
    return parts.length > 0 ? `${family}:${parts.join(':')}:` : `${family}:`;
  },
};
