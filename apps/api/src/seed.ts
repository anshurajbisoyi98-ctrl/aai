import { kolkataDate, postOpUntilFromSurgery } from '@hosp/rules';
import * as data from '../../../seed/data.ts';
import { hashSecret, sha256 } from './crypto.ts';
import type { Db } from './db.ts';

/**
 * Load the synthetic seed into an EMPTY database (run after `prisma migrate reset`).
 * Returns ids by key so tests and demos can find seeded records.
 */
export async function seed(db: Db, now: Date = new Date()) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to load synthetic seed data in production');
  }
  const existing = await db.department.count();
  if (existing > 0) throw new Error('Database is not empty. Run `pnpm db:reset` instead.');

  const dept: Record<string, string> = {};
  for (const d of data.departments) {
    const row = await db.department.create({ data: d });
    dept[d.code] = row.id;
  }
  const deptId = (code: string): string => {
    const id = dept[code];
    if (!id) throw new Error(`Unknown department in seed: ${code}`);
    return id;
  };

  const staff: Record<string, string> = {};
  for (const s of data.staff) {
    const row = await db.staff.create({
      data: {
        staffCode: s.staffCode,
        name: s.name,
        loginRole: s.loginRole,
        departmentId: s.department ? deptId(s.department) : null,
        pinHash: s.pin ? await hashSecret(s.pin) : null,
        passwordHash: s.password ? await hashSecret(s.password) : null,
      },
    });
    staff[s.staffCode] = row.id;
    for (const d of s.duty ?? []) {
      const department = d.department ?? s.department;
      if (!department) throw new Error(`Duty role for ${s.staffCode} needs a department`);
      await db.dutySession.create({
        data: {
          staffId: row.id,
          dutyRole: d.role as never,
          departmentId: deptId(department),
          startedAt: now,
        },
      });
    }
  }

  const device: Record<string, string> = {};
  for (const d of data.devices) {
    const row = await db.device.create({
      data: {
        label: d.label,
        location: d.location,
        departmentId: deptId(d.department),
        tokenBlockStart: d.tokenBlockStart,
        tokenBlockEnd: d.tokenBlockEnd,
        secretHash: sha256(d.devSecret),
      },
    });
    device[d.label] = row.id;
  }

  for (const r of data.rooms) {
    await db.room.create({
      data: { departmentId: deptId(r.department), label: r.label, qrCode: r.qrCode },
    });
  }
  for (const b of data.beds) {
    await db.bed.create({
      data: { wardId: deptId(b.ward), label: b.label, kind: b.kind, status: b.status },
    });
  }

  const today = kolkataDate(now);
  const anyDoctor = staff['D302']!;
  const patient: Record<string, string> = {};
  for (const p of data.patients) {
    const row = await db.patient.create({
      data: {
        uhid: p.uhid,
        name: p.name,
        yearOfBirth: p.yearOfBirth,
        sex: p.sex,
        preferredLanguage: p.preferredLanguage,
        activeCancerTreatment: p.activeCancerTreatment ?? false,
        organFailure: p.organFailure ?? false,
        postOpUntil:
          p.surgeryDaysAgo === undefined
            ? null
            : postOpUntilFromSurgery(new Date(now.getTime() - p.surgeryDaysAgo * 86_400_000)),
      },
    });
    patient[p.key] = row.id;
    for (const l of p.labs ?? []) {
      await db.labResult.create({
        data: {
          patientId: row.id,
          code: l.code,
          value: l.value,
          unit: l.unit,
          source: l.source ?? 'LIS',
          at: new Date(now.getTime() - l.hoursAgo * 3_600_000),
        },
      });
    }
    if (p.sosReferral) {
      await db.referral.create({
        data: {
          patientId: row.id,
          fromDepartmentId: deptId(p.sosReferral.from),
          toDepartmentId: deptId(p.sosReferral.to),
          kind: 'SOS_ADMISSION',
          note: p.sosReferral.note,
          createdBy: anyDoctor,
        },
      });
    }
    if (p.reviewDueToday) {
      await db.followUp.create({
        data: {
          patientId: row.id,
          departmentId: deptId(p.reviewDueToday),
          reviewDate: today,
          orderedBy: anyDoctor,
        },
      });
    }
  }

  for (let i = 1; i <= data.fillerPatientCount; i++) {
    await db.patient.create({
      data: {
        uhid: `SYN-1${String(i).padStart(6, '0')}`,
        name: `General Patient ${i} (synthetic)`,
        yearOfBirth: 1950 + (i % 50),
        sex: i % 2 === 0 ? 'F' : 'M',
        preferredLanguage: (['or', 'hi', 'en'] as const)[i % 3]!,
      },
    });
  }

  await db.auditLog.create({
    data: {
      actorRole: 'SYSTEM',
      action: 'seed.loaded',
      entityType: 'Database',
      entityId: 'seed',
      after: {
        departments: data.departments.length,
        staff: data.staff.length,
        patients: data.patients.length + data.fillerPatientCount,
      },
      at: now,
    },
  });

  return { dept, staff, device, patient };
}

export type SeedIds = Awaited<ReturnType<typeof seed>>;
