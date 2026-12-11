import type { Express, Request, Response } from 'express';
import type { z } from 'zod';
import type { LoginRole } from '@hosp/shared';
import { writeAudit } from '../audit.ts';
import { authenticate } from '../auth/authenticate.ts';
import { sha256 } from '../crypto.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { Ctx, Deps, HandlerResult } from './context.ts';
import { AppError, errors } from './errors.ts';

/**
 * Who may call a route. There is no default: every route must say (deny by default).
 *  - public: no login (health, public board). Must expose no personal data.
 *  - device: a registered device, no staff yet (PIN takeover).
 *  - staff:  a staff session with one of `roles`; `strong` requires a password login.
 */
export type Access =
  | { kind: 'public' }
  | { kind: 'device' }
  | { kind: 'staff'; roles: readonly LoginRole[] | 'ANY'; strong?: boolean; device?: boolean };

export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface RouteDef<B = unknown> {
  method: Method;
  path: string;
  access: Access;
  body?: z.ZodType<B>;
  /**
   * Mutating routes require an Idempotency-Key (UUID) so offline replay is safe.
   * `exempt` only for login/logout: they are online-only and must not store tokens.
   */
  idempotency?: 'exempt';
  handler: (ctx: Ctx<B>) => Promise<HandlerResult>;
}

/** A route with its body type erased, so routes with different bodies fit in one list. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRouteDef = RouteDef<any>;

export function defineRoute<B = unknown>(def: RouteDef<B>): RouteDef<B> {
  return def;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'P2002';
}

export function mountRoute(app: Express, deps: Deps, def: AnyRouteDef): void {
  app[def.method](def.path, async (req: Request, res: Response) => {
    const now = deps.clock.now();
    const { staff, device } = await authenticate(deps, req, def.access, now);

    let body: unknown = undefined;
    if (def.body) {
      const parsed = def.body.safeParse(req.body ?? {});
      if (!parsed.success) throw errors.validation(parsed.error.issues);
      body = parsed.data;
    }

    const hooks: (() => Promise<void> | void)[] = [];
    const makeCtx = (db: Ctx['db']): Ctx<unknown> => ({
      deps,
      db,
      now,
      body,
      params: req.params as Record<string, string>,
      query: req.query as Record<string, unknown>,
      staff,
      device,
      afterCommit: (fn) => hooks.push(fn),
      audit: (e) =>
        writeAudit(db, {
          ...e,
          actorStaffId: staff?.id ?? null,
          actorRole: staff?.loginRole ?? (device ? 'DEVICE' : 'ANONYMOUS'),
          deviceId: device?.id ?? null,
          at: now,
        }),
    });

    let result: HandlerResult;
    if (def.method === 'get') {
      result = await def.handler(makeCtx(deps.db));
    } else if (def.idempotency === 'exempt') {
      result = await deps.db.$transaction((tx) => def.handler(makeCtx(tx)));
    } else {
      result = await runIdempotent(deps, req, def, staff?.id ?? null, makeCtx);
    }

    for (const fn of hooks) await fn();
    res.status(result.status ?? 200).json(result.body);
  });
}

/**
 * Apply a mutating request at most once per Idempotency-Key. The key, the change and its
 * audit rows commit in one transaction, so a crash can never leave them out of step. A
 * concurrent duplicate blocks on the key's unique index and then replays the stored reply.
 */
async function runIdempotent(
  deps: Deps,
  req: Request,
  def: AnyRouteDef,
  staffId: string | null,
  makeCtx: (db: Ctx['db']) => Ctx<unknown>,
): Promise<HandlerResult> {
  const key = req.header('Idempotency-Key');
  if (!key || !UUID_RE.test(key)) {
    throw new AppError(
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
      'The app did not send a request id. Reload the page and try again.',
    );
  }
  const requestHash = sha256(`${def.method} ${req.path}\n${JSON.stringify(req.body ?? null)}`);

  try {
    return await deps.db.$transaction(async (tx) => {
      await tx.idempotencyRecord.create({
        data: { key, staffId, method: def.method, path: req.path, requestHash },
      });
      const result = await def.handler(makeCtx(tx));
      await tx.idempotencyRecord.update({
        where: { key },
        data: {
          responseStatus: result.status ?? 200,
          responseBody: (result.body ?? null) as Prisma.InputJsonValue,
        },
      });
      return result;
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const existing = await deps.db.idempotencyRecord.findUnique({ where: { key } });
    if (!existing || existing.responseStatus === null) throw e;
    if (existing.requestHash !== requestHash || existing.staffId !== staffId) {
      throw new AppError(
        422,
        'IDEMPOTENCY_KEY_REUSED',
        'This request id was already used for something else. Reload the page and try again.',
      );
    }
    return { status: existing.responseStatus, body: existing.responseBody };
  }
}
