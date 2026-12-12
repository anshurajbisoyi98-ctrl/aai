// M2 — Red-flag triage (P-03, P-04). Persona: triage nurse (30–90 s per patient).
import {
  ageYears,
  assess,
  isPostOp,
  latestVerifiedLab,
  planTimerChange,
  tierActions,
  tierSourceForRole,
  triageOutcome,
  validateTierLowering,
  type TimerPlan,
} from '@hosp/rules';
import {
  canTransition,
  TERMINAL_STATES,
  type DepartmentKind,
  type Tier,
  type TimerKind,
  type TriageBody,
  type VisitState,
} from '@hosp/shared';
/* eslint-disable @typescript-eslint/no-explicit-any -- services are body-agnostic */
import type { Ctx } from '../http/context.ts';
import { AppError, errors } from '../http/errors.ts';
import { loadRecord } from './record.ts';
import { ALL_VISIT_TIMERS } from './service.ts';
import { visitView } from './view.ts';

async function loadVisit(ctx: Ctx<any>, visitId: string) {
  const visit = await ctx.db.visit.findUnique({ where: { id: visitId } }).catch(() => null);
  if (!visit) throw errors.notFound('Visit');
  const dept = await ctx.db.department.findUniqueOrThrow({
    where: { id: visit.currentDepartmentId },
  });
  return { visit, dept };
}

function assertOpen(state: VisitState) {
  if ((TERMINAL_STATES as readonly VisitState[]).includes(state)) {
    throw new AppError(409, 'VISIT_CLOSED', 'This visit is closed. Issue a new token if needed.');
  }
}

/** Cancel, then start, the clocks a plan names. Immediate alerts fire after commit. */
async function applyTimerPlan(
  ctx: Ctx<any>,
  plan: TimerPlan,
  subject: { subjectType: 'Visit'; subjectId: string; departmentId: string },
) {
  const staff = ctx.staff!;
  const actor = { staffId: staff.id, role: staff.loginRole, deviceId: ctx.device?.id ?? null };
  // Cancel by subject only: a clock started in another department (before a transfer) must stop too.
  const which = { subjectType: subject.subjectType, subjectId: subject.subjectId };
  for (const kind of plan.cancel)
    await ctx.deps.escalations.cancel(ctx.db, kind, which, ctx.now, actor);
  let started = 0;
  for (const kind of plan.start)
    started += await ctx.deps.escalations.start(ctx.db, kind, subject, ctx.now);
  if (started > 0)
    ctx.afterCommit(() => ctx.deps.escalations.processDue(ctx.now).then(() => undefined));
}

function changed(ctx: Ctx<any>, ...departmentIds: string[]) {
  ctx.afterCommit(() => {
    for (const id of new Set(departmentIds)) ctx.deps.broadcast.departmentChanged(id);
  });
}

/**
 * The triage card opens pre-filled with everything the hospital already knows, red flags
 * first (Section 9). Staff screen only: it carries the patient's name.
 */
