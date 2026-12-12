import {
  TIER_LOWERING_ROLES,
  type DepartmentKind,
  type LoginRole,
  type Tier,
  type TierSource,
  type TimerKind,
  type VisitState,
} from '@hosp/shared/enums';
import { assess, isLower, recomputeTier, type Assessment, type AssessmentInput } from './assess.ts';
import { rulesetV1, type Ruleset } from './ruleset.ts';

export type TierLoweringError = 'NOT_A_LOWERING' | 'ROLE_NOT_ALLOWED' | 'REASON_REQUIRED';

/**
 * Only a nurse or doctor can lower a tier, and only with a recorded reason (Principle 6).
 * Returns null when allowed.
 */
export function validateTierLowering(args: {
  from: Tier;
  to: Tier;
  actorRole: LoginRole;
  reason: string | null | undefined;
}): TierLoweringError | null {
  if (!isLower(args.to, args.from)) return 'NOT_A_LOWERING';
  if (!TIER_LOWERING_ROLES.includes(args.actorRole)) return 'ROLE_NOT_ALLOWED';
  if (args.reason === null || args.reason === undefined || args.reason.trim() === '') {
    return 'REASON_REQUIRED';
  }
  return null;
}

/** The role's tier source when it sets a tier by hand. */
export function tierSourceForRole(role: LoginRole): TierSource {
  return role === 'DOCTOR' ? 'DOCTOR' : 'NURSE';
}

export type SendToNurseReason =
  | 'EMERGENCY_UNIVERSAL_TRIAGE'
  | 'RECORD_RED'
  | 'RECORD_SCORE'
  | 'CLERK_LOOKS_UNWELL'
  | 'CAREGIVER_VERY_UNWELL';

export interface PreTierResult {
  assessment: Assessment;
  tier: Tier;
  tierSource: 'RECORD';
  /** Where the visit goes after registration. */
  nextState: Extract<VisitState, 'AWAITING_TRIAGE' | 'WAITING_CONSULT'>;
  sendToNurseReasons: SendToNurseReason[];
}

/**
 * Record pre-tier at registration (Section 8.4). Runs the rules on record data only:
 * no vitals and no observed signs. The clerk's "looks unwell" tick is an observation that
 * sends the patient to the nurse; it never sets a tier.
 */
export function recordPreTier(
  args: {
    departmentKind: DepartmentKind;
    record: AssessmentInput['record'];
    labs: AssessmentInput['labs'];
    now: Date;
    clerkLooksUnwell?: boolean;
    caregiverVeryUnwell?: boolean;
  },
  rs: Ruleset = rulesetV1,
): PreTierResult {
  const assessment = assess({ record: args.record, labs: args.labs, now: args.now }, rs);
  const reasons: SendToNurseReason[] = [];
  if (args.departmentKind === 'EMERGENCY') reasons.push('EMERGENCY_UNIVERSAL_TRIAGE');
  if (assessment.tier === 'RED') reasons.push('RECORD_RED');
  if (assessment.score >= rs.preTier.sendToNurseMinRecordScore) reasons.push('RECORD_SCORE');
  if (args.clerkLooksUnwell === true) reasons.push('CLERK_LOOKS_UNWELL');
  if (args.caregiverVeryUnwell === true) reasons.push('CAREGIVER_VERY_UNWELL');
  return {
    assessment,
    tier: assessment.tier,
    tierSource: 'RECORD',
    nextState: reasons.length > 0 ? 'AWAITING_TRIAGE' : 'WAITING_CONSULT',
    sendToNurseReasons: reasons,
  };
}

export type TierPrompt = 'SEND_TO_EMERGENCY' | 'MOVE_TO_FRONT';

export interface TierActions {
  /** Timers to start now (each is an escalation chain). */
  startTimers: TimerKind[];
  prompts: TierPrompt[];
}

/**
 * What a tier triggers (Section 8.5): the system alerts and prompts; people decide.
 */
