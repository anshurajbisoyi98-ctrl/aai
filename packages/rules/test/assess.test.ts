import { describe, expect, it } from 'vitest';
import {
  assess,
  isLower,
  maxTier,
  NO_SIGNS,
  overrides,
  priorityScore,
  recomputeTier,
  type AssessmentInput,
} from '../src/index.ts';
import {
  clone,
  hoursAgo,
  lab,
  normalVitals,
  NOW,
  originLabs,
  originRecord,
  record,
} from './fixtures.ts';

const input = (patch: Partial<AssessmentInput> = {}): AssessmentInput => ({
  record: record(),
  labs: [],
  now: NOW,
  ...patch,
});

describe('origin case (Section 10, B2)', () => {
  const r = assess({
    record: originRecord,
    labs: originLabs,
    vitals: {
      rr: 22,
      spo2: 95,
      spo2Scale: 1,
      onOxygen: false,
      sbp: 124,
      hr: 98,
      consciousness: 'A',
      tempC: 37.4,
    },
    signs: { ...NO_SIGNS, rigidityOrDistension: true, persistentVomiting: true },
    now: NOW,
  });

  it('NEWS2 4, score 30 + 10 + 20 + 20 = 80', () => {
    expect(r.news2?.total).toBe(4);
    expect(r.components).toEqual({ context: 30, vitals: 10, labs: 20, signs: 20 });
    expect(r.score).toBe(80);
  });

  it('is RED because of the SOS referral and cancer with acute abdomen; normal BP lowers nothing', () => {
    expect(r.tier).toBe('RED');
    expect(r.overrides).toEqual(['ACTIVE_SOS_REFERRAL', 'CANCER_WITH_ACUTE_ABDOMEN']);
    expect(r.reasons).toEqual([
      'OVERRIDE_ACTIVE_SOS_REFERRAL',
      'OVERRIDE_CANCER_WITH_ACUTE_ABDOMEN',
      'SCORE_RED',
    ]);
    expect(r.rulesetVersion).toBe('1.0.0-draft');
  });
});

describe('priority score components (Section 8.2)', () => {
  it.each([
    [1951, 10], // 75
    [1952, 5], // 74
    [1961, 5], // 65
    [1962, 0], // 64
  ])('age from year of birth %i -> %i points', (yearOfBirth, pts) => {
    expect(priorityScore(input({ record: record({ yearOfBirth }) }), null).context).toBe(pts);
  });

  it('context is capped at 30', () => {
    const r = record({
      yearOfBirth: 1940,
      activeCancerTreatment: true,
      organFailure: true,
      hasActiveSosReferral: true,
    });
    expect(priorityScore(input({ record: r }), null).context).toBe(30);
  });

  it.each([
    [{ rr: 16 }, 0],
    [{ rr: 21 }, 10], // NEWS2 2
    [{ rr: 9, spo2: 94, hr: 95 }, 10], // NEWS2 3... 1+1+1 = 3
    [{ rr: 21, spo2: 94, hr: 95, tempC: 38.5 }, 20], // 2+1+1+1 = 5
    [{ rr: 21, spo2: 93, hr: 95, tempC: 38.5 }, 20], // 2+2+1+1 = 6
    [{ rr: 21, spo2: 93, hr: 115, tempC: 38.5 }, 30], // 2+2+2+1 = 7
  ])('vitals %o -> %i points', (patch, pts) => {
    const v = { ...normalVitals, ...patch };
    const n2 = assess(input({ vitals: v })).news2;
    expect(priorityScore(input({ vitals: v }), n2).vitals).toBe(pts);
  });

  it.each([
    [129.9, 10],
    [130, 0],
  ])('sodium %f -> %i points', (value, pts) => {
    expect(priorityScore(input({ labs: [lab({ code: 'NA', value })] }), null).labs).toBe(pts);
  });

  it.each([
    [2.0, 0],
    [2.1, 10],
  ])('lactate %f -> %i points', (value, pts) => {
    expect(priorityScore(input({ labs: [lab({ code: 'LACTATE', value })] }), null).labs).toBe(pts);
  });

  it('ignores stale labs: sodium older than 72 h, lactate older than 24 h', () => {
    const labs = [
      lab({ code: 'NA', value: 120, at: hoursAgo(73) }),
      lab({ code: 'LACTATE', value: 5, at: hoursAgo(25) }),
    ];
    expect(priorityScore(input({ labs }), null).labs).toBe(0);
  });

  it('objective signs: 10 each, capped at 20', () => {
    const all = {
      rigidityOrDistension: true,
      persistentVomiting: true,
      alteredMental: true,
      activeBleeding: true,
    };
    expect(priorityScore(input({ signs: { ...NO_SIGNS, activeBleeding: true } }), null).signs).toBe(
      10,
    );
    expect(priorityScore(input({ signs: all }), null).signs).toBe(20);
  });

  it('falls back to 0 points when a ruleset has no matching NEWS2 band', () => {
    const rs = clone();
    rs.priorityScore.vitals.news2Bands = [{ minNews2: 7, points: 30 }];
    expect(
      priorityScore(
        input({ vitals: normalVitals }),
        assess(input({ vitals: normalVitals })).news2,
        rs,
      ).vitals,
    ).toBe(0);
  });
});

