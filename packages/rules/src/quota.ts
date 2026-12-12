import type { EligibilityGroup, Tier } from '@hosp/shared/enums';
import { rulesetV1, type Ruleset } from './ruleset.ts';
import { addMinutes, kolkataWallClockToUtc } from './time.ts';

export interface CapacitySplit {
  general: number;
  reserve: number;
  /** Most reserve tickets that continuity patients (group 3) may use. */
  continuityCap: number;
}

/**
 * Split daily capacity into the general pool and the protected reserve (Section 8.6).
 * The reserve is rounded UP so a small department still keeps at least one protected slot
 * (DECISIONS.md D-007). The continuity share is rounded DOWN so acute cases keep room.
 */
export function splitCapacity(
  dailyCapacity: number,
  reservePct: number = rulesetV1.quota.defaultReservePct,
  rs: Ruleset = rulesetV1,
): CapacitySplit {
  if (!Number.isInteger(dailyCapacity) || dailyCapacity < 0) {
    throw new RangeError(`Invalid daily capacity: ${dailyCapacity}`);
  }
  if (!Number.isFinite(reservePct) || reservePct < 0 || reservePct > 100) {
    throw new RangeError(`Invalid reserve percentage: ${reservePct}`);
  }
  const reserve = Math.ceil((dailyCapacity * reservePct) / 100);
  const continuityCap = Math.floor((reserve * rs.quota.continuityMaxShareOfReservePct) / 100);
  return { general: dailyCapacity - reserve, reserve, continuityCap };
}

export interface EligibilityFacts {
  hasActiveSosReferral: boolean;
  /** Highest tier recorded for the patient today (record pre-tier or nurse/doctor). */
  tierToday: Tier | null;
  /** Active cancer treatment, or post-op within the window. */
  isContinuityPatient: boolean;
  /** A doctor-ordered review (FollowUp) is due today in this department. */
  reviewDueToday: boolean;
}

export type EligibilityReason =
  'ACTIVE_SOS_REFERRAL' | 'RED_TODAY' | 'AMBER_TODAY' | 'CONTINUITY_REVIEW_DUE';

export interface Eligibility {
  group: EligibilityGroup;
  reason: EligibilityReason;
}

/**
 * Reserve eligibility, from the record or a nurse triage only — never the patient's own
 * claim. Priority order: SOS/RED, then AMBER, then continuity with review due today.
 * Being a cancer patient alone is not enough.
 */
export function reserveEligibility(f: EligibilityFacts): Eligibility | null {
  if (f.hasActiveSosReferral) return { group: 'SOS_OR_RED', reason: 'ACTIVE_SOS_REFERRAL' };
  if (f.tierToday === 'RED') return { group: 'SOS_OR_RED', reason: 'RED_TODAY' };
  if (f.tierToday === 'AMBER') return { group: 'AMBER', reason: 'AMBER_TODAY' };
  if (f.isContinuityPatient && f.reviewDueToday) {
    return { group: 'CONTINUITY', reason: 'CONTINUITY_REVIEW_DUE' };
  }
  return null;
}

export interface QuotaState {
  generalCapacity: number;
  reserveCapacity: number;
  generalIssued: number;
  reserveIssued: number;
  /** Reserve tickets issued to continuity patients (group 3). */
  continuityIssued: number;
  /** Unused reserve has been released to the general pool. */
  reserveReleased: boolean;
  continuityCap: number;
}

export type TicketDecision =
  | { kind: 'GENERAL' }
  | { kind: 'RESERVE'; eligibility: Eligibility }
  | { kind: 'OVER_CAP'; eligibility: Eligibility }
  | {
      kind: 'NOT_AVAILABLE';
      reason: 'GENERAL_FULL_NOT_ELIGIBLE' | 'RESERVE_FULL' | 'CONTINUITY_SHARE_FULL';
      /** The clerk never judges symptoms: unwell patients go to the triage nurse. */
      advice: 'SEND_TO_NURSE_IF_UNWELL';
    };

/** General pool capacity, including reserve released at end of day. */
export function effectiveGeneralCapacity(q: QuotaState): number {
  return q.reserveReleased
    ? q.generalCapacity + Math.max(0, q.reserveCapacity - q.reserveIssued)
    : q.generalCapacity;
}

/**
 * Which pool a ticket comes from (Section 8.6). The general pool can never consume the
 * reserve. SOS and RED patients are never refused: with no room left they are issued over
 * cap (audited and alerted by the caller). The database layer must apply the decision
 * atomically; this function only decides.
 */
export function decideTicket(q: QuotaState, eligibility: Eligibility | null): TicketDecision {
  if (q.generalIssued < effectiveGeneralCapacity(q)) return { kind: 'GENERAL' };
  if (eligibility === null) {
    return {
      kind: 'NOT_AVAILABLE',
      reason: 'GENERAL_FULL_NOT_ELIGIBLE',
      advice: 'SEND_TO_NURSE_IF_UNWELL',
    };
  }
  const reserveOpen = !q.reserveReleased && q.reserveIssued < q.reserveCapacity;
  const continuityBlocked =
    eligibility.group === 'CONTINUITY' && q.continuityIssued >= q.continuityCap;
  if (reserveOpen && !continuityBlocked) return { kind: 'RESERVE', eligibility };
  if (eligibility.group === 'SOS_OR_RED') return { kind: 'OVER_CAP', eligibility };
  return {
    kind: 'NOT_AVAILABLE',
    reason: continuityBlocked && reserveOpen ? 'CONTINUITY_SHARE_FULL' : 'RESERVE_FULL',
    advice: 'SEND_TO_NURSE_IF_UNWELL',
  };
}

/** When unused reserve is released to the general pool: before department close. */
export function reserveReleaseAt(
  kolkataDateStr: string,
  closeTimeHHMM: string,
  rs: Ruleset = rulesetV1,
): Date {
  return addMinutes(
    kolkataWallClockToUtc(kolkataDateStr, closeTimeHHMM),
    -rs.quota.reserveReleaseMinutesBeforeClose,
  );
}

/** When a radiology reserve hold expires if no scan is ordered. */
export function radiologyHoldExpiresAt(heldAt: Date, rs: Ruleset = rulesetV1): Date {
  return addMinutes(heldAt, rs.quota.radiologyHoldMinutes);
}
