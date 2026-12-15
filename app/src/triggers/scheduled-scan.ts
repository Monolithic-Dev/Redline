import { makeDeps } from '../adapters/deps.js';
import type { Deps } from '../core/ports.js';
import { runScheduledMaintenance } from '../core/safety/scan.js';

export type DepsFactory = (opName: string, ctx: Record<string, unknown>) => Deps;

export function makeScheduledScan(depsFactory: DepsFactory = (op) => makeDeps(op)) {
  return async (_event: unknown = {}, context: Record<string, unknown> = {}) => {
    const deps = depsFactory('scheduledScan', context);
    return runScheduledMaintenance(deps);
  };
}

export const scheduledScan = makeScheduledScan();
