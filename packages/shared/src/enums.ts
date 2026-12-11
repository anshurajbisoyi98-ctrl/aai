/** Enumerations shared by rules, API and web. Values match MASTER_PROMPT.md exactly. */

export const TIERS = ['RED', 'AMBER', 'GREEN'] as const;
export type Tier = (typeof TIERS)[number];

export const TIER_SOURCES = ['RECORD', 'NURSE', 'DOCTOR'] as const;
export type TierSource = (typeof TIER_SOURCES)[number];

export const CONSCIOUSNESS = ['A', 'C', 'V', 'P', 'U'] as const;
export type Consciousness = (typeof CONSCIOUSNESS)[number];

export const DEPARTMENT_KINDS = ['OPD', 'EMERGENCY', 'RADIOLOGY', 'WARD', 'ICU'] as const;
export type DepartmentKind = (typeof DEPARTMENT_KINDS)[number];

/** Login roles: what a user may do (Section 12). */
export const LOGIN_ROLES = [
  'CLERK',
  'TRIAGE_NURSE',
  'NURSE',
  'DOCTOR',
  'WARD_INCHARGE',
  'ADMINISTRATOR',
  'MEDICAL_SUPERINTENDENT',
  'IT',
  'SYSADMIN',
] as const;
export type LoginRole = (typeof LOGIN_ROLES)[number];

/** Login roles that must use a full password login, not a device PIN (Section 12). */
export const STRONG_AUTH_ROLES: readonly LoginRole[] = ['ADMINISTRATOR', 'IT', 'SYSADMIN'];

/** Login roles allowed to lower a tier, with a reason (Principle 6). */
export const TIER_LOWERING_ROLES: readonly LoginRole[] = ['TRIAGE_NURSE', 'NURSE', 'DOCTOR'];

/** Duty roles: who an escalation goes to (Section 8.7). */
export const DUTY_ROLES = [
  'TRIAGE_LEAD',
  'DEPT_DUTY_INCHARGE',
  'WARD_NURSE',
  'HEAD_NURSE',
  'CASUALTY_MO',
  'DEPARTMENT_HEAD',
  'DUTY_ADMIN',
  'DUTY_MS',
  'IT_ON_CALL',
] as const;
export type DutyRole = (typeof DUTY_ROLES)[number];

/**
 * Escalation targets that are not duty roles but are resolved from the subject itself
 * (e.g. the doctor scheduled for a room, Section 8.7 "Room not opened").
 */
export const SUBJECT_TARGETS = ['SCHEDULED_DOCTOR'] as const;
export type SubjectTarget = (typeof SUBJECT_TARGETS)[number];
export type EscalationTarget = DutyRole | SubjectTarget;

export const VISIT_STATES = [
  'REGISTERED',
  'AWAITING_TRIAGE',
  'TRIAGED',
  'WAITING_CONSULT',
  'IN_CONSULT',
  'DIAGNOSTICS',
  'CLOSED',
  'TRANSFERRED_TO_EMERGENCY',
  'LEFT_WITHOUT_BEING_SEEN',
] as const;
export type VisitState = (typeof VISIT_STATES)[number];

export const LAB_CODES = ['NA', 'LACTATE'] as const;
export type LabCode = (typeof LAB_CODES)[number];

export const LAB_SOURCES = ['LIS', 'MANUAL', 'PHOTO_VERIFIED'] as const;
export type LabSource = (typeof LAB_SOURCES)[number];

export const REFERRAL_KINDS = ['SOS_ADMISSION', 'CONSULT'] as const;
export type ReferralKind = (typeof REFERRAL_KINDS)[number];

export const TICKET_POOLS = ['GENERAL', 'RESERVE'] as const;
export type TicketPool = (typeof TICKET_POOLS)[number];

export const ELIGIBILITY_GROUPS = ['SOS_OR_RED', 'AMBER', 'CONTINUITY'] as const;
export type EligibilityGroup = (typeof ELIGIBILITY_GROUPS)[number];

export const TIMER_KINDS = [
  'RED_ARRIVAL_ALERT',
  'RED_NURSE_ASSESSMENT',
  'RED_DOCTOR_REVIEW_OPD',
  'RED_DOCTOR_REVIEW_EMERGENCY',
  'AMBER_DOCTOR_REVIEW',
  'PAIN_NURSE_CHECK',
  'ROOM_NOT_OPENED',
  'BED_REFUSAL',
  'TICKET_OVER_CAP',
  'PROBLEM_REPORT_CLUSTER',
] as const;
export type TimerKind = (typeof TIMER_KINDS)[number];

export const AUTH_METHODS = ['PIN', 'PASSWORD'] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];
