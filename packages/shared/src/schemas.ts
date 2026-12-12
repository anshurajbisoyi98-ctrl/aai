import { z } from 'zod';
import {
  CONSCIOUSNESS,
  DEPARTMENT_KINDS,
  DUTY_ROLES,
  LOGIN_ROLES,
  TIERS,
  VISIT_STATES,
} from './enums.ts';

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

// ───────────── M1: patients and visit tokens ─────────────

export const LANGUAGE_CODES = ['or', 'hi', 'en'] as const;

/** Search by UHID, phone or name (min 3 characters). Staff only. */
export const patientSearchQuery = z.object({ q: z.string().trim().min(3).max(60) });

export const registerPatientBody = z.object({
  name: z.string().trim().min(1).max(120),
  yearOfBirth: z.int().min(1900).max(2100),
  sex: z.enum(['F', 'M', 'O']),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9]{10}$/, 'Phone must be 10 digits')
    .optional(),
  preferredLanguage: z.enum(LANGUAGE_CODES),
});
export type RegisterPatientBody = z.infer<typeof registerPatientBody>;

/**
 * Issue a visit token. The clerk records observations, never a tier: "looks unwell" and the
 * caregiver's "very unwell" only send the patient to the nurse (Section 8.4).
 * Consent never delays care: PENDING is always accepted (Section 12).
 */
export const issueVisitBody = z.object({
  patientId: uuidSchema,
  clerkLooksUnwell: z.boolean().default(false),
  caregiverVeryUnwell: z.boolean().default(false),
  consent: z.enum(['GIVEN', 'PENDING']).default('PENDING'),
});
export type IssueVisitBody = z.infer<typeof issueVisitBody>;

export const transitionVisitBody = z.object({
  toState: z.enum(VISIT_STATES),
  reason: z.string().trim().max(300).optional(),
});
export type TransitionVisitBody = z.infer<typeof transitionVisitBody>;

/** Opaque token code printed in the QR. Never PII. */
export const tokenCodeSchema = z.string().regex(/^[A-Z2-9]{10}$/);
export const QR_PREFIX = 'HTA1:';

// ───────────── M2: triage card, tier changes, Send to Emergency ─────────────

/**
 * Data-entry limits only: they catch typing mistakes (e.g. 1200 for 120). They are not
 * clinical thresholds; those live in ruleset.v1.json.
 */
export const vitalsSchema = z.object({
  rr: z.int().min(0).max(80),
  spo2: z.int().min(0).max(100),
  /** Scale 2 only when a clinician has marked the patient hypercapnic. */
  spo2Scale: z.union([z.literal(1), z.literal(2)]).default(1),
  onOxygen: z.boolean().default(false),
  sbp: z.int().min(30).max(300),
  hr: z.int().min(20).max(250),
  consciousness: z.enum(CONSCIOUSNESS).default('A'),
  tempC: z.number().min(25).max(45),
});

export const signsSchema = z.object({
  rigidityOrDistension: z.boolean().default(false),
  persistentVomiting: z.boolean().default(false),
  alteredMental: z.boolean().default(false),
  activeBleeding: z.boolean().default(false),
});

export const triageBody = z.object({
  vitals: vitalsSchema,
  signs: signsSchema.default({
    rigidityOrDistension: false,
    persistentVomiting: false,
    alteredMental: false,
    activeBleeding: false,
  }),
  /** Self-reported pain 0–10. Can raise priority, never lowers it. */
  selfReportedPain: z.int().min(0).max(10).optional(),
  painVerifiedByNurse: z.boolean().default(false),
});
export type TriageBody = z.infer<typeof triageBody>;

/** A nurse or doctor sets the tier by hand. Lowering needs a reason (checked by the rules). */
export const changeTierBody = z.object({
  tier: tierSchema,
  reason: z.string().trim().max(300).optional(),
});
export type ChangeTierBody = z.infer<typeof changeTierBody>;

export const sendToEmergencyBody = z.object({
  reason: z.string().trim().max(300).optional(),
});
export type SendToEmergencyBody = z.infer<typeof sendToEmergencyBody>;

/** Neutral public status words for the queue board (Principle 7). */
export const BOARD_STATUS_KEYS = ['NURSE', 'DOCTOR', 'WITH_DOCTOR', 'TESTS'] as const;
export type BoardStatusKey = (typeof BOARD_STATUS_KEYS)[number];
