import { kolkataDate, recordPreTier, tierActions } from '@hosp/rules';
import {
  canTransition,
  MANUAL_TRANSITION_ROLES,
  REASON_REQUIRED_STATES,
  TERMINAL_STATES,
  type DepartmentKind,
  type TimerKind,
  type VisitState,
} from '@hosp/shared';
import { opaqueCode } from '../crypto.ts';
/* eslint-disable @typescript-eslint/no-explicit-any -- services are body-agnostic */
import type { Ctx } from '../http/context.ts';
import { AppError, errors } from '../http/errors.ts';
import { loadRecord } from './record.ts';
import { visitView } from './view.ts';

/** Departments where a counter may open a visit (wards admit from visits, M5). */
const VISIT_DEPARTMENT_KINDS: readonly DepartmentKind[] = ['OPD', 'EMERGENCY'];

const DOCTOR_REVIEW_TIMERS: TimerKind[] = [
  'RED_DOCTOR_REVIEW_OPD',
  'RED_DOCTOR_REVIEW_EMERGENCY',
  'AMBER_DOCTOR_REVIEW',
];
export const ALL_VISIT_TIMERS: TimerKind[] = [
  ...DOCTOR_REVIEW_TIMERS,
  'RED_ARRIVAL_ALERT',
  'RED_NURSE_ASSESSMENT',
  'PAIN_NURSE_CHECK',
];

/**
 * Next token number from this device's block for today. One atomic upsert, so two requests
 * from the same counter can never get the same number.
 */
async function allocateToken(ctx: Ctx<any>, date: string): Promise<number> {
  const device = await ctx.db.device.findUniqueOrThrow({ where: { id: ctx.device!.id } });
  const rows = await ctx.db.$queryRaw<{ lastIssued: number }[]>`
    INSERT INTO "TokenCounter" ("deviceId", "date", "lastIssued")
    VALUES (${device.id}::uuid, ${date}, ${device.tokenBlockStart})
    ON CONFLICT ("deviceId", "date")
    DO UPDATE SET "lastIssued" = "TokenCounter"."lastIssued" + 1
    RETURNING "lastIssued"`;
  const n = rows[0]!.lastIssued;
  if (n > device.tokenBlockEnd) {
    throw new AppError(
      409,
      'TOKEN_BLOCK_EXHAUSTED',
      'This counter has used all its token numbers for today. Use the paper log and call IT.',
    );
  }
  return n;
}

/** Start whatever timers a tier needs; immediate alerts fire right after commit. */
async function startTierTimers(
  ctx: Ctx<any>,
  visit: { id: string; tier: 'RED' | 'AMBER' | 'GREEN'; currentDepartmentId: string },
  departmentKind: DepartmentKind,
  nurseAssessed: boolean,
) {
  const actions = tierActions({
    tier: visit.tier,
    departmentKind,
    nurseAssessed,
    painCheckRequired: false,
  });
  for (const kind of actions.startTimers) {
    await ctx.deps.escalations.start(
      ctx.db,
      kind,
      { subjectType: 'Visit', subjectId: visit.id, departmentId: visit.currentDepartmentId },
      ctx.now,
    );
  }
  if (actions.startTimers.length > 0) {
    ctx.afterCommit(async () => {
      await ctx.deps.escalations.processDue(ctx.now);
    });
  }
  return actions;
}

export interface IssueInput {
  patientId: string;
  clerkLooksUnwell: boolean;
  caregiverVeryUnwell: boolean;
  consent: 'GIVEN' | 'PENDING';
}

/**
 * Issue a visit token at this counter (P-02). If the patient already has an open visit
 * today, that visit is returned for reprinting instead: one token for the whole visit.
 */
