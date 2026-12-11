import type { LabCode, LabSource } from '@hosp/shared/enums';
import { rulesetV1, type Ruleset } from './ruleset.ts';
import { addMinutes, kolkataYear } from './time.ts';

/** What the hospital record knows about a patient, at the moment of assessment. */
export interface PatientRecord {
  yearOfBirth: number;
  activeCancerTreatment: boolean;
  /** End of the post-operative window (surgery date + postOpWindowDays), if any. */
  postOpUntil: Date | null;
  organFailure: boolean;
  /** An active intra-hospital SOS or admission referral exists. */
  hasActiveSosReferral: boolean;
}

export interface LabValue {
  code: LabCode;
  value: number;
  source: LabSource;
  /** Staff who confirmed the value. Required for PHOTO_VERIFIED. */
  verifiedBy: string | null;
  at: Date;
}

/**
 * Age in whole years from year of birth only. Using the calendar-year difference can
 * overstate age by under a year, which errs on the cautious side (DECISIONS.md D-006).
 */
export function ageYears(yearOfBirth: number, now: Date): number {
  return Math.max(0, kolkataYear(now) - yearOfBirth);
}

/** End of the post-op window for a surgery date. */
export function postOpUntilFromSurgery(surgeryAt: Date, rs: Ruleset = rulesetV1): Date {
  return addMinutes(surgeryAt, rs.highRisk.postOpWindowDays * 24 * 60);
}

export function isPostOp(record: PatientRecord, now: Date): boolean {
  return record.postOpUntil !== null && record.postOpUntil.getTime() >= now.getTime();
}

/** Active cancer treatment, or post-op within the window, or organ failure (Section 8.2). */
export function isHighRiskCondition(record: PatientRecord, now: Date): boolean {
  return record.activeCancerTreatment || isPostOp(record, now) || record.organFailure;
}

/**
 * Continuity patient (Section 8.6 group 3): active cancer treatment or post-op within the
 * window. Organ failure alone does not make a continuity patient.
 */
export function isContinuityPatient(record: PatientRecord, now: Date): boolean {
  return record.activeCancerTreatment || isPostOp(record, now);
}

/**
 * A lab result counts when it came from the lab system, or was entered by hand by staff,
 * or was read from a photo and confirmed by a named staff member (Section 8.2).
 */
export function isVerifiedLab(lab: LabValue): boolean {
  if (lab.source === 'PHOTO_VERIFIED') return lab.verifiedBy !== null && lab.verifiedBy !== '';
  return true;
}

/**
 * Latest verified value of a lab, if it is no older than maxAgeHours. Results dated in the
 * future (clock error) are ignored rather than trusted.
 */
export function latestVerifiedLab(
  labs: readonly LabValue[],
  code: LabCode,
  now: Date,
  maxAgeHours: number,
): LabValue | null {
  const maxAgeMs = maxAgeHours * 3_600_000;
  let latest: LabValue | null = null;
  for (const lab of labs) {
    if (lab.code !== code || !isVerifiedLab(lab)) continue;
    const age = now.getTime() - lab.at.getTime();
    if (age < 0 || age > maxAgeMs) continue;
    if (latest === null || lab.at.getTime() > latest.at.getTime()) latest = lab;
  }
  return latest;
}