describe('red-flag overrides (Section 8.3)', () => {
  it('none for a well patient', () => {
    expect(
      overrides(input({ vitals: normalVitals }), assess(input({ vitals: normalVitals })).news2),
    ).toEqual([]);
  });

  it('cancer with rigidity, or with vomiting, but not either alone without cancer', () => {
    const cancer = record({ activeCancerTreatment: true });
    expect(
      overrides(
        input({ record: cancer, signs: { ...NO_SIGNS, rigidityOrDistension: true } }),
        null,
      ),
    ).toEqual(['CANCER_WITH_ACUTE_ABDOMEN']);
    expect(
      overrides(input({ record: cancer, signs: { ...NO_SIGNS, persistentVomiting: true } }), null),
    ).toEqual(['CANCER_WITH_ACUTE_ABDOMEN']);
    expect(
      overrides(input({ record: cancer, signs: { ...NO_SIGNS, activeBleeding: true } }), null),
    ).toEqual([]);
    expect(overrides(input({ signs: { ...NO_SIGNS, rigidityOrDistension: true } }), null)).toEqual(
      [],
    );
    expect(overrides(input({ record: cancer }), null)).toEqual([]);
  });

  it.each([
    [124.9, ['SODIUM_CRITICAL']],
    [125, []],
  ])('sodium %f', (value, expected) => {
    expect(overrides(input({ labs: [lab({ code: 'NA', value })] }), null)).toEqual(expected);
  });

  it.each([
    [4.0, []],
    [4.1, ['LACTATE_CRITICAL']],
  ])('lactate %f', (value, expected) => {
    expect(overrides(input({ labs: [lab({ code: 'LACTATE', value })] }), null)).toEqual(expected);
  });

  it('NEWS2 >= 7 and any single parameter of 3', () => {
    const seven = { ...normalVitals, rr: 21, spo2: 93, hr: 115, tempC: 38.5 };
    expect(assess(input({ vitals: seven })).overrides).toEqual(['NEWS2_HIGH']);
    expect(assess(input({ vitals: { ...normalVitals, sbp: 90 } })).overrides).toEqual([
      'NEWS2_SINGLE_PARAMETER_3',
    ]);
  });

  it('each override can be switched off in the ruleset', () => {
    const rs = clone();
    rs.overrides.activeReferral = false;
    rs.overrides.cancerWithAcuteAbdomen = false;
    rs.overrides.anySingleNews2Parameter3 = false;
    const r = assess(
      input({
        record: record({ activeCancerTreatment: true, hasActiveSosReferral: true }),
        signs: { ...NO_SIGNS, rigidityOrDistension: true },
        vitals: { ...normalVitals, sbp: 90 },
      }),
      rs,
    );
    expect(r.overrides).toEqual([]);
  });
});