export async function issueVisit(ctx: Ctx<any>, input: IssueInput) {
  const staff = ctx.staff!;
  const device = ctx.device!;
  const dept = await ctx.db.department.findUniqueOrThrow({ where: { id: device.departmentId } });
  if (!VISIT_DEPARTMENT_KINDS.includes(dept.kind)) {
    throw new AppError(
      400,
      'NOT_A_REGISTRATION_COUNTER',
      'Tokens are issued only at OPD and Emergency counters.',
    );
  }
  const patient = await ctx.db.patient
    .findUnique({ where: { id: input.patientId } })
    .catch(() => null);
  if (!patient || patient.mergedIntoId) throw errors.notFound('Patient');

  const today = kolkataDate(ctx.now);

  const open = await ctx.db.visit.findFirst({
    where: {
      patientId: patient.id,
      tokenDate: today,
      state: { notIn: TERMINAL_STATES as VisitState[] },
    },
    include: { patient: false },
    orderBy: { createdAt: 'desc' },
  });
  if (open) {
    const openDept = await ctx.db.department.findUniqueOrThrow({
      where: { id: open.currentDepartmentId },
    });
    await ctx.audit({ action: 'visit.reprint', entityType: 'Visit', entityId: open.id });
    return {
      existing: true,
      prompts: [],
      visit: visitView(open, openDept, patient.preferredLanguage, ctx.deps),
    };
  }

  const { record, labs } = await loadRecord(ctx.db, patient.id);
  const pre = recordPreTier(
    {
      departmentKind: dept.kind,
      record,
      labs,
      now: ctx.now,
      clerkLooksUnwell: input.clerkLooksUnwell,
      caregiverVeryUnwell: input.caregiverVeryUnwell,
    },
    ctx.deps.ruleset,
  );

  const tokenNumber = await allocateToken(ctx, today);
  const visit = await ctx.db.visit.create({
    data: {
      patientId: patient.id,
      tokenNumber,
      tokenCode: opaqueCode(10),
      tokenDate: today,
      state: pre.nextState,
      currentDepartmentId: dept.id,
      tier: pre.tier,
      tierSource: 'RECORD',
      triaged: false,
      priorityScore: pre.assessment.score,
      tierReasons: pre.assessment.reasons,
      sendToNurseReason:
        pre.sendToNurseReasons.length > 0 ? pre.sendToNurseReasons.join(',') : null,
      queuedAt: ctx.now,
      deviceId: device.id,
      createdAt: ctx.now,
    },
  });

  const eventBase = {
    visitId: visit.id,
    departmentId: dept.id,
    actorStaffId: staff.id,
    deviceId: device.id,
    at: ctx.now,
  };
  await ctx.db.visitEvent.create({
    data: { ...eventBase, fromState: null, toState: 'REGISTERED' },
  });
  await ctx.db.visitEvent.create({
    data: {
      ...eventBase,
      fromState: 'REGISTERED',
      toState: pre.nextState,
      reason: pre.sendToNurseReasons.length > 0 ? pre.sendToNurseReasons.join(',') : 'RECORD_GREEN',
    },
  });

  await recordConsent(ctx, patient.id, patient.preferredLanguage, input.consent);

  await ctx.audit({
    action: 'visit.issue',
    entityType: 'Visit',
    entityId: visit.id,
    after: {
      tokenNumber,
      tokenDate: today,
      departmentId: dept.id,
      state: pre.nextState,
      tier: pre.tier,
      tierSource: 'RECORD',
      priorityScore: pre.assessment.score,
      reasons: pre.assessment.reasons,
      sendToNurseReasons: pre.sendToNurseReasons,
      rulesetVersion: pre.assessment.rulesetVersion,
    },
  });

  const actions = await startTierTimers(ctx, visit, dept.kind, false);
  ctx.afterCommit(() => ctx.deps.broadcast.departmentChanged(dept.id));
  return {
    existing: false,
    prompts: actions.prompts,
    visit: visitView(visit, dept, patient.preferredLanguage, ctx.deps),
  };
}

/** Consent is recorded but never blocks care: PENDING is always accepted (Section 12). */
async function recordConsent(
  ctx: Ctx<any>,
  patientId: string,
  language: string,
  consent: 'GIVEN' | 'PENDING',
) {
  const current = await ctx.db.consent.findFirst({
    where: { patientId, purpose: 'CARE_RECORD', withdrawnAt: null },
    orderBy: { createdAt: 'desc' },
  });
  if (current?.givenAt) return;
  if (current && consent === 'GIVEN') {
    await ctx.db.consent.update({ where: { id: current.id }, data: { givenAt: ctx.now } });
    await ctx.audit({
      action: 'consent.given',
      entityType: 'Consent',
      entityId: current.id,
      before: { givenAt: null },
      after: { givenAt: ctx.now },
    });
    return;
  }
  if (current) return;
  const created = await ctx.db.consent.create({
    data: {
      patientId,
      purpose: 'CARE_RECORD',
      channel: 'COUNTER',
      language,
      givenAt: consent === 'GIVEN' ? ctx.now : null,
      createdAt: ctx.now,
    },
  });
  await ctx.audit({
    action: consent === 'GIVEN' ? 'consent.given' : 'consent.pending',
    entityType: 'Consent',
    entityId: created.id,
    after: { purpose: 'CARE_RECORD', channel: 'COUNTER', language },
  });
}

