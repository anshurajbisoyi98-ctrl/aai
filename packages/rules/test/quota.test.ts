import { describe, expect, it } from 'vitest';
import {
  decideTicket,
  effectiveGeneralCapacity,
  radiologyHoldExpiresAt,
  reserveEligibility,
  reserveReleaseAt,
  splitCapacity,
  type Eligibility,
  type QuotaState,
} from '../src/index.ts';
import { NOW } from './fixtures.ts';

const quota = (patch: Partial<QuotaState> = {}): QuotaState => ({
  generalCapacity: 80,
  reserveCapacity: 20,
  generalIssued: 80,
  reserveIssued: 0,
  continuityIssued: 0,
  reserveReleased: false,
  continuityCap: 10,
  ...patch,
});

const SOS: Eligibility = { group: 'SOS_OR_RED', reason: 'ACTIVE_SOS_REFERRAL' };
const AMBER: Eligibility = { group: 'AMBER', reason: 'AMBER_TODAY' };
const CONT: Eligibility = { group: 'CONTINUITY', reason: 'CONTINUITY_REVIEW_DUE' };

describe('capacity split (Section 8.6)', () => {
  it('80 / 20 by default, continuity at most half the reserve', () => {
    expect(splitCapacity(100)).toEqual({ general: 80, reserve: 20, continuityCap: 10 });
  });

  it('rounds the reserve up and the continuity share down', () => {
    expect(splitCapacity(7, 20)).toEqual({ general: 5, reserve: 2, continuityCap: 1 });
    expect(splitCapacity(3, 20)).toEqual({ general: 2, reserve: 1, continuityCap: 0 });
    expect(splitCapacity(0, 20)).toEqual({ general: 0, reserve: 0, continuityCap: 0 });
  });

  it.each([
    [-1, 20],
    [1.5, 20],
    [10, -1],
    [10, 101],
    [10, Number.NaN],
  ])('rejects %d at %d%%', (c, p) => {
    expect(() => splitCapacity(c, p)).toThrow(RangeError);
  });
});

describe('reserve eligibility (record or nurse only)', () => {
  const none = {
    hasActiveSosReferral: false,
    tierToday: null,
    isContinuityPatient: false,
    reviewDueToday: false,
  };
  it('priority order SOS > RED > AMBER > continuity', () => {
    expect(reserveEligibility({ ...none, hasActiveSosReferral: true, tierToday: 'AMBER' })).toEqual(
      SOS,
    );
    expect(reserveEligibility({ ...none, tierToday: 'RED' })).toEqual({
      group: 'SOS_OR_RED',
      reason: 'RED_TODAY',
    });
    expect(
      reserveEligibility({
        ...none,
        tierToday: 'AMBER',
        isContinuityPatient: true,
        reviewDueToday: true,
      }),
    ).toEqual(AMBER);
    expect(
      reserveEligibility({ ...none, isContinuityPatient: true, reviewDueToday: true }),
    ).toEqual(CONT);
  });

  it('a cancer patient without a review due today is not eligible (A4)', () => {
    expect(reserveEligibility({ ...none, isContinuityPatient: true })).toBeNull();
    expect(reserveEligibility({ ...none, reviewDueToday: true })).toBeNull();
    expect(reserveEligibility({ ...none, tierToday: 'GREEN' })).toBeNull();
  });
});

describe('ticket decision', () => {
  it('uses the general pool while it has room, for everyone', () => {
    expect(decideTicket(quota({ generalIssued: 79 }), null)).toEqual({ kind: 'GENERAL' });
    expect(decideTicket(quota({ generalIssued: 79 }), SOS)).toEqual({ kind: 'GENERAL' });
  });

  it('general pool never consumes the reserve', () => {
    expect(decideTicket(quota(), null)).toMatchObject({
      kind: 'NOT_AVAILABLE',
      reason: 'GENERAL_FULL_NOT_ELIGIBLE',
      advice: 'SEND_TO_NURSE_IF_UNWELL',
    });
  });

  it('A2: general full, SOS gets the reserve', () => {
    expect(decideTicket(quota(), SOS)).toEqual({ kind: 'RESERVE', eligibility: SOS });
  });

  it('A3: reserve exhausted, SOS/RED issued over cap — never refused', () => {
    expect(decideTicket(quota({ reserveIssued: 20 }), SOS)).toEqual({
      kind: 'OVER_CAP',
      eligibility: SOS,
    });
  });

  it('reserve exhausted: AMBER and continuity are not issued over cap', () => {
    expect(decideTicket(quota({ reserveIssued: 20 }), AMBER)).toMatchObject({
      kind: 'NOT_AVAILABLE',
      reason: 'RESERVE_FULL',
    });
    expect(decideTicket(quota({ reserveIssued: 20, continuityIssued: 10 }), CONT)).toMatchObject({
      kind: 'NOT_AVAILABLE',
      reason: 'RESERVE_FULL',
    });
  });

  it('continuity patients use at most their share, leaving room for acute cases', () => {
    expect(decideTicket(quota({ reserveIssued: 9, continuityIssued: 9 }), CONT)).toMatchObject({
      kind: 'RESERVE',
    });
    expect(decideTicket(quota({ reserveIssued: 10, continuityIssued: 10 }), CONT)).toMatchObject({
      kind: 'NOT_AVAILABLE',
      reason: 'CONTINUITY_SHARE_FULL',
    });
    expect(decideTicket(quota({ reserveIssued: 10, continuityIssued: 10 }), AMBER)).toMatchObject({
      kind: 'RESERVE',
    });
  });

  it('after release, unused reserve joins the general pool; SOS still covered over cap', () => {
    const released = quota({ reserveIssued: 5, reserveReleased: true });
    expect(effectiveGeneralCapacity(released)).toBe(95);
    expect(effectiveGeneralCapacity(quota({ reserveIssued: 25, reserveReleased: true }))).toBe(80);
    expect(decideTicket({ ...released, generalIssued: 94 }, null)).toEqual({ kind: 'GENERAL' });
    expect(decideTicket({ ...released, generalIssued: 95 }, AMBER)).toMatchObject({
      kind: 'NOT_AVAILABLE',
      reason: 'RESERVE_FULL',
    });
    expect(decideTicket({ ...released, generalIssued: 95 }, SOS)).toMatchObject({
      kind: 'OVER_CAP',
    });
  });
});

describe('quota timers', () => {
  it('releases the reserve 90 minutes before a 16:00 close (Kolkata)', () => {
    expect(reserveReleaseAt('2026-12-03', '16:00').toISOString()).toBe('2026-12-03T09:00:00.000Z');
  });

  it('radiology hold lasts 4 hours', () => {
    expect(radiologyHoldExpiresAt(NOW).toISOString()).toBe('2026-12-03T09:00:00.000Z');
  });
});