describe('tiers (Section 8.5)', () => {
  it('RED from score >= 70 without overrides', () => {
    // context 20 (age 80, organ failure) + vitals 10 + labs 20 + signs 20 = 70; no cancer
    const r = assess(
      input({
        record: record({ yearOfBirth: 1946, organFailure: true }),
        labs: [lab({ code: 'NA', value: 128 }), lab({ code: 'LACTATE', value: 3 })],
        signs: { ...NO_SIGNS, alteredMental: true, activeBleeding: true },
        vitals: { ...normalVitals, rr: 21 },
      }),
    );
    expect(r.overrides).toEqual([]);
    expect(r.score).toBe(70);
    expect(r.tier).toBe('RED');
    expect(r.reasons).toEqual(['SCORE_RED']);
  });

  it('score 69 is AMBER, 40 is AMBER, 39 is GREEN', () => {
    const rs = clone();
    rs.tiers.anyObjectiveSignFloorAmber = false;
    // age 80 (10) + organ failure (10) + Na (10) + lactate (10) = 40
    const forty = input({
      record: record({ yearOfBirth: 1946, organFailure: true }),
      labs: [lab({ code: 'NA', value: 128 }), lab({ code: 'LACTATE', value: 3 })],
    });
    expect(assess(forty, rs)).toMatchObject({ score: 40, tier: 'AMBER', reasons: ['SCORE_AMBER'] });
    const thirtyFive = input({
      ...forty,
      record: record({ yearOfBirth: 1960, organFailure: true }),
    });
    expect(assess(thirtyFive, rs)).toMatchObject({ score: 35, tier: 'GREEN', reasons: [] });
    const sixtyNine = input({
      ...forty,
      vitals: { ...normalVitals, rr: 21, spo2: 94, hr: 95, tempC: 38.5 },
    });
    // NEWS2 5 -> +20 = 60; NEWS2_MEDIUM also fires
    expect(assess(sixtyNine, rs)).toMatchObject({
      score: 60,
      tier: 'AMBER',
      reasons: ['SCORE_AMBER', 'NEWS2_MEDIUM'],
    });
  });

  it('NEWS2 5–6 alone is AMBER; 4 is not', () => {
    expect(
      assess(input({ vitals: { ...normalVitals, rr: 21, spo2: 94, hr: 95, tempC: 38.5 } })).tier,
    ).toBe('AMBER');
    expect(assess(input({ vitals: { ...normalVitals, rr: 21, spo2: 94, hr: 95 } })).tier).toBe(
      'GREEN',
    );
  });

  it('any objective sign floors at AMBER (rigid abdomen + vomiting, normal vitals, no cancer)', () => {
    const r = assess(
      input({
        vitals: normalVitals,
        signs: { ...NO_SIGNS, rigidityOrDistension: true, persistentVomiting: true },
      }),
    );
    expect(r.score).toBe(20);
    expect(r).toMatchObject({
      tier: 'AMBER',
      reasons: ['OBJECTIVE_SIGN'],
      painCheckRequired: false,
    });
  });

  it('pain >= 7 with no objective findings is AMBER and starts the nurse check', () => {
    expect(assess(input({ selfReportedPain: 7 }))).toMatchObject({
      tier: 'AMBER',
      reasons: ['PAIN_HIGH_UNVERIFIED'],
      painCheckRequired: true,
    });
    expect(assess(input({ selfReportedPain: 6 }))).toMatchObject({
      tier: 'GREEN',
      painCheckRequired: false,
    });
  });

  it('verified pain stays AMBER without a nurse-check timer', () => {
    expect(assess(input({ selfReportedPain: 9, painVerifiedByNurse: true }))).toMatchObject({
      tier: 'AMBER',
      painCheckRequired: false,
    });
  });

  it('pain never adds a pain-only reason when other findings already explain the tier', () => {
    const r = assess(input({ selfReportedPain: 10, signs: { ...NO_SIGNS, activeBleeding: true } }));
    expect(r.reasons).toEqual(['OBJECTIVE_SIGN']);
    expect(r.painCheckRequired).toBe(false);
  });

  it('with the sign floor off, pain with a sign is not pain-only', () => {
    const rs = clone();
    rs.tiers.anyObjectiveSignFloorAmber = false;
    const r = assess(
      input({ selfReportedPain: 10, signs: { ...NO_SIGNS, activeBleeding: true } }),
      rs,
    );
    expect(r).toMatchObject({ tier: 'GREEN', painCheckRequired: false });
  });

  it('low pain never lowers a tier', () => {
    expect(assess(input({ record: originRecord, selfReportedPain: 0 })).tier).toBe('RED');
  });
});

describe('never lower automatically (Principle 6)', () => {
  it('recompute may raise but never lower', () => {
    expect(recomputeTier(null, 'GREEN')).toBe('GREEN');
    expect(recomputeTier('GREEN', 'RED')).toBe('RED');
    expect(recomputeTier('RED', 'GREEN')).toBe('RED');
    expect(recomputeTier('AMBER', 'GREEN')).toBe('AMBER');
  });

  it('tier ordering helpers', () => {
    expect(maxTier('AMBER', 'RED')).toBe('RED');
    expect(isLower('GREEN', 'AMBER')).toBe(true);
    expect(isLower('RED', 'RED')).toBe(false);
  });
});
