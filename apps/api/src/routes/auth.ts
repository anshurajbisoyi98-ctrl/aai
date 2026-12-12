import {
  passwordLoginBody,
  pinLoginBody,
  type PinLoginBody,
  type PasswordLoginBody,
} from '@hosp/shared';
import { requiresPasswordLogin } from '../auth/authenticate.ts';
import { randomToken, sha256, verifySecret } from '../crypto.ts';
import type { Ctx } from '../http/context.ts';
import { AppError } from '../http/errors.ts';
import { defineRoute } from '../http/route.ts';
import type { LoginRole } from '@hosp/shared';

const wrongCredentials = () =>
  new AppError(401, 'WRONG_CREDENTIALS', 'Staff code or PIN not recognised. Check and try again.');
const staffLocked = () =>
  new AppError(
    423,
    'STAFF_LOCKED',
    'Too many wrong attempts. Ask your supervisor or try again in 15 minutes.',
  );
const deviceThrottled = () =>
  new AppError(
    429,
    'DEVICE_THROTTLED',
    'Too many wrong PINs on this device. Wait 10 minutes or use another device.',
  );

/**
 * Failures are committed even though the request fails, so they are recorded outside the
 * request transaction. Returns the error to throw.
 */
async function recordFailure(
  ctx: Ctx<unknown>,
  staff: { id: string } | null,
  method: 'PIN' | 'PASSWORD',
): Promise<AppError> {
  const rs = ctx.deps.ruleset.session;
  const db = ctx.deps.db;
  let locked = false;
  await db.$transaction(async (tx) => {
    if (ctx.device) await tx.pinAttempt.create({ data: { deviceId: ctx.device.id, at: ctx.now } });
    if (staff) {
      // Atomic increment so parallel guesses cannot slip past the limit.
      const updated = await tx.staff.update({
        where: { id: staff.id },
        data: { failedPinAttempts: { increment: 1 } },
      });
      locked = updated.failedPinAttempts >= rs.pinMaxFailuresPerStaff;
      if (locked) {
        await tx.staff.update({
          where: { id: staff.id },
          data: {
            failedPinAttempts: 0,
            lockedUntil: new Date(ctx.now.getTime() + rs.pinStaffLockMinutes * 60_000),
          },
        });
      }
    }
    await tx.auditLog.create({
      data: {
        actorStaffId: staff?.id ?? null,
        actorRole: 'ANONYMOUS',
        deviceId: ctx.device?.id ?? null,
        action: locked ? 'auth.locked' : 'auth.failed',
        entityType: 'Staff',
        entityId: staff?.id ?? 'unknown',
        after: { method },
        at: ctx.now,
      },
    });
  });
  return locked ? staffLocked() : wrongCredentials();
}

async function openSession(
  ctx: Ctx<unknown>,
  staff: { id: string; name: string; loginRole: LoginRole; departmentId: string | null },
  method: 'PIN' | 'PASSWORD',
) {
  const token = randomToken();
  if (method === 'PIN' && ctx.device) {
    // Taking over a shared device ends whoever was signed in there.
    await ctx.db.staffSession.updateMany({
      where: { deviceId: ctx.device.id, endedAt: null },
      data: { endedAt: ctx.now, endReason: 'TAKEOVER' },
    });
  }
  const session = await ctx.db.staffSession.create({
    data: {
      tokenHash: sha256(token),
      staffId: staff.id,
      deviceId: ctx.device?.id ?? null,
      authMethod: method,
      createdAt: ctx.now,
      lastActivityAt: ctx.now,
    },
  });
  await ctx.db.staff.update({
    where: { id: staff.id },
    data: { failedPinAttempts: 0, lockedUntil: null },
  });
  await ctx.db.auditLog.create({
    data: {
      actorStaffId: staff.id,
      actorRole: staff.loginRole,
      deviceId: ctx.device?.id ?? null,
      action: method === 'PIN' ? 'auth.pin_login' : 'auth.password_login',
      entityType: 'StaffSession',
      entityId: session.id,
      at: ctx.now,
    },
  });
  return {
    token,
    staff: {
      id: staff.id,
      name: staff.name,
      loginRole: staff.loginRole,
      departmentId: staff.departmentId,
    },
    authMethod: method,
    idleLockSeconds:
      method === 'PIN'
        ? ctx.deps.ruleset.session.idleLockSeconds
        : ctx.deps.config.PASSWORD_SESSION_IDLE_MINUTES * 60,
  };
}

