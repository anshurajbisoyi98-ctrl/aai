import type { LoginRole, VisitState } from './enums.ts';

/** States from which "someone asks for a nurse" and "left without being seen" are allowed. */
export const WAITING_STATES: readonly VisitState[] = [
  'REGISTERED',
  'AWAITING_TRIAGE',
  'TRIAGED',
  'WAITING_CONSULT',
  'DIAGNOSTICS',
];

/** Terminal states: no transition out. LWBS is an accountability metric, not a closed case. */
export const TERMINAL_STATES: readonly VisitState[] = ['CLOSED', 'LEFT_WITHOUT_BEING_SEEN'];

/**
 * Legal visit transitions for M1–M4 (MASTER_PROMPT Section 7). The server rejects all others.
 * TRANSFERRED_TO_EMERGENCY is only legal from an OPD visit; that department check is done by
 * the caller with `canTransition(..., { inOpd })`.
 */
const BASE: Record<VisitState, readonly VisitState[]> = {
  REGISTERED: ['AWAITING_TRIAGE', 'WAITING_CONSULT'],
  AWAITING_TRIAGE: ['TRIAGED'],
  TRIAGED: ['WAITING_CONSULT'],
  WAITING_CONSULT: ['IN_CONSULT'],
  IN_CONSULT: ['DIAGNOSTICS', 'CLOSED'],
  DIAGNOSTICS: ['IN_CONSULT', 'CLOSED'],
  CLOSED: [],
  TRANSFERRED_TO_EMERGENCY: ['AWAITING_TRIAGE'],
  LEFT_WITHOUT_BEING_SEEN: [],
};

export function canTransition(from: VisitState, to: VisitState, ctx: { inOpd: boolean }): boolean {
  if (from === to) return false;
  if (BASE[from].includes(to)) return true;
  if (to === 'AWAITING_TRIAGE' && WAITING_STATES.includes(from)) return true;
  if (to === 'LEFT_WITHOUT_BEING_SEEN' && WAITING_STATES.includes(from)) return true;
  if (to === 'TRANSFERRED_TO_EMERGENCY') return ctx.inOpd && !TERMINAL_STATES.includes(from);
  return false;
}

/**
 * Who may move a visit INTO each state by hand from the counter/queue screens (M1).
 * TRIAGED is set only by a nurse triage assessment, and TRANSFERRED_TO_EMERGENCY only by
 * the one-tap "Send to Emergency" action (both M2), so they are not manual transitions here.
 */
export const MANUAL_TRANSITION_ROLES: Partial<Record<VisitState, readonly LoginRole[]>> = {
  // Anyone may ask for a nurse at any time (Section 8.4).
  AWAITING_TRIAGE: ['CLERK', 'TRIAGE_NURSE', 'NURSE', 'DOCTOR', 'WARD_INCHARGE'],
  WAITING_CONSULT: ['TRIAGE_NURSE', 'NURSE', 'DOCTOR'],
  IN_CONSULT: ['DOCTOR'],
  DIAGNOSTICS: ['DOCTOR', 'NURSE'],
  CLOSED: ['DOCTOR', 'NURSE'],
  LEFT_WITHOUT_BEING_SEEN: ['CLERK', 'TRIAGE_NURSE', 'NURSE', 'DOCTOR'],
};

/** Transitions that must carry a reason (they are accountability events). */
export const REASON_REQUIRED_STATES: readonly VisitState[] = [
  'AWAITING_TRIAGE',
  'LEFT_WITHOUT_BEING_SEEN',
];
