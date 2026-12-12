import { z } from 'zod';
import { DEPARTMENT_KINDS, DUTY_ROLES, LOGIN_ROLES, TIERS } from './enums.ts';

export const pinSchema = z.string().regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits');
export const staffCodeSchema = z.string().trim().min(1).max(32);
export const uuidSchema = z.uuid();

/** Staff takes over a shared, registered device. */
export const pinLoginBody = z.object({ staffCode: staffCodeSchema, pin: pinSchema });
export type PinLoginBody = z.infer<typeof pinLoginBody>;

/** Full login for administrator and IT screens. */
export const passwordLoginBody = z.object({
  staffCode: staffCodeSchema,
  password: z.string().min(12).max(200),
});
export type PasswordLoginBody = z.infer<typeof passwordLoginBody>;

export const registerDeviceBody = z
  .object({
    label: z.string().trim().min(1).max(80),
    location: z.string().trim().min(1).max(120),
    departmentId: uuidSchema,
    tokenBlockStart: z.int().min(1),
    tokenBlockEnd: z.int().min(1),
  })
  .refine((b) => b.tokenBlockEnd >= b.tokenBlockStart, {
    message: 'tokenBlockEnd must be >= tokenBlockStart',
    path: ['tokenBlockEnd'],
  });
export type RegisterDeviceBody = z.infer<typeof registerDeviceBody>;

export const startDutyBody = z.object({
  dutyRole: z.enum(DUTY_ROLES),
  departmentId: uuidSchema,
});
export type StartDutyBody = z.infer<typeof startDutyBody>;

export const acknowledgeEscalationBody = z.object({
  note: z.string().trim().max(500).optional(),
});

export const advanceClockBody = z.object({
  minutes: z
    .number()
    .positive()
    .max(7 * 24 * 60),
});

export const loginRoleSchema = z.enum(LOGIN_ROLES);
export const tierSchema = z.enum(TIERS);
export const departmentKindSchema = z.enum(DEPARTMENT_KINDS);

/** The only fields a public screen may ever show (Principle 8, Section 6.2). */
export const publicQueueEntry = z
  .object({
    tokenNumber: z.int(),
    tier: tierSchema,
    room: z.string(),
    statusKey: z.string(),
  })
  .strict();
export type PublicQueueEntry = z.infer<typeof publicQueueEntry>;
