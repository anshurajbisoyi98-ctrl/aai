import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { idem, pinLogin, setup, type TestEnv } from './helpers.ts';

let env: TestEnv;
let clerk: { headers: Record<string, string> };
let edClerk: { headers: Record<string, string> };

beforeAll(async () => {
  env = await setup();
  clerk = await pinLogin(env, 'SONC counter 1', 'C101');
  edClerk = await pinLogin(env, 'ED counter 1', 'C102');
});
afterAll(() => env.close());

const issue = (headers: Record<string, string>, patientKey: string, patch: object = {}) =>
  request(env.app)
    .post('/visits')
    .set(headers)
    .set(idem())
    .send({ patientId: env.ids.patient[patientKey], ...patch });

describe('A1: origin case at the OPD counter', () => {
  let visitId: string;
  let tokenCode: string;

  it('issues a token with record pre-tier RED before any nurse sees her', async () => {
    const res = await issue(clerk.headers, 'origin', { consent: 'PENDING' });
    expect(res.status).toBe(201);
    const v = res.body.visit;
    ({ id: visitId, tokenCode } = v);
    expect(v).toMatchObject({
      tokenNumber: 1001,
      tier: 'RED',
      tierSource: 'RECORD',
      triaged: false,
      state: 'AWAITING_TRIAGE',
      department: { name: 'Surgical Oncology OPD', kind: 'OPD' },
      patientLanguage: 'or',
    });
    expect(v.tokenCode).toMatch(/^[A-Z2-9]{10}$/);
    expect(v.tierReasons).toContain('OVERRIDE_ACTIVE_SOS_REFERRAL');
    expect(v.sendToNurseReasons).toEqual(['RECORD_RED', 'RECORD_SCORE']);
    expect(res.body.prompts).toEqual(['MOVE_TO_FRONT', 'SEND_TO_EMERGENCY']);
    // The slip payload never carries the patient's name.
    expect(JSON.stringify(res.body)).not.toContain('Origin Case');
  });

  it('starts the RED actions: TRIAGE_LEAD alerted now, 10-min nurse and 30-min doctor clocks', async () => {
    const rows = await env.db.escalation.findMany({
      where: { subjectId: visitId },
      orderBy: [{ dueAt: 'asc' }, { level: 'asc' }],
    });
    expect(
      rows.map((r) => [
        r.kind,
        r.targetDutyRole,
        (r.dueAt.getTime() - env.clock.now().getTime()) / 60_000,
      ]),
    ).toEqual([
      ['RED_ARRIVAL_ALERT', 'TRIAGE_LEAD', 0],
      ['RED_NURSE_ASSESSMENT', 'TRIAGE_LEAD', 10],
      ['RED_DOCTOR_REVIEW_OPD', 'DEPT_DUTY_INCHARGE', 30],
      ['RED_DOCTOR_REVIEW_OPD', 'DUTY_MS', 60],
    ]);
    const alert = rows[0]!;
    expect(alert.firedAt).not.toBeNull();
    expect(alert.resolvedStaffId).toBe(env.ids.staff['N201']);
    expect(
      env.notifier.sent.some((n) => n.subjectId === visitId && n.kind === 'RED_ARRIVAL_ALERT'),
    ).toBe(true);
  });

  it('records visit events, consent (pending, never blocking) and an audit row without PII', async () => {
    const events = await env.db.visitEvent.findMany({ where: { visitId }, orderBy: { at: 'asc' } });
    expect(events.map((e) => [e.fromState, e.toState])).toEqual([
      [null, 'REGISTERED'],
      ['REGISTERED', 'AWAITING_TRIAGE'],
    ]);
    expect(events.every((e) => e.actorStaffId === env.ids.staff['C101'])).toBe(true);
    const consent = await env.db.consent.findFirstOrThrow({
      where: { patientId: env.ids.patient['origin'] },
    });
    expect(consent.givenAt).toBeNull();
    const audit = await env.db.auditLog.findFirstOrThrow({
      where: { action: 'visit.issue', entityId: visitId },
    });
    expect(audit).toMatchObject({ actorRole: 'CLERK', deviceId: env.ids.device['SONC counter 1'] });
    expect(JSON.stringify(audit.after)).not.toMatch(/Origin Case|SYN-0000001/);
    expect((audit.after as { rulesetVersion: string }).rulesetVersion).toBe('1.0.0-draft');
  });

  it('a second registration the same day returns the same token: no re-queuing', async () => {
    const res = await issue(clerk.headers, 'origin');
    expect(res.status).toBe(200);
    expect(res.body.existing).toBe(true);
    expect(res.body.visit.tokenCode).toBe(tokenCode);
    expect(await env.db.visit.count({ where: { patientId: env.ids.patient['origin'] } })).toBe(1);
  });

  it('any counter can scan the slip and see the visit (with or without the QR prefix)', async () => {
    const nurse = await pinLogin(env, 'SONC triage 1', 'N201');
    for (const code of [tokenCode, `HTA1:${tokenCode}`, tokenCode.toLowerCase()]) {
      const res = await request(env.app)
        .get(`/visits/by-token/${encodeURIComponent(code)}`)
        .set(nurse.headers);
      expect(res.status).toBe(200);
      expect(res.body.visit.id).toBe(visitId);
    }
    const res = await request(env.app).get(`/visits/by-token/${tokenCode}`).set(nurse.headers);
    expect(res.body.patient.name).toBe('Origin Case (synthetic)');
    expect(res.body.events).toHaveLength(2);
    // TRIAGED comes from the triage card (M2), so a nurse has no manual step from here.
    expect(res.body.allowedTransitions).toEqual(['LEFT_WITHOUT_BEING_SEEN']);
  });

  it('unknown or malformed codes are simply not found', async () => {
    const nurse = await pinLogin(env, 'SONC triage 1', 'N201');
    expect(
      (await request(env.app).get('/visits/by-token/ZZZZZZZZZZ').set(nurse.headers)).status,
    ).toBe(404);
    expect(
      (await request(env.app).get('/visits/by-token/not-a-code').set(nurse.headers)).status,
    ).toBe(404);
  });
});

