import type { LabValue, PatientRecord, Ruleset, Vitals } from '../src/index.ts';
import { rulesetV1 } from '../src/index.ts';

export const NOW = new Date('2026-12-03T05:00:00.000Z'); // 10:30 IST

export const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

export const record = (patch: Partial<PatientRecord> = {}): PatientRecord => ({
  yearOfBirth: 1990,
  activeCancerTreatment: false,
  postOpUntil: null,
  organFailure: false,
  hasActiveSosReferral: false,
  ...patch,
});

export const lab = (patch: Partial<LabValue> & Pick<LabValue, 'code' | 'value'>): LabValue => ({
  source: 'LIS',
  verifiedBy: null,
  at: hoursAgo(1),
  ...patch,
});

export const normalVitals: Vitals = {
  rr: 16,
  spo2: 98,
  spo2Scale: 1,
  onOxygen: false,
  sbp: 120,
  hr: 70,
  consciousness: 'A',
  tempC: 37,
};

/** Origin case (synthetic): female, 80, cancer treatment, SOS referral, Na 126, lactate 3.1. */
export const originRecord = record({
  yearOfBirth: 1946,
  activeCancerTreatment: true,
  hasActiveSosReferral: true,
});
export const originLabs: LabValue[] = [
  lab({ code: 'NA', value: 126, at: hoursAgo(5) }),
  lab({ code: 'LACTATE', value: 3.1, at: hoursAgo(5) }),
];

export const clone = (): Ruleset => structuredClone(rulesetV1);
