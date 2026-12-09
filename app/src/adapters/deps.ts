import { FEATURES } from '../core/features.js';
import type { Deps, Logger } from '../core/ports.js';
import { ForgeJira } from './forge-jira.js';
import { ForgeKvsStore } from './forge-kvs.js';
import { SystemClock } from './system-clock.js';
import { UlidIdGen } from './ulid-ids.js';

export function makeStructuredLogger(
  op: string,
  sink: (line: string) => void = (line) => console.info(line)
): Logger {
  const safeLog = (level: 'info' | 'error', data: Record<string, unknown>): void => {
    const entry: Record<string, unknown> = {
      level,
      op,
    };
    if (typeof data.issue === 'string') entry.issue = data.issue;
    if (typeof data.cs === 'string') entry.cs = data.cs;
    if (typeof data.code === 'string') entry.code = data.code;
    if (typeof data.status === 'string' || typeof data.status === 'number') {
      entry.status = data.status;
    }
    if (typeof data.ms === 'number') entry.ms = data.ms;
    sink(JSON.stringify(entry));
  };

  return {
    info: (o) => safeLog('info', o),
    error: (o) => safeLog('error', o),
  };
}

export function makeDeps(op: string, loggerSink?: (line: string) => void): Deps {
  return {
    jira: new ForgeJira(),
    store: new ForgeKvsStore(),
    clock: new SystemClock(),
    ids: new UlidIdGen(),
    log: makeStructuredLogger(op, loggerSink),
    features: FEATURES,
  };
}
