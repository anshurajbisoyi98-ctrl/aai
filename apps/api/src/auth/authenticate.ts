import type { Request } from 'express';
import { STRONG_AUTH_ROLES, type LoginRole } from '@hosp/shared';
import { sha256 } from '../crypto.ts';
import type { Deps, DevicePrincipal, StaffPrincipal } from '../http/context.ts';
import { errors } from '../http/errors.ts';
import type { Access } from '../http/route.ts';

export const DEVICE_ID_HEADER = 'X-Device-Id';
export const DEVICE_SECRET_HEADER = 'X-Device-Secret';
/** Background polling (boards, queues) must not keep an idle shared device unlocked. */
export const BACKGROUND_HEADER = 'X-Background';

async function resolveDevice(deps: Deps, req: Request, now: Date): Promise<DevicePrincipal | null> {
  const id = req.header(DEVICE_ID_HEADER);
  const secret = req.header(DEVICE_SECRET_HEADER);
  if (!id || !secret) return null;
  const device = await deps.db.device.findUnique({ where: { id } }).catch(() => null); // malformed uuid -> not found
  if (!device || !device.active || device.secretHash !== sha256(secret)) {
    throw errors.deviceRequired();
  }
  await deps.db.device.update({ where: { id }, data: { lastSeenAt: now } });
  return { id: device.id, departmentId: device.departmentId };
}

async function resolveStaff(
  deps: Deps,
  req: Request,
  device: DevicePrincipal | null,
  now: Date,
): Promise<StaffPrincipal | null> {
  const header = req.header('Authorization');
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  const session = await deps.db.staffSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: { staff: true },
  });
  if (!session || session.endedAt !== null || !session.staff.active) throw errors.unauthenticated();

  // A PIN session belongs to the shared device it was opened on.
  if (session.authMethod === 'PIN' && session.deviceId !== device?.id) {
    throw errors.unauthenticated();
  }

  const idleMs =
    session.authMethod === 'PIN'
      ? deps.ruleset.session.idleLockSeconds * 1000
      : deps.config.PASSWORD_SESSION_IDLE_MINUTES * 60_000;
  if (now.getTime() - session.lastActivityAt.getTime() > idleMs) {
    await deps.db.staffSession.update({
      where: { id: session.id },
      data: { endedAt: now, endReason: 'IDLE' },
    });
    throw errors.unauthenticated();
  }
  if (req.header(BACKGROUND_HEADER) !== '1') {
    await deps.db.staffSession.update({ where: { id: session.id }, data: { lastActivityAt: now } });
  }
  return {
    id: session.staff.id,
    loginRole: session.staff.loginRole as LoginRole,
    departmentId: session.staff.departmentId,
    sessionId: session.id,
    authMethod: session.authMethod,
  };
}

/** Authenticate and authorise one request against the route's declared access. */
export async function authenticate(
  deps: Deps,
  req: Request,
  access: Access,
  now: Date,
): Promise<{ staff: StaffPrincipal | null; device: DevicePrincipal | null }> {
  if (access.kind === 'public') return { staff: null, device: null };

  const device = await resolveDevice(deps, req, now);
  if (access.kind === 'device') {
    if (!device) throw errors.deviceRequired();
    return { staff: null, device };
  }

  const staff = await resolveStaff(deps, req, device, now);
  if (!staff) throw errors.unauthenticated();
  if (access.roles !== 'ANY' && !access.roles.includes(staff.loginRole)) throw errors.forbidden();
  if (access.strong === true && staff.authMethod !== 'PASSWORD') throw errors.strongAuthRequired();
  if (access.device === true && !device) throw errors.deviceRequired();
  return { staff, device };
}

export function requiresPasswordLogin(role: LoginRole): boolean {
  return STRONG_AUTH_ROLES.includes(role);
}
