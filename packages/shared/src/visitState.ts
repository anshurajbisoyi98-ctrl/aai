import type { VisitState } from './enums.ts';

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
  if (BASE[from].includes(to)) return true;
  if (to === 'AWAITING_TRIAGE' && WAITING_STATES.includes(from)) return true;
  if (to === 'LEFT_WITHOUT_BEING_SEEN' && WAITING_STATES.includes(from)) return true;
  if (to === 'TRANSFERRED_TO_EMERGENCY') return ctx.inOpd && !TERMINAL_STATES.includes(from);
  return false;
}