describe('A4 and other pre-tier outcomes', () => {
  it('A4: routine chemotherapy, no referral, no review today -> GREEN, straight to the doctor queue', async () => {
    const res = await issue(clerk.headers, 'routine-chemo');
    expect(res.status).toBe(201);
    expect(res.body.visit).toMatchObject({
      tier: 'GREEN',
      state: 'WAITING_CONSULT',
      sendToNurseReasons: [],
    });
    expect(await env.db.escalation.count({ where: { subjectId: res.body.visit.id } })).toBe(0);
  });

  it('"looks unwell" sends to the nurse but sets no tier', async () => {
    const res = await issue(clerk.headers, 'well-adult', {
      clerkLooksUnwell: true,
      consent: 'GIVEN',
    });
    expect(res.body.visit).toMatchObject({
      tier: 'GREEN',
      tierSource: 'RECORD',
      state: 'AWAITING_TRIAGE',
      sendToNurseReasons: ['CLERK_LOOKS_UNWELL'],
    });
    const consent = await env.db.consent.findFirstOrThrow({
      where: { patientId: env.ids.patient['well-adult'] },
    });
    expect(consent.givenAt).not.toBeNull();
  });

  it('Emergency triages everyone', async () => {
    const res = await issue(edClerk.headers, 'continuity-due');
    expect(res.body.visit).toMatchObject({
      tokenNumber: 3001,
      state: 'AWAITING_TRIAGE',
      sendToNurseReasons: ['EMERGENCY_UNIVERSAL_TRIAGE'],
      department: { kind: 'EMERGENCY' },
    });
  });
});

