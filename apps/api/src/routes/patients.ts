import { kolkataDate } from '@hosp/rules';
import {
  patientSearchQuery,
  registerPatientBody,
  TERMINAL_STATES,
  type RegisterPatientBody,
  type VisitState,
} from '@hosp/shared';
import { errors } from '../http/errors.ts';
import { defineRoute } from '../http/route.ts';

const COUNTER_ROLES = ['CLERK', 'TRIAGE_NURSE', 'NURSE', 'DOCTOR'] as const;

/**
 * Find a patient by UHID (exact), 10-digit phone (exact) or name (contains, case-insensitive).
 * Staff only. Results show the last 4 phone digits, never the full number.
 */
export const searchPatients = defineRoute({
  method: 'get',
  path: '/patients/search',
  access: { kind: 'staff', roles: COUNTER_ROLES },
  handler: async (ctx) => {
    const parsed = patientSearchQuery.safeParse(ctx.query);
    if (!parsed.success) throw errors.validation(parsed.error.issues);
    const q = parsed.data.q;
    const where = /^\d{10}$/.test(q)
      ? { phone: q }
      : /^[A-Za-z]{2,5}-?\d{4,}$/.test(q)
        ? { uhid: { equals: q, mode: 'insensitive' as const } }
        : { name: { contains: q, mode: 'insensitive' as const } };
    const today = kolkataDate(ctx.now);
    const patients = await ctx.db.patient.findMany({
      where: { ...where, mergedIntoId: null },
      orderBy: { name: 'asc' },
      take: 20,
      include: {
        visits: {
          where: { tokenDate: today, state: { notIn: TERMINAL_STATES as VisitState[] } },
          select: { tokenNumber: true },
        },
      },
    });
    return {
      body: {
        patients: patients.map((p) => ({
          id: p.id,
          uhid: p.uhid,
          name: p.name,
          yearOfBirth: p.yearOfBirth,
          sex: p.sex,
          phoneLast4: p.phone ? p.phone.slice(-4) : null,
          preferredLanguage: p.preferredLanguage,
          openTokenToday: p.visits[0]?.tokenNumber ?? null,
        })),
      },
    };
  },
});

/** Register a new patient at the counter. The HIS assigns the UHID later (no integration yet). */
export const registerPatient = defineRoute<RegisterPatientBody>({
  method: 'post',
  path: '/patients',
  access: { kind: 'staff', roles: ['CLERK'], device: true },
  body: registerPatientBody,
  handler: async (ctx) => {
    const b = ctx.body;
    if (b.phone) {
      const same = await ctx.db.patient.findFirst({
        where: { phone: b.phone, mergedIntoId: null },
      });
      if (same) {
        throw errors.conflict(
          'PHONE_ALREADY_REGISTERED',
          'A patient with this phone number is already registered. Search by phone and check before adding a new one.',
        );
      }
    }
    const p = await ctx.db.patient.create({
      data: {
        name: b.name,
        yearOfBirth: b.yearOfBirth,
        sex: b.sex,
        phone: b.phone ?? null,
        preferredLanguage: b.preferredLanguage,
        createdAt: ctx.now,
      },
    });
    // Audit without the name or phone: the audit log is read more widely than the record.
    await ctx.audit({
      action: 'patient.register',
      entityType: 'Patient',
      entityId: p.id,
      after: {
        yearOfBirth: b.yearOfBirth,
        sex: b.sex,
        preferredLanguage: b.preferredLanguage,
        hasPhone: !!b.phone,
      },
    });
    return {
      status: 201,
      body: {
        patient: {
          id: p.id,
          uhid: p.uhid,
          name: p.name,
          yearOfBirth: p.yearOfBirth,
          sex: p.sex,
          phoneLast4: p.phone ? p.phone.slice(-4) : null,
          preferredLanguage: p.preferredLanguage,
          openTokenToday: null,
        },
      },
    };
  },
});

export const patientRoutes = [searchPatients, registerPatient];