export function tierActions(args: {
  tier: Tier;
  departmentKind: DepartmentKind;
  nurseAssessed: boolean;
  painCheckRequired: boolean;
}): TierActions {
  const startTimers: TimerKind[] = [];
  const prompts: TierPrompt[] = [];
  if (args.tier === 'RED') {
    prompts.push('MOVE_TO_FRONT');
    if (!args.nurseAssessed) startTimers.push('RED_ARRIVAL_ALERT', 'RED_NURSE_ASSESSMENT');
    startTimers.push(
      args.departmentKind === 'EMERGENCY' ? 'RED_DOCTOR_REVIEW_EMERGENCY' : 'RED_DOCTOR_REVIEW_OPD',
    );
    if (args.departmentKind === 'OPD') prompts.push('SEND_TO_EMERGENCY');
  } else if (args.tier === 'AMBER') {
    startTimers.push('AMBER_DOCTOR_REVIEW');
  }
  if (args.painCheckRequired) startTimers.push('PAIN_NURSE_CHECK');
  return { startTimers, prompts };
}

/** Shown when recompute found a lower tier but the current one is kept (Principle 6). */
export const TIER_KEPT = 'TIER_KEPT';

export interface TriageOutcome {
  tier: Tier;
  tierSource: TierSource;
  /** Rule codes behind the resulting tier, in plain-words order. */
  reasons: string[];
  priorityScore: number;
  /** The assessment computed a lower tier; the current tier stays until staff lower it. */
  keptHigherTier: boolean;
}

/**
 * Apply a new nurse/doctor assessment to a visit (Section 8.5). The tier may rise, never
 * fall; the priority score never falls automatically either, so position in the queue is
 * not lost because one reading looked better. Lowering is a separate staff action.
 */
export function triageOutcome(args: {
  current: {
    tier: Tier;
    tierSource: TierSource;
    reasons: readonly string[];
    priorityScore: number;
  };
  assessment: Pick<Assessment, 'tier' | 'reasons' | 'score'>;
  actorRole: LoginRole;
}): TriageOutcome {
  const { current, assessment } = args;
  const tier = recomputeTier(current.tier, assessment.tier);
  const kept = tier !== assessment.tier;
  return {
    tier,
    tierSource: kept ? current.tierSource : tierSourceForRole(args.actorRole),
    reasons: kept
      ? [...current.reasons.filter((r) => r !== TIER_KEPT), TIER_KEPT]
      : [...assessment.reasons],
    priorityScore: Math.max(current.priorityScore, assessment.score),
    keptHigherTier: kept,
  };
}

/** Clocks that wait for a nurse to assess a RED patient. */
export const NURSE_ASSESSMENT_TIMERS: readonly TimerKind[] = [
  'RED_ARRIVAL_ALERT',
  'RED_NURSE_ASSESSMENT',
];

/** The doctor-review clock a tier runs in a department, if any (Section 8.5). */
export function doctorReviewTimer(tier: Tier, departmentKind: DepartmentKind): TimerKind | null {
  if (tier === 'RED') {
    return departmentKind === 'EMERGENCY' ? 'RED_DOCTOR_REVIEW_EMERGENCY' : 'RED_DOCTOR_REVIEW_OPD';
  }
  return tier === 'AMBER' ? 'AMBER_DOCTOR_REVIEW' : null;
}

export interface TimerPlan {
  start: TimerKind[];
  cancel: TimerKind[];
}

/**
 * Which clocks start and stop when a visit is assessed or its tier changes. A clock that is
 * already right for the tier keeps running from its original start: re-assessing a patient
 * never pushes their deadline back.
 *  - A nurse assessment satisfies the RED nurse clocks.
 *  - A rise to RED before any nurse assessment starts them.
 *  - The doctor-review clock follows the tier, unless a doctor is with the patient now.
 *  - The 10-minute pain check runs only while a pain-only AMBER is unverified.
 */
export function planTimerChange(args: {
  fromTier: Tier;
  toTier: Tier;
  departmentKind: DepartmentKind;
  nurseAssessed: boolean;
  doctorPresent: boolean;
  painCheckRequired: boolean;
}): TimerPlan {
  const start: TimerKind[] = [];
  const cancel: TimerKind[] = [];
  if (args.nurseAssessed) cancel.push(...NURSE_ASSESSMENT_TIMERS);
  else if (args.toTier === 'RED' && args.fromTier !== 'RED') start.push(...NURSE_ASSESSMENT_TIMERS);

  const before = doctorReviewTimer(args.fromTier, args.departmentKind);
  const after = doctorReviewTimer(args.toTier, args.departmentKind);
  if (before !== after) {
    if (before !== null) cancel.push(before);
    if (after !== null && !args.doctorPresent) start.push(after);
  }

  (args.painCheckRequired ? start : cancel).push('PAIN_NURSE_CHECK');
  return { start, cancel };
}
