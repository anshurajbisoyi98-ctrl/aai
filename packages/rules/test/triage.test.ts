import { describe, expect, it } from 'vitest';
import { doctorReviewTimer, planTimerChange, TIER_KEPT, triageOutcome } from '../src/index.ts';

const current = (tier: 'RED' | 'AMBER' | 'GREEN', reasons: string[] = [], score = 0) => ({
  tier,
  tierSource: 'RECORD' as const,
  reasons,
  priorityScore: score,
});

describe('triageOutcome (may raise, never lowers)', () => {
  it('raises a record GREEN to the nurse-computed AMBER, sourced NURSE', () => {
    const o = triageOutcome({
      current: current('GREEN', [], 10),
      assessment: { tier: 'AMBER', reasons: ['OBJECTIVE_SIGN'], score: 30 },
      actorRole: 'TRIAGE_NURSE',
    });
    expect(o).toEqual({
      tier: 'AMBER',
      tierSource: 'NURSE',
      reasons: ['OBJECTIVE_SIGN'],
      priorityScore: 30,
      keptHigherTier: false,
    });
  });

  it('B2/B4: a record RED stays RED when the reading computes lower; reasons say so', () => {
    const o = triageOutcome({
      current: current('RED', ['OVERRIDE_ACTIVE_SOS_REFERRAL'], 50),
      assessment: { tier: 'GREEN', reasons: [], score: 40 },
      actorRole: 'TRIAGE_NURSE',
    });
    expect(o.tier).toBe('RED');
    expect(o.tierSource).toBe('RECORD');
    expect(o.keptHigherTier).toBe(true);
    expect(o.priorityScore).toBe(50);
    expect(o.reasons).toEqual(['OVERRIDE_ACTIVE_SOS_REFERRAL', TIER_KEPT]);
    // Kept twice: the marker is not repeated.
    const again = triageOutcome({
      current: { ...o, reasons: o.reasons },
      assessment: { tier: 'AMBER', reasons: ['SCORE_AMBER'], score: 45 },
      actorRole: 'DOCTOR',
    });
    expect(again.reasons).toEqual(['OVERRIDE_ACTIVE_SOS_REFERRAL', TIER_KEPT]);
  });

  it('same tier recomputed by a doctor takes the new reasons and the doctor as source', () => {
    const o = triageOutcome({
      current: current('RED', ['OVERRIDE_ACTIVE_SOS_REFERRAL'], 50),
      assessment: {
        tier: 'RED',
        reasons: ['OVERRIDE_ACTIVE_SOS_REFERRAL', 'SCORE_RED'],
        score: 80,
      },
      actorRole: 'DOCTOR',
    });
    expect(o).toMatchObject({
      tier: 'RED',
      tierSource: 'DOCTOR',
      priorityScore: 80,
      keptHigherTier: false,
    });
    expect(o.reasons).toEqual(['OVERRIDE_ACTIVE_SOS_REFERRAL', 'SCORE_RED']);
  });
});

describe('doctorReviewTimer', () => {
  it('maps tier and department to the doctor clock', () => {
    expect(doctorReviewTimer('RED', 'OPD')).toBe('RED_DOCTOR_REVIEW_OPD');
    expect(doctorReviewTimer('RED', 'EMERGENCY')).toBe('RED_DOCTOR_REVIEW_EMERGENCY');
    expect(doctorReviewTimer('AMBER', 'OPD')).toBe('AMBER_DOCTOR_REVIEW');
    expect(doctorReviewTimer('GREEN', 'EMERGENCY')).toBeNull();
  });
});

describe('planTimerChange', () => {
  const base = {
    departmentKind: 'OPD' as const,
    nurseAssessed: true,
    doctorPresent: false,
    painCheckRequired: false,
  };

  it('nurse triage of a record-RED patient: nurse clocks stop, doctor clock keeps running', () => {
    expect(planTimerChange({ ...base, fromTier: 'RED', toTier: 'RED' })).toEqual({
      start: [],
      cancel: ['RED_ARRIVAL_ALERT', 'RED_NURSE_ASSESSMENT', 'PAIN_NURSE_CHECK'],
    });
  });

  it('GREEN raised to RED by triage: RED doctor clock starts, no nurse clocks', () => {
    expect(planTimerChange({ ...base, fromTier: 'GREEN', toTier: 'RED' })).toEqual({
      start: ['RED_DOCTOR_REVIEW_OPD'],
      cancel: ['RED_ARRIVAL_ALERT', 'RED_NURSE_ASSESSMENT', 'PAIN_NURSE_CHECK'],
    });
  });

  it('raised to RED without a nurse (doctor or manual change): nurse clocks start too', () => {
    const p = planTimerChange({ ...base, nurseAssessed: false, fromTier: 'AMBER', toTier: 'RED' });
    expect(p.start).toEqual(['RED_ARRIVAL_ALERT', 'RED_NURSE_ASSESSMENT', 'RED_DOCTOR_REVIEW_OPD']);
    expect(p.cancel).toEqual(['AMBER_DOCTOR_REVIEW', 'PAIN_NURSE_CHECK']);
  });

  it('no nurse yet and no rise to RED: nurse clocks are left as they are', () => {
    const red = planTimerChange({ ...base, nurseAssessed: false, fromTier: 'RED', toTier: 'RED' });
    expect(red).toEqual({ start: [], cancel: ['PAIN_NURSE_CHECK'] });
    const amber = planTimerChange({
      ...base,
      nurseAssessed: false,
      fromTier: 'GREEN',
      toTier: 'AMBER',
    });
    expect(amber.start).toEqual(['AMBER_DOCTOR_REVIEW']);
  });

  it('lowered RED to AMBER: RED doctor clock stops, AMBER clock starts', () => {
    const p = planTimerChange({
      ...base,
      fromTier: 'RED',
      toTier: 'AMBER',
      departmentKind: 'EMERGENCY',
    });
    expect(p.start).toEqual(['AMBER_DOCTOR_REVIEW']);
    expect(p.cancel).toContain('RED_DOCTOR_REVIEW_EMERGENCY');
  });

  it('lowered to GREEN: no doctor clock; nobody is started while a doctor is present', () => {
    expect(planTimerChange({ ...base, fromTier: 'AMBER', toTier: 'GREEN' }).start).toEqual([]);
    expect(
      planTimerChange({ ...base, fromTier: 'GREEN', toTier: 'AMBER', doctorPresent: true }).start,
    ).toEqual([]);
  });

  it('pain-only AMBER not verified: the 10-minute nurse check starts', () => {
    const p = planTimerChange({
      ...base,
      fromTier: 'GREEN',
      toTier: 'AMBER',
      painCheckRequired: true,
    });
    expect(p.start).toEqual(['AMBER_DOCTOR_REVIEW', 'PAIN_NURSE_CHECK']);
  });
});
