import type { LabValue, PatientRecord } from '@hosp/rules';
import type { LabCode, LabSource } from '@hosp/shared';
import type { DbLike } from '../http/context.ts';

/** The patient's hospital record as the rules see it: flags, active referral, labs. */
export async function loadRecord(
  db: DbLike,
  patientId: string,
): Promise<{ record: PatientRecord; labs: LabValue[] }> {
  const p = await db.patient.findUniqueOrThrow({
    where: { id: patientId },
    include: {
      referrals: { where: { active: true, kind: 'SOS_ADMISSION' }, select: { id: true } },
      labs: { orderBy: { at: 'desc' }, take: 50 },
    },
  });
  return {
    record: {
      yearOfBirth: p.yearOfBirth,
      activeCancerTreatment: p.activeCancerTreatment,
      postOpUntil: p.postOpUntil,
      organFailure: p.organFailure,
      hasActiveSosReferral: p.referrals.length > 0,
    },
    labs: p.labs.map((l) => ({
      code: l.code as LabCode,
      value: l.value.toNumber(),
      source: l.source as LabSource,
      verifiedBy: l.verifiedBy,
      at: l.at,
    })),
  };
}
