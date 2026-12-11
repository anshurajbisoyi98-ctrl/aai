import { describe, expect, it } from 'vitest';
import { TIMER_KINDS } from '@hosp/shared/enums';
import { onUnfilled, planTimer, rulesetV1 } from '../src/index.ts';
import { NOW } from './fixtures.ts';

describe('timers (Section 8.7)', () => {
  it('every timer kind is configured with at least one step', () => {
    for (const kind of TIMER_KINDS) expect(rulesetV1.timers[kind].steps.length).toBeGreaterThan(0);
  });

  it('RED doctor review in Emergency: casualty MO at 30, duty MS at 60 (B5)', () => {
    const plan = planTimer('RED_DOCTOR_REVIEW_EMERGENCY', NOW);
    expect(plan).toEqual([
      { level: 1, targets: ['CASUALTY_MO'], dueAt: new Date('2026-12-03T05:30:00.000Z') },
      { level: 2, targets: ['DUTY_MS'], dueAt: new Date('2026-12-03T06:00:00.000Z') },
    ]);
  });

  it('room not opened: T+5, T+15, T+30', () => {
    expect(planTimer('ROOM_NOT_OPENED', NOW).map((l) => l.targets[0])).toEqual([
      'SCHEDULED_DOCTOR',
      'DEPT_DUTY_INCHARGE',
      'DUTY_MS',
    ]);
  });

  it('immediate timers are due at start', () => {
    expect(planTimer('TICKET_OVER_CAP', NOW)[0]?.dueAt).toEqual(NOW);
  });

  it('plan targets are copies (mutating a plan does not change the ruleset)', () => {
    planTimer('PAIN_NURSE_CHECK', NOW)[0]?.targets.push('DUTY_MS');
    expect(rulesetV1.timers.PAIN_NURSE_CHECK.steps[0]?.targets).toEqual(['TRIAGE_LEAD']);
  });
});

describe('unfilled duty role', () => {
  it('escalates to the next level immediately', () => {
    expect(onUnfilled('RED_DOCTOR_REVIEW_OPD', 1, 'DEPT_DUTY_INCHARGE')).toEqual({
      kind: 'NEXT_LEVEL',
      level: 2,
    });
  });

  it('after the last level, falls back to the duty MS', () => {
    expect(onUnfilled('PAIN_NURSE_CHECK', 1, 'TRIAGE_LEAD')).toEqual({
      kind: 'FALLBACK',
      target: 'DUTY_MS',
    });
  });

  it('stops when the duty MS itself is unfilled (recorded as a finding)', () => {
    expect(onUnfilled('RED_DOCTOR_REVIEW_OPD', 2, 'DUTY_MS')).toEqual({ kind: 'NONE' });
  });
});
