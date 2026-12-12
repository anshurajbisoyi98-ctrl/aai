import type { LoginRole } from '@hosp/shared';
import type { Ruleset } from '@hosp/rules';
import type { Clock } from '../clock.ts';
import type { Config } from '../config.ts';
import type { Db } from '../db.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { Notifier } from '../notifier.ts';
import type { EscalationEngine } from '../escalation/engine.ts';
import type { HealthState } from '../health.ts';
import type { AuditEntry } from '../audit.ts';

/** The client, or an open transaction. Handlers never need to know which. */
export type DbLike = Db | Prisma.TransactionClient;

/** Live "something changed" pings for screens that refetch (public boards, queues). */
export interface Broadcaster {
  departmentChanged(departmentId: string): void;
}

export interface Deps {
  db: Db;
  clock: Clock;
  config: Config;
  notifier: Notifier;
  ruleset: Ruleset;
  escalations: EscalationEngine;
  health: HealthState;
  /** Replaced by the socket server at start-up; a no-op until then and in tests. */
  broadcast: Broadcaster;
}

export interface StaffPrincipal {
  id: string;
  loginRole: LoginRole;
  departmentId: string | null;
  sessionId: string;
  authMethod: 'PIN' | 'PASSWORD';
}

export interface DevicePrincipal {
  id: string;
  departmentId: string;
}

export interface Ctx<B = unknown> {
  deps: Deps;
  /** Transaction for mutating routes; the client for reads. */
  db: DbLike;
  /** Request time from the authoritative (possibly simulated) clock. */
  now: Date;
  body: B;
  params: Record<string, string>;
  query: Record<string, unknown>;
  staff: StaffPrincipal | null;
  device: DevicePrincipal | null;
  /** Run after the transaction commits (notifications, socket events). */
  afterCommit(fn: () => Promise<void> | void): void;
  /** Audit with actor, role, device and time filled in from the request. */
  audit(
    e: Pick<AuditEntry, 'action' | 'entityType' | 'entityId' | 'before' | 'after'>,
  ): Promise<void>;
}

export interface HandlerResult {
  status?: number;
  body: unknown;
}