export async function triageCard(ctx: Ctx<any>, visitId: string) {
  const { visit, dept } = await loadVisit(ctx, visitId);
  const patient = await ctx.db.patient.findUniqueOrThrow({
    where: { id: visit.patientId },
    include: { referrals: { where: { active: true }, orderBy: { createdAt: 'desc' } } },
  });
  const { record, labs } = await loadRecord(ctx.db, patient.id);
  const rs = ctx.deps.ruleset;
  const fromRecord = assess({ record, labs, now: ctx.now }, rs);
  const referralDepts = await ctx.db.department.findMany({
    where: { id: { in: patient.referrals.map((r) => r.fromDepartmentId) } },
    select: { id: true, name: true },
  });
  const labView = (code: 'NA' | 'LACTATE', maxAgeHours: number) => {
    const l = latestVerifiedLab(labs, code, ctx.now, maxAgeHours);
    return l === null
      ? null
      : {
          code,
          value: l.value,
          hoursAgo: Math.floor((ctx.now.getTime() - l.at.getTime()) / 3_600_000),
        };
  };
  const previous = await ctx.db.triageAssessment.findMany({
    where: { visitId: visit.id },
    orderBy: { at: 'desc' },
    take: 5,
  });
  return {
    visit: visitView(visit, dept, patient.preferredLanguage, ctx.deps),
    patient: {
      name: patient.name,
      uhid: patient.uhid,
      sex: patient.sex,
      age: ageYears(patient.yearOfBirth, ctx.now),
    },
    record: {
      activeCancerTreatment: record.activeCancerTreatment,
      postOp: isPostOp(record, ctx.now),
      organFailure: record.organFailure,
      referrals: patient.referrals.map((r) => ({
        kind: r.kind,
        fromDepartment: referralDepts.find((d) => d.id === r.fromDepartmentId)?.name ?? null,
        note: r.note,
        createdAt: r.createdAt,
      })),
      labs: [
        labView('NA', rs.priorityScore.labs.sodiumMaxAgeHours),
        labView('LACTATE', rs.priorityScore.labs.lactateMaxAgeHours),
      ].filter((l) => l !== null),
    },
    /** Red flags the record alone proves: the first thing the nurse sees. */
    redFlags: fromRecord.overrides.map((o) => `OVERRIDE_${o}`),
    previous: previous.map((a) => ({
      at: a.at,
      tier: a.tier,
      score: a.score,
      news2Total: a.news2Total,
    })),
  };
}

/**
 * Save a nurse (or doctor) assessment. The rules compute NEWS2, score, overrides and tier;
 * the visit's tier may rise, never fall (Principle 6). A patient waiting for triage moves
 * on to the doctor queue in the same step, so triage costs no extra tap.
 */
export async function recordTriage(ctx: Ctx<any>, visitId: string, body: TriageBody) {
  const staff = ctx.staff!;
  const { visit, dept } = await loadVisit(ctx, visitId);
  assertOpen(visit.state);
  if (visit.state === 'TRANSFERRED_TO_EMERGENCY') {
    throw new AppError(409, 'STATE_CHANGED', 'This patient is on the way to Emergency.');
  }

  const { record, labs } = await loadRecord(ctx.db, visit.patientId);
  const assessment = assess(
    {
      record,
      labs,
      vitals: body.vitals,
      signs: body.signs,
      selfReportedPain: body.selfReportedPain,
      painVerifiedByNurse: body.painVerifiedByNurse,
      now: ctx.now,
    },
    ctx.deps.ruleset,
  );
  const outcome = triageOutcome({
    current: {
      tier: visit.tier,
      tierSource: visit.tierSource,
      reasons: visit.tierReasons,
      priorityScore: visit.priorityScore,
    },
    assessment,
    actorRole: staff.loginRole,
  });

  const saved = await ctx.db.triageAssessment.create({
    data: {
      visitId: visit.id,
      nurseId: staff.id,
      ...body.vitals,
      news2Total: assessment.news2!.total,
      news2AnySingle3: assessment.news2!.anySingle3,
      signs: body.signs,
      selfReportedPain: body.selfReportedPain ?? null,
      painVerifiedByNurse: body.selfReportedPain === undefined ? null : body.painVerifiedByNurse,
      overridesTriggered: assessment.overrides,
      score: assessment.score,
      tier: assessment.tier,
      rulesetVersion: assessment.rulesetVersion,
      at: ctx.now,
    },
  });

  const waiting = visit.state === 'AWAITING_TRIAGE' || visit.state === 'REGISTERED';
  const { count } = await ctx.db.visit.updateMany({
    where: { id: visit.id, state: visit.state },
    data: {
      tier: outcome.tier,
      tierSource: outcome.tierSource,
      tierReasons: outcome.reasons,
      priorityScore: outcome.priorityScore,
      triaged: true,
      ...(waiting ? { state: 'WAITING_CONSULT' as const } : {}),
    },
  });
  if (count === 0) {
    throw new AppError(
      409,
      'STATE_CHANGED',
      'Someone else just updated this visit. Open it again.',
    );
  }
  if (waiting) {
    const base = {
      visitId: visit.id,
      departmentId: dept.id,
      actorStaffId: staff.id,
      deviceId: ctx.device?.id ?? null,
      at: ctx.now,
    };
    if (visit.state === 'AWAITING_TRIAGE') {
      await ctx.db.visitEvent.create({
        data: { ...base, fromState: 'AWAITING_TRIAGE', toState: 'TRIAGED', reason: outcome.tier },
      });
    }
    await ctx.db.visitEvent.create({
      data: { ...base, fromState: 'TRIAGED', toState: 'WAITING_CONSULT' },
    });
  }

  await ctx.audit({
    action: 'visit.triage',
    entityType: 'Visit',
    entityId: visit.id,
    before: { tier: visit.tier, tierSource: visit.tierSource, state: visit.state },
    after: {
      assessmentId: saved.id,
      computedTier: assessment.tier,
      tier: outcome.tier,
      tierSource: outcome.tierSource,
      keptHigherTier: outcome.keptHigherTier,
      news2Total: assessment.news2!.total,
      score: assessment.score,
      overrides: assessment.overrides,
      reasons: assessment.reasons,
      rulesetVersion: assessment.rulesetVersion,
    },
  });

  const painCheckRequired = assessment.painCheckRequired && !outcome.keptHigherTier;
  await applyTimerPlan(
    ctx,
    planTimerChange({
      fromTier: visit.tier,
      toTier: outcome.tier,
      departmentKind: dept.kind,
      nurseAssessed: true,
      doctorPresent: visit.state === 'IN_CONSULT',
      painCheckRequired,
    }),
    { subjectType: 'Visit', subjectId: visit.id, departmentId: dept.id },
  );
  changed(ctx, dept.id);

  const updated = await ctx.db.visit.findUniqueOrThrow({ where: { id: visit.id } });
  const patient = await ctx.db.patient.findUniqueOrThrow({ where: { id: visit.patientId } });
  return {
    assessment: {
      news2: assessment.news2,
      score: assessment.score,
      components: assessment.components,
      overrides: assessment.overrides,
      tier: assessment.tier,
      reasons: assessment.reasons,
      painCheckRequired,
    },
    keptHigherTier: outcome.keptHigherTier,
    prompts: tierActions({
      tier: outcome.tier,
      departmentKind: dept.kind,
      nurseAssessed: true,
      painCheckRequired,
    }).prompts,
    visit: visitView(updated, dept, patient.preferredLanguage, ctx.deps),
  };
}

