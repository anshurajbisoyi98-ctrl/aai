import type { Prisma } from './generated/prisma/client.ts';
import type { DbLike } from './http/context.ts';

export interface AuditEntry {
  actorStaffId: string | null;
  /** Login role, or SYSTEM for jobs and the escalation worker. */
  actorRole: string;
  deviceId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  at: Date;
}

function json(value: unknown): Prisma.InputJsonValue | undefined {
  return value === undefined || value === null ? undefined : (value as Prisma.InputJsonValue);
}

/**
 * Write one append-only audit row. Call it with the same transaction as the change it
 * records, so a change can never exist without its audit row. Never pass PINs, passwords,
 * tokens or secrets in `before`/`after`.
 */
export async function writeAudit(db: DbLike, e: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      actorStaffId: e.actorStaffId,
      actorRole: e.actorRole,
      deviceId: e.deviceId,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      before: json(e.before),
      after: json(e.after),
      at: e.at,
    },
  });
}
