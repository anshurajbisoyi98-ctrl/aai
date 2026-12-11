import { advanceClockBody } from '@hosp/shared';
import type { z } from 'zod';
import { SimClock } from '../clock.ts';
import { AppError } from '../http/errors.ts';
import { defineRoute } from '../http/route.ts';

const simOnly = () =>
  new AppError(
    404,
    'SIM_CLOCK_DISABLED',
    'The simulated clock is only available in demo and test setups.',
  );

export const getClock = defineRoute({
  method: 'get',
  path: '/admin/clock',
  access: { kind: 'staff', roles: ['SYSADMIN', 'IT'], strong: true },
  handler: async (ctx) => {
    const clock = ctx.deps.clock;
    return {
      body: {
        now: ctx.now,
        simulated: clock instanceof SimClock,
        offsetMinutes: clock instanceof SimClock ? clock.offsetMinutes : 0,
      },
    };
  },
});

/** Move the simulated clock forward and fire whatever became due (demos, origin replay). */
export const advanceClock = defineRoute<z.infer<typeof advanceClockBody>>({
  method: 'post',
  path: '/admin/clock/advance',
  access: { kind: 'staff', roles: ['SYSADMIN'], strong: true },
  body: advanceClockBody,
  handler: async (ctx) => {
    const clock = ctx.deps.clock;
    if (!(clock instanceof SimClock) || !ctx.deps.config.SIM_CLOCK) throw simOnly();
    const now = clock.advanceMinutes(ctx.body.minutes);
    await ctx.audit({
      action: 'clock.advance',
      entityType: 'Clock',
      entityId: 'sim',
      after: { minutes: ctx.body.minutes, now },
    });
    ctx.afterCommit(async () => {
      await ctx.deps.escalations.processDue(now);
    });
    return { body: { now } };
  },
});

/** Read the audit log for one entity, or the latest rows. Oversight roles only. */
export const readAudit = defineRoute({
  method: 'get',
  path: '/admin/audit',
  access: {
    kind: 'staff',
    roles: ['ADMINISTRATOR', 'MEDICAL_SUPERINTENDENT', 'SYSADMIN', 'IT'],
    strong: true,
  },
  handler: async (ctx) => {
    const entityType = typeof ctx.query.entityType === 'string' ? ctx.query.entityType : undefined;
    const entityId = typeof ctx.query.entityId === 'string' ? ctx.query.entityId : undefined;
    const rows = await ctx.db.auditLog.findMany({
      where: { ...(entityType ? { entityType } : {}), ...(entityId ? { entityId } : {}) },
      orderBy: { at: 'desc' },
      take: 500,
    });
    return { body: { rows } };
  },
});

export const adminRoutes = [getClock, advanceClock, readAudit];
