import { onUnfilled, planTimer, type Ruleset } from '@hosp/rules';
import { DUTY_ROLES, type DutyRole, type TimerKind } from '@hosp/shared';
import { writeAudit } from '../audit.ts';
import type { Clock } from '../clock.ts';
import type { Db } from '../db.ts';
import type { DbLike } from '../http/context.ts';
import type { EscalationNotice, Notifier } from '../notifier.ts';

/**
 * Duty roles that cover the whole hospital: an active duty session in any department
 * satisfies them. All other duty roles are resolved within the subject's department.
 */
export const HOSPITAL_WIDE_DUTY_ROLES: readonly DutyRole[] = [
  'DUTY_MS',
  'DUTY_ADMIN',
  'IT_ON_CALL',
];

export interface TimerSubject {
  subjectType: string;
  subjectId: string;
  departmentId: string;
}

/**
 * Resolves a non-duty-role target (e.g. SCHEDULED_DOCTOR) to a staff id from the subject.
 * Registered by the module that owns the subject (M6 rooms). Unregistered -> unfilled.
 */
export type SubjectTargetResolver = (
  db: DbLike,
  subject: TimerSubject,
  now: Date,
) => Promise<string | null>;

const SYSTEM = { actorStaffId: null, actorRole: 'SYSTEM', deviceId: null } as const;

/**
 * The one generic escalation engine (MASTER_PROMPT 6.2). Every timer in the system is a set
 * of Escalation rows planned from the ruleset; one worker fires whatever is due. New timers
 * are configuration, not code.
 */
export class EscalationEngine {
  readonly #db: Db;
  readonly #clock: Clock;
  readonly #notifier: Notifier;
  readonly #ruleset: Ruleset;
  readonly #resolvers = new Map<string, SubjectTargetResolver>();

  constructor(deps: { db: Db; clock: Clock; notifier: Notifier; ruleset: Ruleset }) {
    this.#db = deps.db;
    this.#clock = deps.clock;
    this.#notifier = deps.notifier;
    this.#ruleset = deps.ruleset;
  }

  registerSubjectTarget(target: string, resolver: SubjectTargetResolver): void {
    this.#resolvers.set(target, resolver);
  }

  /**
   * Start a timer for a subject. Idempotent: if the same timer is already running for the
   * subject, nothing is added. Call inside the transaction of the change that starts it.
   */
  async start(db: DbLike, kind: TimerKind, subject: TimerSubject, startAt: Date): Promise<number> {
    const running = await db.escalation.count({
      where: {
        kind,
        subjectType: subject.subjectType,
        subjectId: subject.subjectId,
        firedAt: null,
        cancelledAt: null,
      },
    });
    if (running > 0) return 0;
    const rows = planTimer(kind, startAt, this.#ruleset).flatMap((lvl) =>
      lvl.targets.map((target) => ({
        kind,
        ...subject,
        level: lvl.level,
        targetDutyRole: target,
        dueAt: lvl.dueAt,
      })),
    );
    await db.escalation.createMany({ data: rows });
    await writeAudit(db, {
      ...SYSTEM,
      action: 'escalation.timer_started',
      entityType: subject.subjectType,
      entityId: subject.subjectId,
      after: { kind, levels: rows.length, startAt },
      at: startAt,
    });
    return rows.length;
  }

  /** The subject was dealt with: cancel the levels that have not fired yet. */
  async cancel(
    db: DbLike,
    kind: TimerKind,
    subject: Pick<TimerSubject, 'subjectType' | 'subjectId'>,
    at: Date,
    actor: { staffId: string | null; role: string; deviceId: string | null },
  ): Promise<number> {
    const { count } = await db.escalation.updateMany({
      where: { kind, ...subject, firedAt: null, cancelledAt: null },
      data: { cancelledAt: at },
    });
    if (count > 0) {
      await writeAudit(db, {
        actorStaffId: actor.staffId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        action: 'escalation.timer_cancelled',
        entityType: subject.subjectType,
        entityId: subject.subjectId,
        after: { kind, cancelledLevels: count },
        at,
      });
    }
    return count;
  }

