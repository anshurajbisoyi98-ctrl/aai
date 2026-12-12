import { describe, expect, it } from 'vitest';
import {
  addMinutes,
  ageYears,
  isContinuityPatient,
  isHighRiskCondition,
  isPostOp,
  isVerifiedLab,
  kolkataDate,
  kolkataWallClockToUtc,
  kolkataYear,
  latestVerifiedLab,
  minutesBetween,
  postOpUntilFromSurgery,
} from '../src/index.ts';
import { NOW, hoursAgo, lab, record } from './fixtures.ts';

describe('time (Asia/Kolkata)', () => {
  it('uses the Kolkata date, which rolls over at 18:30 UTC', () => {
    expect(kolkataDate(new Date('2026-12-03T18:29:59Z'))).toBe('2026-12-03');
    expect(kolkataDate(new Date('2026-12-03T18:30:00Z'))).toBe('2026-12-04');
    expect(kolkataYear(new Date('2026-12-31T18:30:00Z'))).toBe(2027);
  });

  it('converts Kolkata wall-clock time to UTC', () => {
    expect(kolkataWallClockToUtc('2026-12-03', '16:00').toISOString()).toBe(
      '2026-12-03T10:30:00.000Z',
    );
    expect(kolkataWallClockToUtc('2026-12-03', '00:00').toISOString()).toBe(
      '2026-12-02T18:30:00.000Z',
    );
  });

  it.each([
    ['2026-12-03', '4:00'],
    ['03-12-2026', '16:00'],
    ['2026-12-03', '24:00'],
    ['2026-12-03', '12:60'],
    ['2026-13-45', '12:00'],
  ])('rejects invalid %s %s', (d, t) => {
    expect(() => kolkataWallClockToUtc(d, t)).toThrow(RangeError);
  });

  it('adds and measures minutes', () => {
    expect(minutesBetween(NOW, addMinutes(NOW, 90))).toBe(90);
  });
});

describe('patient context', () => {
  it('age is the Kolkata calendar-year difference, never negative', () => {
    expect(ageYears(1946, NOW)).toBe(80);
    expect(ageYears(2030, NOW)).toBe(0);
  });

  it('post-op window lasts 30 days from surgery', () => {
    const surgery = new Date('2026-11-10T00:00:00Z');
    expect(postOpUntilFromSurgery(surgery).toISOString()).toBe('2026-12-10T00:00:00.000Z');
    expect(isPostOp(record({ postOpUntil: postOpUntilFromSurgery(surgery) }), NOW)).toBe(true);
    expect(isPostOp(record({ postOpUntil: hoursAgo(1) }), NOW)).toBe(false);
    expect(isPostOp(record(), NOW)).toBe(false);
  });

  it('high-risk condition: cancer, post-op or organ failure', () => {
    expect(isHighRiskCondition(record(), NOW)).toBe(false);
    expect(isHighRiskCondition(record({ activeCancerTreatment: true }), NOW)).toBe(true);
    expect(isHighRiskCondition(record({ postOpUntil: addMinutes(NOW, 60) }), NOW)).toBe(true);
    expect(isHighRiskCondition(record({ organFailure: true }), NOW)).toBe(true);
  });

  it('continuity patient excludes organ failure alone', () => {
    expect(isContinuityPatient(record({ organFailure: true }), NOW)).toBe(false);
    expect(isContinuityPatient(record({ activeCancerTreatment: true }), NOW)).toBe(true);
    expect(isContinuityPatient(record({ postOpUntil: addMinutes(NOW, 60) }), NOW)).toBe(true);
  });
});

describe('lab verification and freshness', () => {
  it('photo values count only when a named staff member confirmed them', () => {
    expect(isVerifiedLab(lab({ code: 'NA', value: 1, source: 'LIS' }))).toBe(true);
    expect(isVerifiedLab(lab({ code: 'NA', value: 1, source: 'MANUAL' }))).toBe(true);
    expect(isVerifiedLab(lab({ code: 'NA', value: 1, source: 'PHOTO_VERIFIED' }))).toBe(false);
    expect(
      isVerifiedLab(lab({ code: 'NA', value: 1, source: 'PHOTO_VERIFIED', verifiedBy: '' })),
    ).toBe(false);
    expect(
      isVerifiedLab(lab({ code: 'NA', value: 1, source: 'PHOTO_VERIFIED', verifiedBy: 's1' })),
    ).toBe(true);
  });

  it('picks the latest verified value inside the window', () => {
    const labs = [
      lab({ code: 'NA', value: 120, at: hoursAgo(80) }), // too old
      lab({ code: 'NA', value: 128, at: hoursAgo(10) }),
      lab({ code: 'NA', value: 135, at: hoursAgo(2) }), // latest
      lab({ code: 'NA', value: 124, at: hoursAgo(1), source: 'PHOTO_VERIFIED' }), // unverified
      lab({ code: 'NA', value: 110, at: hoursAgo(-1) }), // future-dated: ignored
      lab({ code: 'LACTATE', value: 5, at: hoursAgo(1) }), // other code
    ];
    expect(latestVerifiedLab(labs, 'NA', NOW, 72)?.value).toBe(135);
  });

  it('includes a value exactly at the age limit and excludes one just past it', () => {
    expect(
      latestVerifiedLab([lab({ code: 'NA', value: 1, at: hoursAgo(72) })], 'NA', NOW, 72),
    ).not.toBeNull();
    expect(
      latestVerifiedLab([lab({ code: 'NA', value: 1, at: hoursAgo(72.01) })], 'NA', NOW, 72),
    ).toBeNull();
  });

  it('keeps the newer value when an older one comes later in the list', () => {
    const labs = [
      lab({ code: 'NA', value: 130, at: hoursAgo(1) }),
      lab({ code: 'NA', value: 120, at: hoursAgo(5) }),
    ];
    expect(latestVerifiedLab(labs, 'NA', NOW, 72)?.value).toBe(130);
  });
});
