// Persona: rural caregiver in the waiting hall (may not read). Public, no login.
import { kolkataDate, orderQueue } from '@hosp/rules';
import { publicQueueEntry, uuidSchema, type BoardStatusKey, type VisitState } from '@hosp/shared';
import { errors } from '../http/errors.ts';
import { defineRoute } from '../http/route.ts';

/** Neutral words only (Principle 7). Closed, left and in-transit visits are not shown. */
const STATUS: Partial<Record<VisitState, BoardStatusKey>> = {
  REGISTERED: 'NURSE',
  AWAITING_TRIAGE: 'NURSE',
  TRIAGED: 'DOCTOR',
  WAITING_CONSULT: 'DOCTOR',
  IN_CONSULT: 'WITH_DOCTOR',
  DIAGNOSTICS: 'TESTS',
};

const BOARD_ROWS = 40;

/**
 * Public queue board (P-11, basic). Every row is checked against the strict public schema,
 * so a field added by mistake fails loudly instead of leaking: token, tier, room, status.
 */
export const publicBoard = defineRoute({
  method: 'get',
  path: '/public/board/:departmentId',
  access: { kind: 'public' },
  handler: async (ctx) => {
    const id = uuidSchema.safeParse(ctx.params.departmentId);
    if (!id.success) throw errors.notFound('Board');
    const dept = await ctx.db.department.findUnique({ where: { id: id.data } });
    if (!dept || (dept.kind !== 'OPD' && dept.kind !== 'EMERGENCY')) throw errors.notFound('Board');
    const visits = await ctx.db.visit.findMany({
      where: {
        currentDepartmentId: dept.id,
        tokenDate: kolkataDate(ctx.now),
        state: { in: Object.keys(STATUS) as VisitState[] },
      },
      select: { tokenNumber: true, tier: true, state: true, priorityScore: true, queuedAt: true },
    });
    const entries = orderQueue(visits)
      .slice(0, BOARD_ROWS)
      .map((v) =>
        publicQueueEntry.parse({
          tokenNumber: v.tokenNumber,
          tier: v.tier,
          room: dept.name,
          statusKey: STATUS[v.state]!,
        }),
      );
    return { body: { department: { name: dept.name }, entries, updatedAt: ctx.now } };
  },
});

export const boardRoutes = [publicBoard];