  /** Who holds a duty role for a department right now, or null (unfilled). */
  async resolveDutyHolder(
    db: DbLike,
    target: string,
    subject: TimerSubject,
    now: Date,
  ): Promise<string | null> {
    const resolver = this.#resolvers.get(target);
    if (resolver) return resolver(db, subject, now);
    if (!(DUTY_ROLES as readonly string[]).includes(target)) return null;
    const role = target as DutyRole;
    const session = await db.dutySession.findFirst({
      where: {
        dutyRole: role,
        ...(HOSPITAL_WIDE_DUTY_ROLES.includes(role) ? {} : { departmentId: subject.departmentId }),
        startedAt: { lte: now },
        endedAt: null,
        staff: { active: true },
      },
      orderBy: { startedAt: 'desc' },
    });
    return session?.staffId ?? null;
  }

  /**
   * Fire every escalation that is due at `now`. Safe to run from several processes: each
   * row is claimed with a conditional update, so it fires exactly once. Returns how many fired.
   */
  async processDue(now: Date = this.#clock.now()): Promise<number> {
    let fired = 0;
    // Unfilled roles pull the next level forward to `now`, so loop until nothing is due.
    for (let pass = 0; pass < 100; pass++) {
      const due = await this.#db.escalation.findMany({
        where: { firedAt: null, cancelledAt: null, dueAt: { lte: now } },
        orderBy: [{ dueAt: 'asc' }, { level: 'asc' }],
        take: 100,
      });
      if (due.length === 0) break;
      for (const row of due) {
        const notice = await this.#db.$transaction((tx) => this.#fireOne(tx, row.id, now));
        if (notice) {
          fired++;
          await this.#notifier.escalation(notice);
        }
      }
    }
    return fired;
  }

  async #fireOne(tx: DbLike, id: string, now: Date): Promise<EscalationNotice | null> {
    const claimed = await tx.escalation.updateMany({
      where: { id, firedAt: null, cancelledAt: null },
      data: { firedAt: now },
    });
    if (claimed.count === 0) return null;
    const row = await tx.escalation.findUniqueOrThrow({ where: { id } });
    const subject: TimerSubject = {
      subjectType: row.subjectType,
      subjectId: row.subjectId,
      departmentId: row.departmentId,
    };
    const staffId = await this.resolveDutyHolder(tx, row.targetDutyRole, subject, now);

    if (staffId !== null) {
      await tx.escalation.update({ where: { id }, data: { resolvedStaffId: staffId } });
    } else {
      await tx.escalation.update({ where: { id }, data: { roleUnfilled: true } });
      const next = onUnfilled(
        row.kind as TimerKind,
        row.level,
        row.targetDutyRole as DutyRole,
        this.#ruleset,
      );
      if (next.kind === 'NEXT_LEVEL') {
        await tx.escalation.updateMany({
          where: {
            kind: row.kind,
            subjectType: row.subjectType,
            subjectId: row.subjectId,
            level: next.level,
            firedAt: null,
            cancelledAt: null,
            dueAt: { gt: now },
          },
          data: { dueAt: now, causedById: id },
        });
      } else if (next.kind === 'FALLBACK') {
        await tx.escalation.create({
          data: {
            kind: row.kind,
            ...subject,
            level: row.level + 1,
            targetDutyRole: next.target,
            dueAt: now,
            causedById: id,
          },
        });
      }
    }

    await writeAudit(tx, {
      ...SYSTEM,
      action: staffId !== null ? 'escalation.fired' : 'escalation.fired_unfilled',
      entityType: 'Escalation',
      entityId: id,
      after: {
        kind: row.kind,
        level: row.level,
        targetDutyRole: row.targetDutyRole,
        resolvedStaffId: staffId,
        subjectType: row.subjectType,
        subjectId: row.subjectId,
      },
      at: now,
    });

    return {
      escalationId: id,
      kind: row.kind,
      level: row.level,
      targetDutyRole: row.targetDutyRole,
      departmentId: row.departmentId,
      subjectType: row.subjectType,
      subjectId: row.subjectId,
      staffId,
      roleUnfilled: staffId === null,
    };
  }
}
