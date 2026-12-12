import { describe, expect, it } from 'vitest';
import {
  canTransition,
  LANGUAGES,
  MANUAL_TRANSITION_ROLES,
  publicQueueEntry,
  REASON_REQUIRED_STATES,
  strings,
  VISIT_STATES,
} from '../src/index.ts';

describe('visit state machine', () => {
  const opd = { inOpd: true };
  const ed = { inOpd: false };
  it.each([
    ['REGISTERED', 'AWAITING_TRIAGE'],
    ['REGISTERED', 'WAITING_CONSULT'],
    ['AWAITING_TRIAGE', 'TRIAGED'],
    ['TRIAGED', 'WAITING_CONSULT'],
    ['WAITING_CONSULT', 'IN_CONSULT'],
    ['IN_CONSULT', 'DIAGNOSTICS'],
    ['DIAGNOSTICS', 'CLOSED'],
    ['WAITING_CONSULT', 'AWAITING_TRIAGE'],
    ['WAITING_CONSULT', 'LEFT_WITHOUT_BEING_SEEN'],
    ['TRANSFERRED_TO_EMERGENCY', 'AWAITING_TRIAGE'],
  ] as const)('allows %s -> %s', (from, to) => {
    expect(canTransition(from, to, opd)).toBe(true);
  });

  it.each([
    ['REGISTERED', 'CLOSED'],
    ['CLOSED', 'AWAITING_TRIAGE'],
    ['LEFT_WITHOUT_BEING_SEEN', 'WAITING_CONSULT'],
    ['IN_CONSULT', 'LEFT_WITHOUT_BEING_SEEN'],
    ['AWAITING_TRIAGE', 'IN_CONSULT'],
  ] as const)('rejects %s -> %s', (from, to) => {
    expect(canTransition(from, to, opd)).toBe(false);
  });

  it('allows transfer to Emergency only from a non-terminal OPD visit', () => {
    expect(canTransition('WAITING_CONSULT', 'TRANSFERRED_TO_EMERGENCY', opd)).toBe(true);
    expect(canTransition('IN_CONSULT', 'TRANSFERRED_TO_EMERGENCY', opd)).toBe(true);
    expect(canTransition('WAITING_CONSULT', 'TRANSFERRED_TO_EMERGENCY', ed)).toBe(false);
    expect(canTransition('CLOSED', 'TRANSFERRED_TO_EMERGENCY', opd)).toBe(false);
  });

  it('never allows a move to the same state', () => {
    for (const s of VISIT_STATES) expect(canTransition(s, s, opd)).toBe(false);
  });

  it('manual transition roles: TRIAGED and transfer are not manual; consult is doctors only', () => {
    expect(MANUAL_TRANSITION_ROLES.TRIAGED).toBeUndefined();
    expect(MANUAL_TRANSITION_ROLES.TRANSFERRED_TO_EMERGENCY).toBeUndefined();
    expect(MANUAL_TRANSITION_ROLES.IN_CONSULT).toEqual(['DOCTOR']);
    expect(REASON_REQUIRED_STATES).toEqual(['AWAITING_TRIAGE', 'LEFT_WITHOUT_BEING_SEEN']);
  });

  it('has no transitions out of terminal states', () => {
    for (const to of VISIT_STATES) {
      expect(canTransition('CLOSED', to, opd)).toBe(false);
      expect(canTransition('LEFT_WITHOUT_BEING_SEEN', to, opd)).toBe(false);
    }
  });
});

describe('i18n', () => {
  it('every language has every key', () => {
    const keys = Object.keys(strings.en).sort();
    for (const lang of LANGUAGES) expect(Object.keys(strings[lang]).sort()).toEqual(keys);
  });
});

describe('public queue entry', () => {
  it('rejects any extra field such as a patient name', () => {
    const ok = { tokenNumber: 104, tier: 'RED', room: '12', statusKey: 'waiting' };
    expect(publicQueueEntry.safeParse(ok).success).toBe(true);
    expect(publicQueueEntry.safeParse({ ...ok, name: 'x' }).success).toBe(false);
  });
});
