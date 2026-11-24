/**
 * Redline Ports
 * Interface definitions between core and external adapters
 * Frozen by docs/architecture.md section 5
 */

import type { AdfDoc, FieldName } from './types';
import type { Features } from './features';

export interface IssueSnapshot {
  id: string;
  key: string;
  projectKey: string;
  updated: string;
  summary: string;
  description: AdfDoc | null;
  labels: string[];
  priority: string | null;
  attachmentCount: number;
}

export type FieldWrite = {
  description?: AdfDoc | null;
  summary?: string;
  priority?: string;
  labelsAdd?: string[];
  labelsRemove?: string[];
};

export interface ChangelogEntry {
  id: string;
  created: string;
  authorAccountId: string | null;
  fields: string[];
  toStrings?: Record<string, string>;
}

export interface JiraClient {
  getIssue(key: string, fields?: FieldName[]): Promise<IssueSnapshot>;
  getUpdated(key: string): Promise<string>;
  putFields(key: string, w: FieldWrite): Promise<void>;
  getChangelogSince(key: string, sinceIso: string): Promise<ChangelogEntry[]>;
  getPermissions(key: string): Promise<{ browse: boolean; edit: boolean }>;
  getProjectPermissions(projectKey: string): Promise<{ browse: boolean; admin: boolean; create: boolean }>;
  searchIssues(jql: string, o: { limit: number; pageToken?: string }): Promise<{ issues: IssueSnapshot[]; nextPageToken?: string }>;
  createIssue(projectKey: string, i: { summary: string; description: AdfDoc; labels?: string[] }): Promise<{ id: string; key: string }>;
  listCreatableProjects(): Promise<{ key: string; name: string }[]>;
  getUser(accountId: string): Promise<{ accountId: string; displayName: string; kind: 'person' | 'app' | 'unknown' }>;
}

export interface JiraPort {
  asUser(): JiraClient;
  asApp(): JiraClient;
}

export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown, o?: { ttlSeconds?: number }): Promise<void>;
  putIfAbsent(key: string, value: unknown, o?: { ttlSeconds?: number }): Promise<boolean>;
  delete(key: string): Promise<void>;
  list<T>(prefix: string, o?: { limit?: number; cursor?: string }): Promise<{ items: { key: string; value: T }[]; nextCursor?: string }>;
  transact(ops: Array<{ op: 'set'; key: string; value: unknown; ttlSeconds?: number } | { op: 'delete'; key: string }>): Promise<void>;
}

export interface Clock {
  now(): Date;
}

export interface IdGen {
  ulid(): string;
}

export interface Logger {
  info(o: Record<string, unknown>): void;
  error(o: Record<string, unknown>): void;
}

export interface Deps {
  jira: JiraPort;
  store: Store;
  clock: Clock;
  ids: IdGen;
  log: Logger;
  features: Features;
}
