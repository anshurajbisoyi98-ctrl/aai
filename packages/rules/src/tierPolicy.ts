import {
  TIER_LOWERING_ROLES,
  type DepartmentKind,
  type LoginRole,
  type Tier,
  type TierSource,
  type TimerKind,
  type VisitState,
} from '@hosp/shared/enums';
import { assess, isLower, type Assessment, type AssessmentInput } from './assess.ts';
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