/**
 * A nurse or doctor sets the tier by hand. Raising needs no reason; lowering needs the
 * right role and a reason (Principle 6), and is recorded with who and why.
 */
export async function changeTier(
  ctx: Ctx<any>,
  visitId: string,
  to: Tier,
  reason: string | undefined,
) {
  const staff = ctx.staff!;
  const { visit, dept } = await loadVisit(ctx, visitId);
  assertOpen(visit.state);
  if (to === visit.tier)
    throw new AppError(400, 'SAME_TIER', 'The patient is already at this tier.');
  const lowering = validateTierLowering({
    from: visit.tier,
    to,
    actorRole: staff.loginRole,
    reason,
  });
  if (lowering === 'ROLE_NOT_ALLOWED') throw errors.forbidden();
  if (lowering === 'REASON_REQUIRED') {
    throw new AppError(400, 'REASON_REQUIRED', 'Give a reason to lower the tier.');
  }
  const isLowering = lowering === null;
  const note = reason?.trim() || null;

  const { count } = await ctx.db.visit.updateMany({
    where: { id: visit.id, tier: visit.tier },
    data: {
      tier: to,
      tierSource: tierSourceForRole(staff.loginRole),
      tierReasons: [isLowering ? 'STAFF_LOWERED' : 'STAFF_RAISED'],
      ...(isLowering ? { tierLoweredBy: staff.id, tierLoweredReason: note } : {}),
    },
  });
  if (count === 0) {
    throw new AppError(409, 'STATE_CHANGED', 'Someone else just changed this tier. Open it again.');
  }
  await ctx.audit({
    action: isLowering ? 'visit.tier_lowered' : 'visit.tier_raised',
    entityType: 'Visit',
    entityId: visit.id,
    before: { tier: visit.tier, tierSource: visit.tierSource },
    after: { tier: to, tierSource: tierSourceForRole(staff.loginRole), reason: note },
  });
  await applyTimerPlan(
    ctx,
    planTimerChange({
      fromTier: visit.tier,
      toTier: to,
      departmentKind: dept.kind,
      // A nurse or doctor judged the patient in person to make this call.
      nurseAssessed: true,
      doctorPresent: visit.state === 'IN_CONSULT',
      painCheckRequired: false,
    }),
    { subjectType: 'Visit', subjectId: visit.id, departmentId: dept.id },
  );
  changed(ctx, dept.id);
  return ctx.db.visit.findUniqueOrThrow({ where: { id: visit.id } });
}