/** Staff take over a registered shared device with staff code + PIN (Section 12). */
export const pinLogin = defineRoute<PinLoginBody>({
  method: 'post',
  path: '/auth/pin',
  access: { kind: 'device' },
  body: pinLoginBody,
  idempotency: 'exempt',
  handler: async (ctx) => {
    const rs = ctx.deps.ruleset.session;
    const device = ctx.device!;
    const since = new Date(ctx.now.getTime() - rs.pinDeviceWindowMinutes * 60_000);
    const recent = await ctx.db.pinAttempt.count({
      where: { deviceId: device.id, at: { gte: since } },
    });
    if (recent >= rs.pinMaxFailuresPerDevicePerWindow) throw deviceThrottled();

    const staff = await ctx.db.staff.findUnique({ where: { staffCode: ctx.body.staffCode } });
    if (staff?.lockedUntil && staff.lockedUntil > ctx.now) throw staffLocked();
    if (!staff || !staff.active || !(await verifySecret(ctx.body.pin, staff.pinHash))) {
      throw await recordFailure(ctx, staff, 'PIN');
    }
    if (requiresPasswordLogin(staff.loginRole)) {
      throw new AppError(
        403,
        'PASSWORD_LOGIN_REQUIRED',
        'Your role signs in with a password on the admin screen.',
      );
    }
    return { status: 201, body: await openSession(ctx, staff, 'PIN') };
  },
});

/** Full login for administrator and IT screens. */
export const passwordLogin = defineRoute<PasswordLoginBody>({
  method: 'post',
  path: '/auth/login',
  access: { kind: 'public' },
  body: passwordLoginBody,
  idempotency: 'exempt',
  handler: async (ctx) => {
    const staff = await ctx.db.staff.findUnique({ where: { staffCode: ctx.body.staffCode } });
    if (staff?.lockedUntil && staff.lockedUntil > ctx.now) throw staffLocked();
    if (!staff || !staff.active || !(await verifySecret(ctx.body.password, staff.passwordHash))) {
      throw await recordFailure(ctx, staff, 'PASSWORD');
    }
    return { status: 201, body: await openSession(ctx, staff, 'PASSWORD') };
  },
});

export const logout = defineRoute({
  method: 'post',
  path: '/auth/logout',
  access: { kind: 'staff', roles: 'ANY' },
  idempotency: 'exempt',
  handler: async (ctx) => {
    const staff = ctx.staff!;
    await ctx.db.staffSession.update({
      where: { id: staff.sessionId },
      data: { endedAt: ctx.now, endReason: 'LOGOUT' },
    });
    await ctx.audit({
      action: 'auth.logout',
      entityType: 'StaffSession',
      entityId: staff.sessionId,
    });
    return { body: { ok: true } };
  },
});

export const me = defineRoute({
  method: 'get',
  path: '/auth/me',
  access: { kind: 'staff', roles: 'ANY' },
  handler: async (ctx) => {
    const staff = ctx.staff!;
    const record = await ctx.db.staff.findUniqueOrThrow({ where: { id: staff.id } });
    const duty = await ctx.db.dutySession.findMany({
      where: { staffId: staff.id, endedAt: null },
      select: { id: true, dutyRole: true, departmentId: true, startedAt: true },
    });
    return {
      body: {
        staff: {
          id: record.id,
          name: record.name,
          loginRole: record.loginRole,
          departmentId: record.departmentId,
        },
        authMethod: staff.authMethod,
        deviceId: ctx.device?.id ?? null,
        duty,
        clinicalSignoff: ctx.deps.config.CLINICAL_SIGNOFF,
      },
    };
  },
});

export const authRoutes = [pinLogin, passwordLogin, logout, me];
