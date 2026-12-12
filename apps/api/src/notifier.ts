/**
 * Notifications go through this adapter (MASTER_PROMPT 6.2). Real SMS/WhatsApp adapters come
 * only after approval. Messages carry ids and codes, never patient data.
 */
export interface EscalationNotice {
  escalationId: string;
  kind: string;
  level: number;
  targetDutyRole: string;
  departmentId: string;
  subjectType: string;
  subjectId: string;
  /** The staff member who holds the duty role now, or null if the role is unfilled. */
  staffId: string | null;
  roleUnfilled: boolean;
}

export interface Notifier {
  escalation(notice: EscalationNotice): Promise<void>;
}

export class ConsoleNotifier implements Notifier {
  async escalation(n: EscalationNotice): Promise<void> {
    console.info(
      `[notify] escalation ${n.kind} L${n.level} -> ${n.targetDutyRole}` +
        (n.roleUnfilled ? ' (UNFILLED)' : ` staff=${n.staffId}`),
    );
  }
}

/** Records notices in memory; for tests and the simulated demo. */
export class FakeNotifier implements Notifier {
  readonly sent: EscalationNotice[] = [];
  async escalation(n: EscalationNotice): Promise<void> {
    this.sent.push(n);
  }
}

/** Sends every notice to several notifiers (e.g. console + live socket). */
export class FanoutNotifier implements Notifier {
  /** Kept by reference so sinks created later (e.g. the socket server) can be added. */
  readonly #targets: Notifier[];
  constructor(targets: Notifier[]) {
    this.#targets = targets;
  }
  async escalation(n: EscalationNotice): Promise<void> {
    await Promise.all(this.#targets.map((t) => t.escalation(n)));
  }
}