describe('token numbers', () => {
  it('concurrent issues at one counter never share a number', async () => {
    const fillers = await env.db.patient.findMany({
      where: { uhid: { startsWith: 'SYN-1' } },
      take: 15,
      orderBy: { uhid: 'asc' },
    });
    const results = await Promise.all(
      fillers.map((p) =>
        request(env.app).post('/visits').set(clerk.headers).set(idem()).send({ patientId: p.id }),
      ),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    const numbers = results.map((r) => r.body.visit.tokenNumber as number);
    expect(new Set(numbers).size).toBe(15);
    expect(numbers.every((n) => n >= 1001 && n <= 1999)).toBe(true);
  });

  it('a counter that has used its whole block is told to switch to paper', async () => {
    const id = env.ids.device['ED counter 1']!;
    const counter = await env.db.tokenCounter.findFirstOrThrow({ where: { deviceId: id } });
    await env.db.device.update({ where: { id }, data: { tokenBlockEnd: counter.lastIssued } });
    const res = await issue(edClerk.headers, 'second-sos');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TOKEN_BLOCK_EXHAUSTED');
    expect(res.body.error.hint).toMatch(/paper/);
    await env.db.device.update({ where: { id }, data: { tokenBlockEnd: 3999 } });
  });

  it('only clerks at a registered counter issue tokens', async () => {
    const nurse = await pinLogin(env, 'SONC triage 1', 'N201');
    expect((await issue(nurse.headers, 'second-sos')).status).toBe(403);
    expect(
      (
        await request(env.app)
          .post('/visits')
          .set(idem())
          .send({ patientId: env.ids.patient['second-sos'] })
      ).status,
    ).toBe(401);
  });
});

describe('patient search and registration', () => {
  it('finds by UHID, phone or name; shows only the last 4 phone digits', async () => {
    const byUhid = await request(env.app).get('/patients/search?q=syn-0000003').set(clerk.headers);
    expect(byUhid.body.patients.map((p: { uhid: string }) => p.uhid)).toEqual(['SYN-0000003']);
    expect(byUhid.body.patients[0].openTokenToday).toBe(1002);
    const byName = await request(env.app).get('/patients/search?q=origin').set(clerk.headers);
    expect(byName.body.patients).toHaveLength(1);
    const short = await request(env.app).get('/patients/search?q=or').set(clerk.headers);
    expect(short.status).toBe(400);
  });

  it('registers a new patient, refuses a duplicate phone, and audits without the name', async () => {
    const body = {
      name: 'New Walk-in (synthetic)',
      yearOfBirth: 1980,
      sex: 'F',
      phone: '9000000001',
      preferredLanguage: 'hi',
    };
    const res = await request(env.app).post('/patients').set(clerk.headers).set(idem()).send(body);
    expect(res.status).toBe(201);
    expect(res.body.patient.phoneLast4).toBe('0001');
    const dup = await request(env.app).post('/patients').set(clerk.headers).set(idem()).send(body);
    expect(dup.status).toBe(409);
    const found = await request(env.app).get('/patients/search?q=9000000001').set(clerk.headers);
    expect(found.body.patients[0].id).toBe(res.body.patient.id);
    expect(JSON.stringify(found.body)).not.toContain('9000000001');
    const audit = await env.db.auditLog.findFirstOrThrow({
      where: { action: 'patient.register', entityId: res.body.patient.id },
    });
    expect(JSON.stringify(audit.after)).not.toMatch(/Walk-in|9000000001/);
  });

  it('ward staff cannot search patients at the counter', async () => {
    const ward = await pinLogin(env, 'SONC triage 1', 'W401');
    expect((await request(env.app).get('/patients/search?q=origin').set(ward.headers)).status).toBe(
      403,
    );
  });
});

describe('visit state tracking', () => {
  const visitFor = async (key: string) =>
    env.db.visit.findFirstOrThrow({ where: { patientId: env.ids.patient[key] } });
  const move = (headers: Record<string, string>, id: string, toState: string, reason?: string) =>
    request(env.app)
      .post(`/visits/${id}/transition`)
      .set(headers)
      .set(idem())
      .send({ toState, reason });

  it('a doctor takes a waiting patient into consult; the first doctor review time is recorded', async () => {
    const v = await visitFor('routine-chemo');
    const doctor = await pinLogin(env, 'SONC triage 1', 'D302');
    const res = await move(doctor.headers, v.id, 'IN_CONSULT');
    expect(res.status).toBe(200);
    expect(res.body.visit.state).toBe('IN_CONSULT');
    const after = await env.db.visit.findUniqueOrThrow({ where: { id: v.id } });
    expect(after.firstDoctorReviewAt?.getTime()).toBe(env.clock.now().getTime());
    expect((await move(doctor.headers, v.id, 'DIAGNOSTICS')).status).toBe(200);
    expect((await move(doctor.headers, v.id, 'CLOSED')).status).toBe(200);
    const events = await env.db.visitEvent.findMany({
      where: { visitId: v.id },
      orderBy: { at: 'asc' },
    });
    expect(events.map((e) => e.toState)).toEqual([
      'REGISTERED',
      'WAITING_CONSULT',
      'IN_CONSULT',
      'DIAGNOSTICS',
      'CLOSED',
    ]);
    expect(
      await env.db.auditLog.count({ where: { action: 'visit.transition', entityId: v.id } }),
    ).toBe(3);
  });

  it('only a doctor starts a consult; TRIAGED is not a manual step', async () => {
    const v = await visitFor('origin');
    const nurse = await pinLogin(env, 'SONC triage 1', 'N201');
    expect((await move(nurse.headers, v.id, 'IN_CONSULT')).status).toBe(403);
    const triaged = await move(nurse.headers, v.id, 'TRIAGED');
    expect(triaged.status).toBe(400);
    expect(triaged.body.error.code).toBe('NOT_A_MANUAL_STEP');
  });

  it('illegal moves are rejected by the server', async () => {
    const v = await visitFor('origin'); // AWAITING_TRIAGE
    const doctor = await pinLogin(env, 'SONC triage 1', 'D302');
    const res = await move(doctor.headers, v.id, 'CLOSED');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ILLEGAL_TRANSITION');
  });

  it('any staff member can send a waiting patient to the nurse, with a reason', async () => {
    const fillers = await env.db.visit.findMany({ where: { state: 'WAITING_CONSULT' }, take: 1 });
    const v = fillers[0]!;
    expect((await move(clerk.headers, v.id, 'AWAITING_TRIAGE')).status).toBe(400);
    const res = await move(
      clerk.headers,
      v.id,
      'AWAITING_TRIAGE',
      'Family says breathing is worse',
    );
    expect(res.status).toBe(200);
    expect(res.body.visit.sendToNurseReasons).toContain('STAFF_REQUEST');
  });

  it('"left without being seen" is recorded with a reason and the RED clocks keep running', async () => {
    const res0 = await issue(clerk.headers, 'second-sos');
    const id = res0.body.visit.id;
    const noReason = await move(clerk.headers, id, 'LEFT_WITHOUT_BEING_SEEN');
    expect(noReason.status).toBe(400);
    const res = await move(
      clerk.headers,
      id,
      'LEFT_WITHOUT_BEING_SEEN',
      'Not found when called three times',
    );
    expect(res.status).toBe(200);
    const pending = await env.db.escalation.count({
      where: { subjectId: id, firedAt: null, cancelledAt: null },
    });
    expect(pending).toBeGreaterThan(0);
  });

  it('two staff moving the same visit at once: one wins, the other is told to rescan', async () => {
    const v = (await env.db.visit.findMany({ where: { state: 'WAITING_CONSULT' }, take: 1 }))[0]!;
    const d1 = await pinLogin(env, 'SONC triage 1', 'D302');
    const d2 = await pinLogin(env, 'ED triage 1', 'D301');
    const [a, b] = await Promise.all([
      move(d1.headers, v.id, 'IN_CONSULT'),
      move(d2.headers, v.id, 'IN_CONSULT'),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(['STATE_CHANGED', 'ILLEGAL_TRANSITION']).toContain(loser.body.error.code);
  });
});

describe('department queue', () => {
  it('orders RED first, carries no names, and leaves closed visits out', async () => {
    const res = await request(env.app).get(`/queue/${env.ids.dept['SONC-OPD']}`).set(clerk.headers);
    expect(res.status).toBe(200);
    const q = res.body.queue as { tier: string; state: string }[];
    expect(q[0]!.tier).toBe('RED');
    const firstNonRed = q.findIndex((x) => x.tier !== 'RED');
    expect(q.slice(firstNonRed).every((x) => x.tier !== 'RED')).toBe(true);
    expect(q.every((x) => x.state !== 'CLOSED' && x.state !== 'LEFT_WITHOUT_BEING_SEEN')).toBe(
      true,
    );
    expect(JSON.stringify(res.body)).not.toMatch(/synthetic/);
  });
});
