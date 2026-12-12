import { describe, expect, it } from 'vitest';
import {
  recordPreTier,
  tierActions,
  tierSourceForRole,
  validateTierLowering,
} from '../src/index.ts';
import { hoursAgo, lab, NOW, originLabs, originRecord, record } from './fixtures.ts';

describe('tier lowering (Principle 6, B4)', () => {
  it('rejects lowering without a reason', () => {
    expect(
      validateTierLowering({ from: 'RED', to: 'GREEN', actorRole: 'TRIAGE_NURSE', reason: '' }),
    ).toBe('REASON_REQUIRED');
    expect(
      validateTierLowering({ from: 'RED', to: 'GREEN', actorRole: 'DOCTOR', reason: '   ' }),
    ).toBe('REASON_REQUIRED');
    expect(
      validateTierLowering({ from: 'RED', to: 'GREEN', actorRole: 'DOCTOR', reason: null }),
    ).toBe('REASON_REQUIRED');
    expect(
      validateTierLowering({ from: 'RED', to: 'GREEN', actorRole: 'DOCTOR', reason: undefined }),
    ).toBe('REASON_REQUIRED');
  });

  it('rejects anyone other than a nurse or doctor', () => {
    expect(
      validateTierLowering({ from: 'AMBER', to: 'GREEN', actorRole: 'CLERK', reason: 'x' }),
    ).toBe('ROLE_NOT_ALLOWED');
    expect(
      validateTierLowering({ from: 'AMBER', to: 'GREEN', actorRole: 'ADMINISTRATOR', reason: 'x' }),
    ).toBe('ROLE_NOT_ALLOWED');
  });

  it('is not a lowering when the tier stays or rises', () => {
    expect(
      validateTierLowering({ from: 'GREEN', to: 'RED', actorRole: 'NURSE', reason: 'x' }),
    ).toBe('NOT_A_LOWERING');
    expect(
      validateTierLowering({ from: 'AMBER', to: 'AMBER', actorRole: 'NURSE', reason: 'x' }),
    ).toBe('NOT_A_LOWERING');
  });

  it('allows a nurse or doctor with a reason', () => {
    expect(
      validateTierLowering({ from: 'RED', to: 'AMBER', actorRole: 'NURSE', reason: 'Re-examined' }),
    ).toBeNull();
  });

  it('tier source follows the role', () => {
    expect(tierSourceForRole('DOCTOR')).toBe('DOCTOR');
    expect(tierSourceForRole('TRIAGE_NURSE')).toBe('NURSE');
  });
});

describe('record pre-tier at registration (Section 8.4)', () => {
  it('A1: origin case is RED from the SOS referral before any nurse', () => {
    const r = recordPreTier({
      departmentKind: 'OPD',
      record: originRecord,
      labs: originLabs,
      now: NOW,
    });
    expect(r.tier).toBe('RED');
    expect(r.tierSource).toBe('RECORD');
    expect(r.assessment.overrides).toEqual(['ACTIVE_SOS_REFERRAL']);
    expect(r.nextState).toBe('AWAITING_TRIAGE');
    expect(r.sendToNurseReasons).toEqual(['RECORD_RED', 'RECORD_SCORE']);
  });

  it('A4: routine chemotherapy, no referral, goes straight to the consult queue as GREEN', () => {
    const r = recordPreTier({
      departmentKind: 'OPD',
      record: record({ yearOfBirth: 1970, activeCancerTreatment: true }),
      labs: [],
      now: NOW,
    });
    expect(r).toMatchObject({
      tier: 'GREEN',
      nextState: 'WAITING_CONSULT',
      sendToNurseReasons: [],
    });
  });

  it('record-proven lab overrides make the patient RED', () => {
    const r = recordPreTier({
      departmentKind: 'OPD',
      record: record(),
      labs: [lab({ code: 'LACTATE', value: 4.5 })],
      now: NOW,
    });
    expect(r.tier).toBe('RED');
  });

  it('record score >= 40 sends to the nurse', () => {
    const r = recordPreTier({
      departmentKind: 'OPD',
      record: record({ yearOfBirth: 1946, organFailure: true }),
      labs: [lab({ code: 'NA', value: 128, at: hoursAgo(3) }), lab({ code: 'LACTATE', value: 3 })],
      now: NOW,
    });
    expect(r.assessment.score).toBe(40);
    expect(r.sendToNurseReasons).toEqual(['RECORD_SCORE']);
    expect(r.nextState).toBe('AWAITING_TRIAGE');
  });

  it('clerk and caregiver observations send to the nurse but set no tier', () => {
    const r = recordPreTier({
      departmentKind: 'OPD',
      record: record(),
      labs: [],
      now: NOW,
      clerkLooksUnwell: true,
      caregiverVeryUnwell: true,
    });
    expect(r.tier).toBe('GREEN');
    expect(r.sendToNurseReasons).toEqual(['CLERK_LOOKS_UNWELL', 'CAREGIVER_VERY_UNWELL']);
  });

  it('Emergency triages everyone', () => {
    const r = recordPreTier({ departmentKind: 'EMERGENCY', record: record(), labs: [], now: NOW });
    expect(r.nextState).toBe('AWAITING_TRIAGE');
    expect(r.sendToNurseReasons).toEqual(['EMERGENCY_UNIVERSAL_TRIAGE']);
  });
});

describe('tier actions (Section 8.5)', () => {
  it('RED in OPD, not yet assessed: alert, nurse and doctor clocks, send-to-Emergency prompt', () => {
    expect(
      tierActions({
        tier: 'RED',
        departmentKind: 'OPD',
        nurseAssessed: false,
        painCheckRequired: false,
      }),
    ).toEqual({
      startTimers: ['RED_ARRIVAL_ALERT', 'RED_NURSE_ASSESSMENT', 'RED_DOCTOR_REVIEW_OPD'],
      prompts: ['MOVE_TO_FRONT', 'SEND_TO_EMERGENCY'],
    });
  });

  it('RED in Emergency after nurse assessment: doctor clock to the casualty MO', () => {
    expect(
      tierActions({
        tier: 'RED',
        departmentKind: 'EMERGENCY',
        nurseAssessed: true,
        painCheckRequired: false,
      }),
    ).toEqual({
      startTimers: ['RED_DOCTOR_REVIEW_EMERGENCY'],
      prompts: ['MOVE_TO_FRONT'],
    });
  });

  it('AMBER with unverified pain: doctor clock and pain nurse check', () => {
    expect(
      tierActions({
        tier: 'AMBER',
        departmentKind: 'OPD',
        nurseAssessed: true,
        painCheckRequired: true,
      }),
    ).toEqual({
      startTimers: ['AMBER_DOCTOR_REVIEW', 'PAIN_NURSE_CHECK'],
      prompts: [],
    });
  });

  it('GREEN starts nothing', () => {
    expect(
      tierActions({
        tier: 'GREEN',
        departmentKind: 'OPD',
        nurseAssessed: false,
        painCheckRequired: false,
      }),
    ).toEqual({
      startTimers: [],
      prompts: [],
    });
  });
});
