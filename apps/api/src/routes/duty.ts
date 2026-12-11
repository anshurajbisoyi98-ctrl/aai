import { startDutyBody, type StartDutyBody } from '@hosp/shared';
import { errors } from '../http/errors.ts';
import { defineRoute } from '../http/route.ts';

const DUTY_ADMIN_ROLES = ['ADMINISTRATOR', 'MEDICAL_SUPERINTENDENT', 'SYSADMIN'] as const;

/** "I am on duty as X for department Y from now." Escalations resolve to this. */
export const startDuty = defineRoute<StartDutyBody>({
  method: 'post',
  path: '/duty',
  access: { kind: 'staff', roles: 'ANY' },
  body: startDutyBody,
  handler: async (ctx) => {
    const staff = ctx.staff!;
    const dept = await ctx.db.department.findUnique({ where: { id: ctx.body.departmentId } });
    if (!dept) throw errors.notFound('Department');
    // One active session per person per duty role and department.
    const existing = await ctx.db.dutySession.findFirst({
      where: {
        staffId: staff.id,
        dutyRole: ctx.body.dutyRole,
        departmentId: dept.id,
        endedAt: null,
      },
    });
    if (existing) return { body: { dutySession: existing } };
    const session = await ctx.db.dutySession.create({
      data: {
        staffId: staff.id,
        dutyRole: ctx.body.dutyRole,
        departmentId: dept.id,
        startedAt: ctx.now,
      },
    });
    await ctx.audit({
      action: 'duty.start',
      entityType: 'DutySession',
      entityId: session.id,
      after: { dutyRole: session.dutyRole, departmentId: dept.id },
    });
    return { status: 201, body: { dutySession: session } };
  },
});

export const endDuty = defineRoute({
  method: 'post',
  path: '/duty/:id/end',
  access: { kind: 'staff', roles: 'ANY' },
  handler: async (ctx) => {
    const staff = ctx.staff!;
    const session = await ctx.db.dutySession
      .findUnique({ where: { id: ctx.params.id! } })
      .catch(() => null);
    if (!session) throw errors.notFound('Duty session');
    const isAdmin = (DUTY_ADMIN_ROLES as readonly string[]).includes(staff.loginRole);
    if (session.staffId !== staff.id && !isAdmin) throw errors.forbidden();
    if (session.endedAt !== null) return { body: { dutySession: session } };
    const ended = await ctx.db.dutySession.update({
      where: { id: session.id },
      data: { endedAt: ctx.now },
    });
    await ctx.audit({
      action: 'duty.end',
      entityType: 'DutySession',
      entityId: session.id,
      before: { endedAt: null },
      after: { endedAt: ctx.now, endedBy: staff.id },
    });
    return { body: { dutySession: ended } };
  },
});

/** Who is on duty now. Staff names are for staff screens only, never public. */
export const activeDuty = defineRoute({
  method: 'get',
  path: '/duty/active',
  access: { kind: 'staff', roles: 'ANY' },
  handler: async (ctx) => {
    const departmentId =
      typeof ctx.query.departmentId === 'string' ? ctx.query.departmentId : undefined;
    const sessions = await ctx.db.dutySession.findMany({
      where: { endedAt: null, ...(departmentId ? { departmentId } : {}) },
      include: { staff: { select: { id: true, name: true } } },
      orderBy: { startedAt: 'desc' },
    });
    return { body: { sessions } };
  },
});

export const dutyRoutes = [startDuty, endDuty, activeDuty];