/** States the signed-in role may move this visit to now. */
export function allowedTransitions(
  from: VisitState,
  departmentKind: DepartmentKind,
  role: string,
): VisitState[] {
  return (Object.keys(MANUAL_TRANSITION_ROLES) as VisitState[]).filter(
    (to) =>
      (MANUAL_TRANSITION_ROLES[to] as readonly string[]).includes(role) &&
      canTransition(from, to, { inOpd: departmentKind === 'OPD' }),
  );
}

/** Move a visit by hand from a counter or queue screen. Every move is an event + audit row. */
export async function transitionVisit(
  ctx: Ctx<any>,
  visitId: string,
  toState: VisitState,
  reason: string | undefined,
) {
  const staff = ctx.staff!;
  const visit = await ctx.db.visit.findUnique({ where: { id: visitId } }).catch(() => null);
  if (!visit) throw errors.notFound('Visit');
  const dept = await ctx.db.department.findUniqueOrThrow({
    where: { id: visit.currentDepartmentId },
  });

  const roles = MANUAL_TRANSITION_ROLES[toState];
  if (!roles) {
    throw new AppError(
      400,
      'NOT_A_MANUAL_STEP',
      'This step is done from the triage card, not from here.',
    );
  }
  if (!roles.includes(staff.loginRole)) throw errors.forbidden();
  if (!canTransition(visit.state, toState, { inOpd: dept.kind === 'OPD' })) {
    throw new AppError(
      409,
      'ILLEGAL_TRANSITION',
      'This visit cannot move to that step now. Scan the slip again to see its current state.',
    );
  }
  if (REASON_REQUIRED_STATES.includes(toState) && (reason === undefined || reason.trim() === '')) {
    throw new AppError(400, 'REASON_REQUIRED', 'Give a short reason for this step.');
  }

  const data: Record<string, unknown> = { state: toState };
  if (toState === 'AWAITING_TRIAGE') {
    const reasons = new Set((visit.sendToNurseReason ?? '').split(',').filter(Boolean));
    reasons.add('STAFF_REQUEST');
    data.sendToNurseReason = [...reasons].join(',');
  }
  if (toState === 'IN_CONSULT' && visit.firstDoctorReviewAt === null)
    data.firstDoctorReviewAt = ctx.now;

  // Optimistic check: fails if someone else moved the visit since it was read.
  const { count } = await ctx.db.visit.updateMany({
    where: { id: visit.id, state: visit.state },
    data,
  });
  if (count === 0) {
    throw new AppError(
      409,
      'STATE_CHANGED',
      'Someone else just updated this visit. Scan the slip again.',
    );
  }

  await ctx.db.visitEvent.create({
    data: {
      visitId: visit.id,
      fromState: visit.state,
      toState,
      departmentId: visit.currentDepartmentId,
      actorStaffId: staff.id,
      deviceId: ctx.device?.id ?? null,
      reason: reason?.trim() || null,
      at: ctx.now,
    },
  });
  await ctx.audit({
    action: 'visit.transition',
    entityType: 'Visit',
    entityId: visit.id,
    before: { state: visit.state },
    after: { state: toState, reason: reason?.trim() || null },
  });

  const actor = { staffId: staff.id, role: staff.loginRole, deviceId: ctx.device?.id ?? null };
  const subject = { subjectType: 'Visit', subjectId: visit.id };
  // A doctor has seen the patient: the doctor-review clocks are satisfied.
  if (toState === 'IN_CONSULT') {
    for (const kind of DOCTOR_REVIEW_TIMERS)
      await ctx.deps.escalations.cancel(ctx.db, kind, subject, ctx.now, actor);
  }
  // A clinician closed the visit: nothing is left to escalate. A patient who LEFT is not
  // "dealt with", so their clocks keep running and surface the case (DECISIONS D-030).
  if (toState === 'CLOSED') {
    for (const kind of ALL_VISIT_TIMERS)
      await ctx.deps.escalations.cancel(ctx.db, kind, subject, ctx.now, actor);
  }

  ctx.afterCommit(() => ctx.deps.broadcast.departmentChanged(visit.currentDepartmentId));
  const updated = await ctx.db.visit.findUniqueOrThrow({ where: { id: visit.id } });
  return updated;
}
