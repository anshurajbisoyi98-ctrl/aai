import type { Tier } from '@hosp/shared/enums';
import {
  ageYears,
  isHighRiskCondition,
  latestVerifiedLab,
  type LabValue,
  type PatientRecord,
} from './context.ts';
import { news2, type News2Result, type Vitals } from './news2.ts';
import { rulesetV1, type Ruleset } from './ruleset.ts';

export interface ObjectiveSigns {
  rigidityOrDistension: boolean;
  persistentVomiting: boolean;
  alteredMental: boolean;
  activeBleeding: boolean;
}

export const NO_SIGNS: ObjectiveSigns = Object.freeze({
  rigidityOrDistension: false,
  persistentVomiting: false,
  alteredMental: false,
  activeBleeding: false,
});

export interface AssessmentInput {
  record: PatientRecord;
  labs: readonly LabValue[];
  /** Absent when assessing from the record only (registration pre-tier). */
  vitals?: Vitals;
  signs?: ObjectiveSigns;
  /** Self-reported pain 0–10. Never lowers anything. */
  selfReportedPain?: number;
  painVerifiedByNurse?: boolean;
  now: Date;
}

/** Overrides: any one makes the patient RED regardless of score (Section 8.3). */
export type OverrideCode =
  | 'ACTIVE_SOS_REFERRAL'
  | 'CANCER_WITH_ACUTE_ABDOMEN'
  | 'SODIUM_CRITICAL'
  | 'LACTATE_CRITICAL'
  | 'NEWS2_HIGH'
  | 'NEWS2_SINGLE_PARAMETER_3';

/** Why the tier is what it is, in rule order. Shown to staff in plain words. */
export type ReasonCode =
  | `OVERRIDE_${OverrideCode}`
  | 'SCORE_RED'
  | 'SCORE_AMBER'
  | 'NEWS2_MEDIUM'
  | 'OBJECTIVE_SIGN'
  | 'PAIN_HIGH_UNVERIFIED';

export interface ScoreComponents {
  context: number;
  vitals: number;
  labs: number;
  signs: number;
}

export interface Assessment {
  news2: News2Result | null;
  score: number;
  components: ScoreComponents;
  overrides: OverrideCode[];
  tier: Tier;
  reasons: ReasonCode[];
  /** Pain-only AMBER that a nurse has not verified: start the 10-minute nurse check. */
  painCheckRequired: boolean;
  rulesetVersion: string;
}

function countSigns(signs: ObjectiveSigns): number {
  return [
    signs.rigidityOrDistension,
    signs.persistentVomiting,
    signs.alteredMental,
    signs.activeBleeding,
  ].filter(Boolean).length;
}

/** Priority score 0–100: orders patients within a tier (Section 8.2). */
export function priorityScore(
  input: AssessmentInput,
  n2: News2Result | null,
  rs: Ruleset = rulesetV1,
): ScoreComponents {
  const ps = rs.priorityScore;
  const { record, now } = input;

  const age = ageYears(record.yearOfBirth, now);
  const agePoints = ps.context.ageBands.find((b) => age >= b.minAge)?.points ?? 0;
  const context = Math.min(
    ps.context.max,
    agePoints +
      (isHighRiskCondition(record, now) ? ps.context.highRiskConditionPoints : 0) +
      (record.hasActiveSosReferral ? ps.context.activeReferralPoints : 0),
  );

  const vitals =
    n2 === null
      ? 0
      : Math.min(
          ps.vitals.max,
          ps.vitals.news2Bands.find((b) => n2.total >= b.minNews2)?.points ?? 0,
        );

  const na = latestVerifiedLab(input.labs, 'NA', now, ps.labs.sodiumMaxAgeHours);
  const lac = latestVerifiedLab(input.labs, 'LACTATE', now, ps.labs.lactateMaxAgeHours);
  const labs = Math.min(
    ps.labs.max,
    (na !== null && na.value < ps.labs.sodiumBelow ? ps.labs.sodiumPoints : 0) +
      (lac !== null && lac.value > ps.labs.lactateAbove ? ps.labs.lactatePoints : 0),
  );

  const signs = Math.min(
    ps.objectiveSigns.max,
    countSigns(input.signs ?? NO_SIGNS) * ps.objectiveSigns.pointsEach,
  );

  return { context, vitals, labs, signs };
}

