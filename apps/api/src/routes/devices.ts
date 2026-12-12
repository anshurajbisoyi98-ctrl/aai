import { registerDeviceBody, type RegisterDeviceBody } from '@hosp/shared';
import { randomToken, sha256 } from '../crypto.ts';
import { errors } from '../http/errors.ts';
import { defineRoute } from '../http/route.ts';

const IT_ROLES = ['IT', 'SYSADMIN'] as const;

/**
 * Register a shared device to a location and give it a token-number block (Section 6.2).
 * The device secret is returned once and stored only as a hash.
 */
export const registerDevice = defineRoute<RegisterDeviceBody>({
  method: 'post',
  path: '/admin/devices',
  access: { kind: 'staff', roles: IT_ROLES, strong: true },
  body: registerDeviceBody,
  handler: async (ctx) => {
    const b = ctx.body;
    const dept = await ctx.db.department.findUnique({ where: { id: b.departmentId } });
    if (!dept) throw errors.notFound('Department');
    const overlapping = await ctx.db.device.findFirst({
      where: {
        active: true,
        tokenBlockStart: { lte: b.tokenBlockEnd },
        tokenBlockEnd: { gte: b.tokenBlockStart },
      },
      select: { id: true, label: true },
    });
    if (overlapping) {
      throw errors.conflict(
        'TOKEN_BLOCK_OVERLAP',
        `Token numbers overlap with device "${overlapping.label}". Choose a different range.`,
      );
    }
    const secret = randomToken();
    const device = await ctx.db.device.create({
      data: {
        label: b.label,
        location: b.location,
        departmentId: b.departmentId,
        tokenBlockStart: b.tokenBlockStart,
        tokenBlockEnd: b.tokenBlockEnd,
        secretHash: sha256(secret),
        createdAt: ctx.now,
      },
    });
    await ctx.audit({
      action: 'device.register',
      entityType: 'Device',
      entityId: device.id,
      after: {
        label: b.label,
        location: b.location,
        departmentId: b.departmentId,
        tokenBlockStart: b.tokenBlockStart,
        tokenBlockEnd: b.tokenBlockEnd,
      },
    });
    return { status: 201, body: { deviceId: device.id, deviceSecret: secret } };
  },
});

export const listDevices = defineRoute({
  method: 'get',
  path: '/admin/devices',
  access: { kind: 'staff', roles: [...IT_ROLES, 'ADMINISTRATOR'], strong: true },
  handler: async (ctx) => {
    const devices = await ctx.db.device.findMany({
      orderBy: { label: 'asc' },
      select: {
        id: true,
        label: true,
        location: true,
        departmentId: true,
        tokenBlockStart: true,
        tokenBlockEnd: true,
        active: true,
        lastSeenAt: true,
      },
    });
    return { body: { devices } };
  },
});

export const deactivateDevice = defineRoute({
  method: 'post',
  path: '/admin/devices/:id/deactivate',
  access: { kind: 'staff', roles: IT_ROLES, strong: true },
  handler: async (ctx) => {
    const id = ctx.params.id!;
    const before = await ctx.db.device.findUnique({ where: { id } }).catch(() => null);
    if (!before) throw errors.notFound('Device');
    await ctx.db.device.update({ where: { id }, data: { active: false } });
    await ctx.db.staffSession.updateMany({
      where: { deviceId: id, endedAt: null },
      data: { endedAt: ctx.now, endReason: 'DEVICE_DEACTIVATED' },
    });
    await ctx.audit({
      action: 'device.deactivate',
      entityType: 'Device',
      entityId: id,
      before: { active: before.active },
      after: { active: false },
    });
    return { body: { ok: true } };
  },
});

/** A device checks its own registration (used by the web shell at start-up). */
export const deviceSelf = defineRoute({
  method: 'get',
  path: '/device',
  access: { kind: 'device' },
  handler: async (ctx) => {
    const d = await ctx.db.device.findUniqueOrThrow({
      where: { id: ctx.device!.id },
      include: { department: { select: { id: true, name: true, kind: true } } },
    });
    return {
      body: {
        id: d.id,
        label: d.label,
        location: d.location,
        department: d.department,
        tokenBlockStart: d.tokenBlockStart,
        tokenBlockEnd: d.tokenBlockEnd,
        idleLockSeconds: ctx.deps.ruleset.session.idleLockSeconds,
      },
    };
  },
});

export const deviceRoutes = [registerDevice, listDevices, deactivateDevice, deviceSelf];
