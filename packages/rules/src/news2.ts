import type { Consciousness } from '@hosp/shared/enums';
import { bandPoints, rulesetV1, type Ruleset } from './ruleset.ts';

export interface Vitals {
  /** Respiration rate, breaths per minute. */
  rr: number;
  /** Oxygen saturation, %. */
  spo2: number;
  /** Scale 2 only for patients a clinician marks as hypercapnic. */
  spo2Scale: 1 | 2;
  onOxygen: boolean;
  /** Systolic blood pressure, mmHg. */
  sbp: number;
  /** Pulse, beats per minute. */
  hr: number;
  consciousness: Consciousness;
  tempC: number;
}

export interface News2Parts {
  rr: number;
  spo2: number;
  airOrOxygen: number;
  sbp: number;
  hr: number;
  consciousness: number;
  temp: number;
}

export interface News2Result {
  total: number;
  anySingle3: boolean;
  parts: News2Parts;
}

function spo2Points(v: Vitals, rs: Ruleset): number {
  const n = rs.news2;
  if (v.spo2Scale === 1) return bandPoints(n.spo2Scale1, v.spo2);
  const s2 = n.spo2Scale2;
  // Low bands are all closed (every band has a numeric max).
  const low = s2.low.find((b) => v.spo2 <= (b.max as number));
  if (low) return low.points;
  // Above the low bands: on air scores 0; on oxygen the high bands apply.
  return v.onOxygen ? bandPoints(s2.onOxygen, v.spo2) : s2.onAirAtOrAbove93Points;
}

function assertVitals(v: Vitals): void {
  const fields: [keyof Vitals, number][] = [
    ['rr', v.rr],
    ['spo2', v.spo2],
    ['sbp', v.sbp],
    ['hr', v.hr],
    ['tempC', v.tempC],
  ];
  for (const [name, value] of fields) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`Invalid vital sign ${name}: ${value}`);
    }
  }
}

/** National Early Warning Score 2 (Royal College of Physicians, 2017). Section 8.1. */
export function news2(v: Vitals, rs: Ruleset = rulesetV1): News2Result {
  assertVitals(v);
  const n = rs.news2;
  const parts: News2Parts = {
    rr: bandPoints(n.respirationRate, v.rr),
    spo2: spo2Points(v, rs),
    airOrOxygen: v.onOxygen ? n.supplementalOxygenPoints : 0,
    sbp: bandPoints(n.systolicBp, v.sbp),
    hr: bandPoints(n.pulse, v.hr),
    consciousness: v.consciousness === 'A' ? 0 : n.consciousnessNotAlertPoints,
    temp: bandPoints(n.temperatureC, v.tempC),
  };
  const values = Object.values(parts);
  return {
    total: values.reduce((a, b) => a + b, 0),
    anySingle3: values.some((p) => p === 3),
    parts,
  };
}