/** Red-flag overrides (Section 8.3), in a fixed order. */
export function overrides(
  input: AssessmentInput,
  n2: News2Result | null,
  rs: Ruleset = rulesetV1,
): OverrideCode[] {
  const o = rs.overrides;
  const ps = rs.priorityScore;
  const signs = input.signs ?? NO_SIGNS;
  const out: OverrideCode[] = [];

  if (o.activeReferral && input.record.hasActiveSosReferral) out.push('ACTIVE_SOS_REFERRAL');
  if (
    o.cancerWithAcuteAbdomen &&
    input.record.activeCancerTreatment &&
    (signs.rigidityOrDistension || signs.persistentVomiting)
  ) {
    out.push('CANCER_WITH_ACUTE_ABDOMEN');
  }
  // Overrides use the same freshness windows as scoring (open question in CLINICAL_RULES.md).
  const na = latestVerifiedLab(input.labs, 'NA', input.now, ps.labs.sodiumMaxAgeHours);
  if (na !== null && na.value < o.sodiumBelow) out.push('SODIUM_CRITICAL');
  const lac = latestVerifiedLab(input.labs, 'LACTATE', input.now, ps.labs.lactateMaxAgeHours);
  if (lac !== null && lac.value > o.lactateAbove) out.push('LACTATE_CRITICAL');
  if (n2 !== null && n2.total >= o.news2AtLeast) out.push('NEWS2_HIGH');
  if (n2 !== null && o.anySingleNews2Parameter3 && n2.anySingle3) {
    out.push('NEWS2_SINGLE_PARAMETER_3');
  }
  return out;
}

const TIER_RANK: Record<Tier, number> = { GREEN: 0, AMBER: 1, RED: 2 };

/** The higher (more urgent) of two tiers. */
export function maxTier(a: Tier, b: Tier): Tier {
  return TIER_RANK[a] >= TIER_RANK[b] ? a : b;
}

export function isLower(candidate: Tier, than: Tier): boolean {
  return TIER_RANK[candidate] < TIER_RANK[than];
}

/**
 * Full assessment: NEWS2 (if vitals given), score, overrides, tier and reasons.
 * Tier rules, first match wins (Section 8.5):
 *   RED   — any override, or score >= 70
 *   AMBER — score 40–69, or NEWS2 5–6, or any objective sign, or self-reported pain >= 7
 *           with no objective findings (starts a 10-minute nurse check)
 *   GREEN — everything else
 * This function never knows the previous tier; use `recomputeTier` to apply
 * "may raise, never lowers".
 */
export function assess(input: AssessmentInput, rs: Ruleset = rulesetV1): Assessment {
  const t = rs.tiers;
  const n2 = input.vitals ? news2(input.vitals, rs) : null;
  const components = priorityScore(input, n2, rs);
  const score = components.context + components.vitals + components.labs + components.signs;
  const ovr = overrides(input, n2, rs);
  const signCount = countSigns(input.signs ?? NO_SIGNS);
  const pain = input.selfReportedPain;

  const reasons: ReasonCode[] = ovr.map((o): ReasonCode => `OVERRIDE_${o}`);
  if (score >= t.redMinScore) reasons.push('SCORE_RED');

  let tier: Tier;
  let painCheckRequired = false;
  if (reasons.length > 0) {
    tier = 'RED';
  } else {
    if (score >= t.amberMinScore) reasons.push('SCORE_AMBER');
    if (n2 !== null && n2.total >= t.amberNews2Min && n2.total <= t.amberNews2Max) {
      reasons.push('NEWS2_MEDIUM');
    }
    if (t.anyObjectiveSignFloorAmber && signCount > 0) reasons.push('OBJECTIVE_SIGN');
    const painOnly =
      reasons.length === 0 && signCount === 0 && pain !== undefined && pain >= t.painAmberAtLeast;
    if (painOnly) {
      reasons.push('PAIN_HIGH_UNVERIFIED');
      painCheckRequired = input.painVerifiedByNurse !== true;
    }
    tier = reasons.length > 0 ? 'AMBER' : 'GREEN';
  }

  return {
    news2: n2,
    score,
    components,
    overrides: ovr,
    tier,
    reasons,
    painCheckRequired,
    rulesetVersion: rs.version,
  };
}

/**
 * Recompute on new data: the computed tier may raise the current tier, never lower it
 * (Principle 6). Lowering is a staff action — see `validateTierLowering`.
 */
export function recomputeTier(current: Tier | null, computed: Tier): Tier {
  return current === null ? computed : maxTier(current, computed);
}
