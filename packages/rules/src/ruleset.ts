import type { DutyRole, EscalationTarget, TimerKind } from '@hosp/shared/enums';
import raw from '../config/ruleset.v1.json' with { type: 'json' };

/** A band: the first band whose `max` is >= the value wins; `max: null` is the open top band. */
export interface Band {
  max: number | null;
  points: number;
}

export interface TimerStep {
  afterMinutes: number;
  targets: EscalationTarget[];
}

export interface TimerDefinition {
  problem: string;
  steps: TimerStep[];
}

/** Every threshold and weight used anywhere. Lives in ruleset.v1.json, never hard-coded. */
export interface Ruleset {
  version: string;
  clinicalSignoff: boolean;
  news2: {
    respirationRate: Band[];
    spo2Scale1: Band[];
    spo2Scale2: { low: Band[]; onAirAtOrAbove93Points: number; onOxygen: Band[] };
    supplementalOxygenPoints: number;
    systolicBp: Band[];
    pulse: Band[];
    consciousnessNotAlertPoints: number;
    temperatureC: Band[];
  };
  priorityScore: {
    context: {
      max: number;
      ageBands: { minAge: number; points: number }[];
      highRiskConditionPoints: number;
      activeReferralPoints: number;
    };
    vitals: { max: number; news2Bands: { minNews2: number; points: number }[] };
    labs: {
      max: number;
      sodiumBelow: number;
      sodiumPoints: number;
      sodiumMaxAgeHours: number;
      lactateAbove: number;
      lactatePoints: number;
      lactateMaxAgeHours: number;
    };
    objectiveSigns: { max: number; pointsEach: number };
  };
  overrides: {
    activeReferral: boolean;
    cancerWithAcuteAbdomen: boolean;
    sodiumBelow: number;
    lactateAbove: number;
    news2AtLeast: number;
    anySingleNews2Parameter3: boolean;
  };
  tiers: {
    redMinScore: number;
    amberMinScore: number;
    amberNews2Min: number;
    amberNews2Max: number;
    anyObjectiveSignFloorAmber: boolean;
    painAmberAtLeast: number;
  };
  preTier: { sendToNurseMinRecordScore: number };
  highRisk: { postOpWindowDays: number };
  quota: {
    defaultReservePct: number;
    continuityMaxShareOfReservePct: number;
    radiologyHoldMinutes: number;
    reserveReleaseMinutesBeforeClose: number;
  };
  session: {
    idleLockSeconds: number;
    pinMinLength: number;
    pinMaxLength: number;
    pinMaxFailuresPerStaff: number;
    pinStaffLockMinutes: number;
    pinMaxFailuresPerDevicePerWindow: number;
    pinDeviceWindowMinutes: number;
  };
  timers: Record<TimerKind, TimerDefinition>;
  unfilledFallbackDutyRole: DutyRole;
}

export const rulesetV1: Ruleset = raw as Ruleset;

/** Score a value against ordered bands. */
export function bandPoints(bands: readonly Band[], value: number): number {
  for (const band of bands) {
    if (band.max === null || value <= band.max) return band.points;
  }
  throw new RangeError(`No band covers value ${value}; ruleset bands must end with max: null`);
}
