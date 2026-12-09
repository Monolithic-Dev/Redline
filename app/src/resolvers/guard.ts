import { z } from 'zod';
import { makeDeps } from '../adapters/deps.js';
import type { ApiResult } from '../core/api.js';
import { RedlineError, toApiError } from '../core/errors.js';
import type { Deps } from '../core/ports.js';
import type { Actor } from '../core/types.js';

export interface GuardContext {
  accountId?: string;
  issueKey?: string;
  extension?: {
    issue?: { key?: string; id?: string };
    project?: { key?: string };
  };
}

export interface GuardRequest {
  payload?: unknown;
  context?: GuardContext;
}

export interface HandlerCtx {
  deps: Deps;
  actor: Actor;
  context: GuardContext;
}

export type DepsFactory = (op: string, context: GuardContext) => Deps;

export type GuardedHandler<TRes> = (req: GuardRequest) => Promise<ApiResult<TRes>>;

export function guard<TReq, TRes>(
  name: string,
  schema: z.ZodType<TReq>,
  handler: (req: TReq, ctx: HandlerCtx) => Promise<TRes>,
  depsFactory: DepsFactory = (op) => makeDeps(op)
): GuardedHandler<TRes> {
  return async (req: GuardRequest): Promise<ApiResult<TRes>> => {
    const context: GuardContext = req?.context ?? {};
    const deps = depsFactory(name, context);
    const startMs = deps.clock.now().getTime();

    const parsed = schema.safeParse(req?.payload ?? {});
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      const err = new RedlineError('INVALID_INPUT', { issues });
      deps.log.info({ op: name, code: err.code, ms: deps.clock.now().getTime() - startMs });
      return { ok: false, error: toApiError(err) };
    }

    const accountId = typeof context.accountId === 'string' ? context.accountId : '';
    const actor: Actor = { accountId };

    try {
      const data = await handler(parsed.data, { deps, actor, context });
      deps.log.info({ op: name, status: 'ok', ms: deps.clock.now().getTime() - startMs });
      return { ok: true, data };
    } catch (err) {
      const ms = deps.clock.now().getTime() - startMs;
      if (err instanceof RedlineError) {
        deps.log.info({ op: name, code: err.code, ms });
        return { ok: false, error: toApiError(err) };
      }
      // There is no 21st error code: log ONLY the operation name and throw generic Error
      deps.log.error({ op: name, ms });
      throw new Error('Internal server error');
    }
  };
}
