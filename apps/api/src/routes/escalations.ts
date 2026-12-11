import { acknowledgeEscalationBody } from '@hosp/shared';
import type { z } from 'zod';
import { errors } from '../http/errors.ts';
import { defineRoute } from '../http/route.ts';

const OVERSIGHT_ROLES = ['ADMINISTRATOR', 'MEDICAL_SUPERINTENDENT', 'SYSADMIN'];

/**
 * Fired escalations for the duty roles I hold now (or all, for oversight roles).
 * Each shows who it went to, whether the role was unfilled, and who acknowledged when.
 */
export const listEscalations = defineRoute({
  method: 'get',
  path: '/escalations',
  access: { kind: 'staff', roles: 'ANY' },
  handler: async (ctx) => {
    const staff = ctx.staff!;
    const openOnly = ctx.query.open !== 'false';
    const oversight = OVERSIGHT_ROLES.includes(staff.loginRole);
    const myDuty = await ctx.db.dutySession.findMany({
      where: { staffId: staff.id, endedAt: null },
      select: { dutyRole: true, departmentId: true },
    });
    const escalations = await ctx.db.escalation.findMany({
      where: {
        firedAt: { not: null },
        ...(openOnly ? { acknowledgedAt: null } : {}),
        ...(oversight
          ? {}
          : {
              OR: [
                { resolvedStaffId: staff.id },
                ...myDuty.map((d) => ({
                  targetDutyRole: d.dutyRole,
                  departmentId: d.departmentId,
                })),
              ],
            }),
      },
      orderBy: { firedAt: 'desc' },
      take: 200,
    });
    return { body: { escalations } };
  },
});

export const acknowledgeEscalation = defineRoute<z.infer<typeof acknowledgeEscalationBody>>({
  method: 'post',
  path: '/escalations/:id/acknowledge',
  access: { kind: 'staff', roles: 'ANY' },
  body: acknowledgeEscalationBody,
  handler: async (ctx) => {
    const staff = ctx.staff!;
    const esc = await ctx.db.escalation
      .findUnique({ where: { id: ctx.params.id! } })
      .catch(() => null);
    if (!esc || esc.firedAt === null) throw errors.notFound('Alert');
    const holdsRole = await ctx.db.dutySession.count({
      where: {
        staffId: staff.id,
        endedAt: null,
        dutyRole: esc.targetDutyRole as never,
      },
    });
    const allowed =
      esc.resolvedStaffId === staff.id ||
      holdsRole > 0 ||
      OVERSIGHT_ROLES.includes(staff.loginRole);
    if (!allowed) throw errors.forbidden();
    if (esc.acknowledgedAt !== null) return { body: { escalation: esc } };
    const updated = await ctx.db.escalation.update({
      where: { id: esc.id },
      data: {
        acknowledgedBy: staff.id,
        acknowledgedAt: ctx.now,
        resolutionNote: ctx.body.note ?? null,
      },
    });
    await ctx.audit({
      action: 'escalation.acknowledge',
      entityType: 'Escalation',
      entityId: esc.id,
      before: { acknowledgedAt: null },
      after: { acknowledgedBy: staff.id, acknowledgedAt: ctx.now },
    });
    return { body: { escalation: updated } };
  },
});

export const escalationRoutes = [listEscalations, acknowledgeEscalation];
