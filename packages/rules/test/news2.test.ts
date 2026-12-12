import { describe, expect, it } from 'vitest';
import { bandPoints, news2, rulesetV1, type Vitals } from '../src/index.ts';

/** All-zero baseline vitals. */
const base: Vitals = {
  rr: 16,
  spo2: 98,
  spo2Scale: 1,
  onOxygen: false,
  sbp: 120,
  hr: 70,
  consciousness: 'A',
  tempC: 37.0,
};

const score = (patch: Partial<Vitals>) => news2({ ...base, ...patch });

describe('NEWS2 band edges (Section 8.1)', () => {
  it('baseline scores 0', () => {
    expect(score({})).toMatchObject({ total: 0, anySingle3: false });
  });

  it.each([
    [8, 3],
    [9, 1],
    [11, 1],
    [12, 0],
    [20, 0],
    [21, 2],
    [24, 2],
    [25, 3],
  ])('respiration rate %i -> %i', (rr, pts) => {
    expect(score({ rr }).parts.rr).toBe(pts);
  });

  it.each([
    [91, 3],
    [92, 2],
    [93, 2],
    [94, 1],
    [95, 1],
    [96, 0],
    [100, 0],
  ])('SpO2 scale 1 %i -> %i', (spo2, pts) => {
    expect(score({ spo2 }).parts.spo2).toBe(pts);
  });

  it.each([
    // [spo2, onOxygen, points]
    [83, false, 3],
    [84, false, 2],
    [85, false, 2],
    [86, false, 1],
    [87, false, 1],
    [88, false, 0],
    [92, false, 0],
    [93, false, 0],
    [99, false, 0],
    [88, true, 0],
    [92, true, 0],
    [93, true, 1],
    [94, true, 1],
    [95, true, 2],
    [96, true, 2],
    [97, true, 3],
  ] as const)('SpO2 scale 2 %i on oxygen=%s -> %i', (spo2, onOxygen, pts) => {
    expect(score({ spo2, onOxygen, spo2Scale: 2 }).parts.spo2).toBe(pts);
  });

  it('supplemental oxygen scores 2, air scores 0', () => {
    expect(score({ onOxygen: true }).parts.airOrOxygen).toBe(2);
    expect(score({ onOxygen: false }).parts.airOrOxygen).toBe(0);
  });

  it.each([
    [90, 3],
    [91, 2],
    [100, 2],
    [101, 1],
    [110, 1],
    [111, 0],
    [219, 0],
    [220, 3],
  ])('systolic BP %i -> %i', (sbp, pts) => {
    expect(score({ sbp }).parts.sbp).toBe(pts);
  });

  it.each([
    [40, 3],
    [41, 1],
    [50, 1],
    [51, 0],
    [90, 0],
    [91, 1],
    [110, 1],
    [111, 2],
    [130, 2],
    [131, 3],
  ])('pulse %i -> %i', (hr, pts) => {
    expect(score({ hr }).parts.hr).toBe(pts);
  });

  it.each([
    ['A', 0],
    ['C', 3],
    ['V', 3],
    ['P', 3],
    ['U', 3],
  ] as const)('consciousness %s -> %i', (consciousness, pts) => {
    expect(score({ consciousness }).parts.consciousness).toBe(pts);
  });

  it.each([
    [35.0, 3],
    [35.1, 1],
    [36.0, 1],
    [36.1, 0],
    [38.0, 0],
    [38.1, 1],
    [39.0, 1],
    [39.1, 2],
  ])('temperature %f -> %i', (tempC, pts) => {
    expect(score({ tempC }).parts.temp).toBe(pts);
  });

  it('flags any single parameter scoring 3', () => {
    expect(score({ rr: 25 })).toMatchObject({ total: 3, anySingle3: true });
    expect(score({ rr: 21, spo2: 94 })).toMatchObject({ total: 3, anySingle3: false });
  });

  it('origin case vitals score 4 (B2)', () => {
    const r = news2({
      rr: 22,
      spo2: 95,
      spo2Scale: 1,
      onOxygen: false,
      sbp: 124,
      hr: 98,
      consciousness: 'A',
      tempC: 37.4,
    });
    expect(r.total).toBe(4);
    expect(r.anySingle3).toBe(false);
  });

  it('maximum total is 20', () => {
    const r = news2({
      rr: 30,
      spo2: 80,
      spo2Scale: 1,
      onOxygen: true,
      sbp: 80,
      hr: 150,
      consciousness: 'U',
      tempC: 34,
    });
    expect(r.total).toBe(20);
  });

  it.each(['rr', 'spo2', 'sbp', 'hr', 'tempC'] as const)('rejects invalid %s', (field) => {
    expect(() => score({ [field]: Number.NaN })).toThrow(RangeError);
    expect(() => score({ [field]: -1 })).toThrow(RangeError);
  });
});

describe('bandPoints', () => {
  it('throws when the ruleset has no open top band', () => {
    expect(() => bandPoints([{ max: 10, points: 0 }], 11)).toThrow(RangeError);
  });

  it('ruleset version is recorded', () => {
    expect(rulesetV1.version).toMatch(/draft/);
    expect(rulesetV1.clinicalSignoff).toBe(false);
  });
});