/**
 * One-tap "Send to Emergency" from an OPD (A5). The same visit and token move to the
 * Emergency queue; the tier is kept; Emergency triages everyone, so the patient waits for
 * the Emergency nurse and the Emergency clocks start now.
 */
export async function sendToEmergency(ctx: Ctx<any>, visitId: string, reason: string | undefined) {
  const staff = ctx.staff!;
  const { visit, dept } = await loadVisit(ctx, visitId);
  assertOpen(visit.state);
  if (
    dept.kind !== 'OPD' ||
    !canTransition(visit.state, 'TRANSFERRED_TO_EMERGENCY', { inOpd: true })
  ) {
    throw new AppError(
      409,
      'ILLEGAL_TRANSITION',
      'Only a patient in an OPD can be sent to Emergency.',
    );
  }
  const note = reason?.trim() || null;
  if (visit.tier !== 'RED' && note === null) {
    throw new AppError(400, 'REASON_REQUIRED', 'Give a short reason for sending this patient.');
  }
  const emergency = await ctx.db.department.findFirst({
    where: { kind: 'EMERGENCY' },
    orderBy: { code: 'asc' },
  });
  if (!emergency) {
    throw new AppError(
      409,
      'NO_EMERGENCY_DEPARTMENT',
      'No Emergency department is set up. Call IT.',
    );
  }

  const { count } = await ctx.db.visit.updateMany({
    where: { id: visit.id, state: visit.state, currentDepartmentId: dept.id },
    data: {
      state: 'AWAITING_TRIAGE',
      currentDepartmentId: emergency.id,
      triaged: false,
      sendToNurseReason: 'EMERGENCY_UNIVERSAL_TRIAGE',
      queuedAt: ctx.now,
    },
  });
  if (count === 0) {
    throw new AppError(
      409,
      'STATE_CHANGED',
      'Someone else just updated this visit. Scan the slip again.',
    );
  }
  const base = {
    visitId: visit.id,
    actorStaffId: staff.id,
    deviceId: ctx.device?.id ?? null,
    at: ctx.now,
  };
  await ctx.db.visitEvent.create({
    data: {
      ...base,
      departmentId: dept.id,
      fromState: visit.state,
      toState: 'TRANSFERRED_TO_EMERGENCY',
      reason: note ?? visit.tier,
    },
  });
  await ctx.db.visitEvent.create({
    data: {
      ...base,
      departmentId: emergency.id,
      fromState: 'TRANSFERRED_TO_EMERGENCY',
      toState: 'AWAITING_TRIAGE',
      reason: 'EMERGENCY_UNIVERSAL_TRIAGE',
    },
  });
  await ctx.audit({
    action: 'visit.sent_to_emergency',
    entityType: 'Visit',
    entityId: visit.id,
    before: { state: visit.state, departmentId: dept.id },
    after: { state: 'AWAITING_TRIAGE', departmentId: emergency.id, tier: visit.tier, reason: note },
  });

  // OPD clocks end; Emergency's start now, owned by Emergency's duty roles.
  const start = tierActions({
    tier: visit.tier,
    departmentKind: 'EMERGENCY' as DepartmentKind,
    nurseAssessed: false,
    painCheckRequired: false,
  }).startTimers;
  await applyTimerPlan(
    ctx,
    { cancel: ALL_VISIT_TIMERS as TimerKind[], start },
    { subjectType: 'Visit', subjectId: visit.id, departmentId: emergency.id },
  );
  changed(ctx, dept.id, emergency.id);
  return ctx.db.visit.findUniqueOrThrow({ where: { id: visit.id } });
}
