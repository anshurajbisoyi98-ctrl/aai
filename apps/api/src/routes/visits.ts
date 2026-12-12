import { kolkataDate, orderQueue } from '@hosp/rules';
import {
  issueVisitBody,
  QR_PREFIX,
  TERMINAL_STATES,
  tokenCodeSchema,
  transitionVisitBody,
  type DepartmentKind,
  type IssueVisitBody,
  type TransitionVisitBody,
  type VisitState,
} from '@hosp/shared';
import type { Ctx } from '../http/context.ts';
import { errors } from '../http/errors.ts';
import { defineRoute } from '../http/route.ts';
import { allowedTransitions, issueVisit, transitionVisit } from '../visits/service.ts';
import { visitView } from '../visits/view.ts';

const STAFF_ROLES = ['CLERK', 'TRIAGE_NURSE', 'NURSE', 'DOCTOR', 'WARD_INCHARGE'] as const;

/** Issue a visit token at a registration counter (P-02). */
export const createVisit = defineRoute<IssueVisitBody>({
  method: 'post',
  path: '/visits',
  access: { kind: 'staff', roles: ['CLERK'], device: true },
  body: issueVisitBody,
  handler: async (ctx) => {
    const result = await issueVisit(ctx, ctx.body);
    return { status: result.existing ? 200 : 201, body: result };
  },
});

export async function visitDetail<B>(ctx: Ctx<B>, visitId: string) {
  const v = await ctx.db.visit.findUniqueOrThrow({
    where: { id: visitId },
    include: {
      patient: {
        select: { name: true, uhid: true, yearOfBirth: true, sex: true, preferredLanguage: true },
      },
      events: { orderBy: { at: 'asc' } },
    },
  });
  const dept = await ctx.db.department.findUniqueOrThrow({ where: { id: v.currentDepartmentId } });
  const events = await Promise.all(
    v.events.map(async (e) => {
      const actor = e.actorStaffId
        ? await ctx.db.staff.findUnique({
            where: { id: e.actorStaffId },
            select: { loginRole: true },
          })
        : null;
      return {
        fromState: e.fromState,
        toState: e.toState,
        reason: e.reason,
        at: e.at,
        actorRole: actor?.loginRole ?? null,
      };
    }),
  );
  return {
    visit: visitView(v, dept, v.patient.preferredLanguage, ctx.deps),
    // Staff screen only. Never sent to public endpoints.
    patient: {
      name: v.patient.name,
      uhid: v.patient.uhid,
      yearOfBirth: v.patient.yearOfBirth,
      sex: v.patient.sex,
    },
    events,
    allowedTransitions: allowedTransitions(
      v.state,
      dept.kind as DepartmentKind,
      ctx.staff!.loginRole,
    ),
  };
}

/**
 * Counter scan: open a visit from the QR on its slip (or the code typed by hand).
 * Accepts the raw QR text ("HTA1:CODE") or the bare code.
 */
export const visitByToken = defineRoute({
  method: 'get',
  path: '/visits/by-token/:code',
  access: { kind: 'staff', roles: STAFF_ROLES },
  handler: async (ctx) => {
    const raw = decodeURIComponent(ctx.params.code!).trim().toUpperCase();
    const code = raw.startsWith(QR_PREFIX) ? raw.slice(QR_PREFIX.length) : raw;
    if (!tokenCodeSchema.safeParse(code).success) throw errors.notFound('Slip');
    const v = await ctx.db.visit.findUnique({ where: { tokenCode: code }, select: { id: true } });
    if (!v) throw errors.notFound('Slip');
    return { body: await visitDetail(ctx, v.id) };
  },
});

export const changeVisitState = defineRoute<TransitionVisitBody>({
  method: 'post',
  path: '/visits/:id/transition',
  access: { kind: 'staff', roles: STAFF_ROLES },
  body: transitionVisitBody,
  handler: async (ctx) => {
    const v = await transitionVisit(ctx, ctx.params.id!, ctx.body.toState, ctx.body.reason);
    return { body: await visitDetail(ctx, v.id) };
  },
});

/**
 * Today's queue for a department, in acuity order (RED, AMBER, GREEN; then score; then
 * arrival). Token numbers only: staff call patients by token, so names are not needed here.
 */
export const departmentQueue = defineRoute({
  method: 'get',
  path: '/queue/:departmentId',
  access: { kind: 'staff', roles: STAFF_ROLES },
  handler: async (ctx) => {
    const visits = await ctx.db.visit
      .findMany({
        where: {
          currentDepartmentId: ctx.params.departmentId!,
          tokenDate: kolkataDate(ctx.now),
          state: { notIn: TERMINAL_STATES as VisitState[] },
        },
      })
      .catch(() => []);
    const ordered = orderQueue(visits);
    return {
      body: {
        queue: ordered.map((v) => ({
          id: v.id,
          tokenNumber: v.tokenNumber,
          tokenCode: v.tokenCode,
          tier: v.tier,
          triaged: v.triaged,
          state: v.state,
          priorityScore: v.priorityScore,
          tierReasons: v.tierReasons,
          sendToNurseReasons: v.sendToNurseReason ? v.sendToNurseReason.split(',') : [],
          waitingMinutes: Math.floor((ctx.now.getTime() - v.queuedAt.getTime()) / 60_000),
        })),
      },
    };
  },
});

export const visitRoutes = [createVisit, visitByToken, changeVisitState, departmentQueue];
