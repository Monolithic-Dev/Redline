import { makeDeps } from '../adapters/deps.js';
import type { Deps } from '../core/ports.js';
import { handleIssueUpdated } from '../core/safety/events.js';

export type DepsFactory = (opName: string, ctx: Record<string, unknown>) => Deps;

export function makeOnIssueUpdated(depsFactory: DepsFactory = (op) => makeDeps(op)) {
  return async (event: unknown, context: Record<string, unknown> = {}) => {
    const deps = depsFactory('onIssueUpdated', context);
    return handleIssueUpdated(deps, event);
  };
}

export const onIssueUpdated = makeOnIssueUpdated();
