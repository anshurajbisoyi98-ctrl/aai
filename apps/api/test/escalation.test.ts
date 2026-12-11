import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { idem, passwordLogin, pinLogin, setup, type TestEnv } from './helpers.ts';
import { randomUUID } from 'node:crypto';

let env: TestEnv;
beforeAll(async () => {
  env = await setup();
});
afterAll(() => env.close());
beforeEach(async () => {
  // Fire anything left due by an earlier test, so each test counts only its own.
  await env.deps.escalations.processDue(env.clock.now());
  env.notifier.sent.length = 0;
});

const subject = (dept = 'ED') => ({
  subjectType: 'Visit',
  subjectId: randomUUID(),
  departmentId: env.ids.dept[dept]!,
});

describe('generic escalation engine with a simulated clock', () => {
  it('B5: RED doctor review in Emergency escalates to the casualty MO at 30 min and the duty MS at 60', async () => {
    const s = subject('ED');
    const start = env.clock.now();
    await env.deps.escalations.start(env.db, 'RED_DOCTOR_REVIEW_EMERGENCY', s, start);

    expect(await env.deps.escalations.processDue(env.clock.now())).toBe(0);
    env.clock.advanceMinutes(29);
    expect(await env.deps.escalations.processDue(env.clock.now())).toBe(0);

    env.clock.advanceMinutes(1);
    expect(await env.deps.escalations.processDue(env.clock.now())).toBe(1);
    expect(env.notifier.sent[0]).toMatchObject({
      targetDutyRole: 'CASUALTY_MO',
      staffId: env.ids.staff['D301'],
      level: 1,
    });

    env.clock.advanceMinutes(30);
    expect(await env.deps.escalations.processDue(env.clock.now())).toBe(1);
    expect(env.notifier.sent[1]).toMatchObject({
      targetDutyRole: 'DUTY_MS',
      staffId: env.ids.staff['M501'],
      level: 2,
    });

    // Each alert shows who acknowledged and when.
    const mo = await pinLogin(env, 'ED triage 1', 'D301');
    const list = await request(env.app).get('/escalations').set(mo.headers);
    const mine = list.body.escalations.filter(
      (e: { subjectId: string }) => e.subjectId === s.subjectId,
    );
    expect(mine).toHaveLength(1);
    const ack = await request(env.app)
      .post(`/escalations/${mine[0].id}/acknowledge`)
      .set(mo.headers)
      .set(idem())
      .send({ note: 'Seeing patient now' });
    expect(ack.status).toBe(200);
    expect(ack.body.escalation).toMatchObject({ acknowledgedBy: env.ids.staff['D301'] });
    expect(ack.body.escalation.acknowledgedAt).toBe(env.clock.now().toISOString());

    const audit = await env.db.auditLog.findMany({
      where: { entityType: 'Escalation', action: { startsWith: 'escalation.' } },
    });
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['escalation.fired', 'escalation.acknowledge']),
    );
  });

  it('starting the same timer twice does not duplicate it', async () => {
    const s = subject();
    expect(
      await env.deps.escalations.start(env.db, 'RED_NURSE_ASSESSMENT', s, env.clock.now()),
    ).toBe(1);
    expect(
      await env.deps.escalations.start(env.db, 'RED_NURSE_ASSESSMENT', s, env.clock.now()),
    ).toBe(0);
  });

  it('cancelling (subject dealt with) stops levels that have not fired', async () => {
    const s = subject();
    await env.deps.escalations.start(env.db, 'RED_DOCTOR_REVIEW_EMERGENCY', s, env.clock.now());
    const n = await env.deps.escalations.cancel(
      env.db,
      'RED_DOCTOR_REVIEW_EMERGENCY',
      s,
      env.clock.now(),
      {
        staffId: env.ids.staff['D301']!,
        role: 'DOCTOR',
        deviceId: null,
      },
    );
    expect(n).toBe(2);
    env.clock.advanceMinutes(90);
    await env.deps.escalations.processDue(env.clock.now());
    expect(
      await env.db.escalation.count({ where: { subjectId: s.subjectId, firedAt: { not: null } } }),
    ).toBe(0);
    expect(env.notifier.sent.filter((n) => n.subjectId === s.subjectId)).toEqual([]);
  });

  it('an unfilled duty role escalates one level up immediately and is recorded', async () => {
    // Nobody is DEPT_DUTY_INCHARGE in General Medicine OPD.
    const s = subject('MED-OPD');
    await env.deps.escalations.start(env.db, 'RED_DOCTOR_REVIEW_OPD', s, env.clock.now());
    env.clock.advanceMinutes(30);
    expect(await env.deps.escalations.processDue(env.clock.now())).toBe(2);
    const rows = await env.db.escalation.findMany({
      where: { subjectId: s.subjectId },
      orderBy: { level: 'asc' },
    });
    expect(rows[0]).toMatchObject({
      targetDutyRole: 'DEPT_DUTY_INCHARGE',
      roleUnfilled: true,
      resolvedStaffId: null,
    });
    // Level 2 (DUTY_MS, normally at 60 min) fired now, 30 minutes early.
    expect(rows[1]).toMatchObject({
      targetDutyRole: 'DUTY_MS',
      roleUnfilled: false,
      causedById: rows[0]!.id,
    });
    expect(rows[1]!.firedAt?.getTime()).toBe(env.clock.now().getTime());
    expect(env.notifier.sent.map((n) => [n.targetDutyRole, n.roleUnfilled])).toEqual([
      ['DEPT_DUTY_INCHARGE', true],
      ['DUTY_MS', false],
    ]);
  });

  it('after the last level an unfilled role falls back to the duty MS', async () => {
    const s = subject('MED-OPD'); // no TRIAGE_LEAD there
    await env.deps.escalations.start(env.db, 'PAIN_NURSE_CHECK', s, env.clock.now());
    env.clock.advanceMinutes(10);
    await env.deps.escalations.processDue(env.clock.now());
    const rows = await env.db.escalation.findMany({
      where: { subjectId: s.subjectId },
      orderBy: { level: 'asc' },
    });
    expect(rows.map((r) => [r.level, r.targetDutyRole, r.roleUnfilled])).toEqual([
      [1, 'TRIAGE_LEAD', true],
      [2, 'DUTY_MS', false],
    ]);
  });

  it('when even the duty MS is unfilled, the finding is recorded and the chain stops', async () => {
    await env.db.dutySession.updateMany({
      where: { dutyRole: 'DUTY_MS' },
      data: { endedAt: env.clock.now() },
    });
    const s = subject('MED-OPD');
    await env.deps.escalations.start(env.db, 'PAIN_NURSE_CHECK', s, env.clock.now());
    env.clock.advanceMinutes(10);
    expect(await env.deps.escalations.processDue(env.clock.now())).toBe(2);
    const rows = await env.db.escalation.findMany({ where: { subjectId: s.subjectId } });
    expect(rows.every((r) => r.roleUnfilled)).toBe(true);
    expect(
      await env.db.auditLog.count({
        where: { action: 'escalation.fired_unfilled', entityId: { in: rows.map((r) => r.id) } },
      }),
    ).toBe(2);
    // Restore for later tests.
    await env.db.dutySession.create({
      data: {
        staffId: env.ids.staff['M501']!,
        dutyRole: 'DUTY_MS',
        departmentId: env.ids.dept['ED']!,
        startedAt: env.clock.now(),
      },
    });
  });

  it('subject targets without a registered resolver are treated as unfilled', async () => {
    const s = subject('SONC-OPD');
    await env.deps.escalations.start(env.db, 'ROOM_NOT_OPENED', s, env.clock.now());
    env.clock.advanceMinutes(5);
    await env.deps.escalations.processDue(env.clock.now());
    const first = await env.db.escalation.findFirstOrThrow({
      where: { subjectId: s.subjectId, level: 1 },
    });
    expect(first.roleUnfilled).toBe(true);

    env.deps.escalations.registerSubjectTarget(
      'SCHEDULED_DOCTOR',
      async () => env.ids.staff['D302']!,
    );
    const s2 = subject('SONC-OPD');
    await env.deps.escalations.start(env.db, 'ROOM_NOT_OPENED', s2, env.clock.now());
    env.clock.advanceMinutes(5);
    await env.deps.escalations.processDue(env.clock.now());
    const resolved = await env.db.escalation.findFirstOrThrow({
      where: { subjectId: s2.subjectId, level: 1 },
    });
    expect(resolved.resolvedStaffId).toBe(env.ids.staff['D302']);
  });

  it('two workers running at once fire each escalation exactly once', async () => {
    const subjects = Array.from({ length: 20 }, () => subject());
    for (const s of subjects)
      await env.deps.escalations.start(
        env.db,
        'TICKET_OVER_CAP',
        { ...s, departmentId: env.ids.dept['SONC-OPD']! },
        env.clock.now(),
      );
    const [a, b, c] = await Promise.all([
      env.deps.escalations.processDue(env.clock.now()),
      env.deps.escalations.processDue(env.clock.now()),
      env.deps.escalations.processDue(env.clock.now()),
    ]);
    expect(a + b + c).toBe(20);
    expect(env.notifier.sent).toHaveLength(20);
  });

  it('only the target, a holder of the duty role, or oversight can acknowledge', async () => {
    const s = subject('ED');
    await env.deps.escalations.start(env.db, 'RED_NURSE_ASSESSMENT', s, env.clock.now());
    env.clock.advanceMinutes(10);
    await env.deps.escalations.processDue(env.clock.now());
    const esc = await env.db.escalation.findFirstOrThrow({ where: { subjectId: s.subjectId } });
    const clerk = await pinLogin(env, 'ED counter 1', 'C102');
    expect(
      (
        await request(env.app)
          .post(`/escalations/${esc.id}/acknowledge`)
          .set(clerk.headers)
          .set(idem())
          .send({})
      ).status,
    ).toBe(403);
    const admin = await passwordLogin(env, 'A601');
    const all = await request(env.app).get('/escalations').set(admin.headers);
    expect(all.body.escalations.some((e: { id: string }) => e.id === esc.id)).toBe(true);
  });
});

describe('simulated clock endpoint', () => {
  it('SYSADMIN advances the clock and due escalations fire', async () => {
    const s = subject('ED');
    await env.deps.escalations.start(env.db, 'RED_NURSE_ASSESSMENT', s, env.clock.now());
    const sys = await passwordLogin(env, 'S801');
    const before = await request(env.app).get('/admin/clock').set(sys.headers);
    expect(before.body.simulated).toBe(true);
    const res = await request(env.app)
      .post('/admin/clock/advance')
      .set(sys.headers)
      .set(idem())
      .send({ minutes: 10 });
    expect(res.status).toBe(200);
    const row = await env.db.escalation.findFirstOrThrow({ where: { subjectId: s.subjectId } });
    expect(row.firedAt).not.toBeNull();
    expect(row.resolvedStaffId).toBe(env.ids.staff['N202']);
  });

  it('IT cannot move the clock', async () => {
    const itStaff = await passwordLogin(env, 'I701');
    expect(
      (
        await request(env.app)
          .post('/admin/clock/advance')
          .set(itStaff.headers)
          .set(idem())
          .send({ minutes: 5 })
      ).status,
    ).toBe(403);
  });
});
