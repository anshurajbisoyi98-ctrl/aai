import type { EscalationTarget, TimerKind } from '@hosp/shared/enums';
import { rulesetV1, type Ruleset } from './ruleset.ts';
import { addMinutes } from './time.ts';

export interface PlannedLevel {
  /** 1-based escalation level. */
  level: number;
  targets: EscalationTarget[];
  dueAt: Date;
}

/** Escalation levels of a timer started at `startAt` (Section 8.7). */
export function planTimer(kind: TimerKind, startAt: Date, rs: Ruleset = rulesetV1): PlannedLevel[] {
  const def = rs.timers[kind];
  return def.steps.map((step, i) => ({
    level: i + 1,
    targets: [...step.targets],
    dueAt: addMinutes(startAt, step.afterMinutes),
  }));
}

export type UnfilledNext =
  | { kind: 'NEXT_LEVEL'; level: number }
  | { kind: 'FALLBACK'; target: EscalationTarget }
  | { kind: 'NONE' };

/**
 * When the target of a level is unfilled at fire time, escalate one level up immediately
 * and record the unfilled role (Section 8.7). After the last level, fall back to the
 * configured duty role (DUTY_MS) unless that was the unfilled role itself.
 */
export function onUnfilled(
  kind: TimerKind,
  level: number,
  unfilledTarget: EscalationTarget,
  rs: Ruleset = rulesetV1,
): UnfilledNext {
  const steps = rs.timers[kind].steps;
  if (level < steps.length) return { kind: 'NEXT_LEVEL', level: level + 1 };
  const fallback = rs.unfilledFallbackDutyRole;
  if (unfilledTarget === fallback) return { kind: 'NONE' };
  return { kind: 'FALLBACK', target: fallback };
}
