import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup, T0, type TestEnv } from './helpers.ts';

let env: TestEnv;
beforeAll(async () => {
  env = await setup();
});
afterAll(() => env.close());

describe('append-only audit log and visit events (enforced by the database)', () => {
  it('rejects UPDATE, DELETE and TRUNCATE on AuditLog', async () => {
    expect(await env.db.auditLog.count()).toBeGreaterThan(0);
    await expect(env.db.$executeRawUnsafe(`UPDATE "AuditLog" SET action = 'x'`)).rejects.toThrow(
      /append-only/,
    );
    await expect(env.db.$executeRawUnsafe(`DELETE FROM "AuditLog"`)).rejects.toThrow(/append-only/);
    await expect(env.db.$executeRawUnsafe(`TRUNCATE "AuditLog"`)).rejects.toThrow(/append-only/);
    await expect(env.db.auditLog.deleteMany({})).rejects.toThrow();
  });

  it('rejects UPDATE and DELETE on VisitEvent', async () => {
    const patient = await env.db.patient.findFirstOrThrow();
    const visit = await env.db.visit.create({
      data: {
        patientId: patient.id,
        tokenNumber: 1001,
        tokenCode: 'TESTCODE01',
        tokenDate: '2026-12-03',
        currentDepartmentId: env.ids.dept['SONC-OPD']!,
      },
    });
    await env.db.visitEvent.create({
      data: {
        visitId: visit.id,
        toState: 'REGISTERED',
        departmentId: visit.currentDepartmentId,
        at: T0,
      },
    });
    await expect(env.db.$executeRawUnsafe(`UPDATE "VisitEvent" SET reason = 'x'`)).rejects.toThrow(
      /append-only/,
    );
    await expect(env.db.$executeRawUnsafe(`DELETE FROM "VisitEvent"`)).rejects.toThrow(
      /append-only/,
    );
  });

  it('still allows inserts', async () => {
    const before = await env.db.auditLog.count();
    await env.db.auditLog.create({
      data: { actorRole: 'SYSTEM', action: 'test', entityType: 'Test', entityId: 't', at: T0 },
    });
    expect(await env.db.auditLog.count()).toBe(before + 1);
  });
});
