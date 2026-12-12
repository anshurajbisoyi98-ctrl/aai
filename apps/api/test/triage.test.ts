// M2 — Red-flag triage: origin case replay A5 and Part B, plus tier rules at the API.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { idem, pinLogin, setup, type TestEnv } from './helpers.ts';

let env: TestEnv;
type Login = { headers: Record<string, string> };
let opdClerk: Login;
// PIN sessions lock after 120 s idle, and these tests move the clock: sign in at each use.
const as = (device: string, code: string) => pinLogin(env, device, code);
const opdNurse = () => as('SONC triage 1', 'N201');
const edNurse = () => as('ED triage 1', 'N202');
const edDoctor = () => as('ED triage 1', 'D301');
const clerk = () => as('SONC counter 1', 'C101');
let originId: string;
let changedDepts: string[] = [];

const minutesFromT0 = (d: Date) => (d.getTime() - T0ms) / 60_000;
let T0ms: number;

beforeAll(async () => {
  env = await setup();
  T0ms = env.clock.now().getTime();
  env.deps.broadcast = { departmentChanged: (id) => changedDepts.push(id) };
  opdClerk = await pinLogin(env, 'SONC counter 1', 'C101');
  const res = await request(env.app)
    .post('/visits')
    .set(opdClerk.headers)
    .set(idem())
    .send({ patientId: env.ids.patient['origin'] });
  originId = res.body.visit.id;
});
afterAll(() => env.close());

const post = (h: Record<string, string>, path: string, body: object) =>
  request(env.app).post(path).set(h).set(idem()).send(body);

// B2 readings: NEWS2 = RR 22 (2) + SpO2 95 air (1) + BP 124 (0) + HR 98 (1) + Alert + 37.4 = 4.
const B2 = {
  vitals: { rr: 22, spo2: 95, onOxygen: false, sbp: 124, hr: 98, consciousness: 'A', tempC: 37.4 },
  signs: { rigidityOrDistension: true, persistentVomiting: true },
};
const NORMAL = {
  vitals: { rr: 16, spo2: 98, sbp: 125, hr: 75, consciousness: 'A', tempC: 36.8 },
};

describe('A5: Send to Emergency from the OPD', () => {
  it('only works for OPD visits, and staff without a clinical role cannot triage', async () => {
    const card = await request(env.app)
      .get(`/visits/${originId}/triage-card`)
      .set(opdClerk.headers);
    expect(card.status).toBe(403);
  });

  it('moves the same visit and token to Emergency, keeps RED, and swaps the clocks', async () => {
    env.clock.advanceMinutes(5);
    changedDepts = [];
    const res = await post((await opdNurse()).headers, `/visits/${originId}/send-to-emergency`, {});
    expect(res.status).toBe(200);
    expect(res.body.visit).toMatchObject({
      tier: 'RED',
      state: 'AWAITING_TRIAGE',
      tokenNumber: 1001,
      triaged: false,
      department: { kind: 'EMERGENCY' },
      sendToNurseReasons: ['EMERGENCY_UNIVERSAL_TRIAGE'],
    });
    expect(res.body.events.map((e: { toState: string }) => e.toState)).toEqual([
      'REGISTERED',
      'AWAITING_TRIAGE',
      'TRANSFERRED_TO_EMERGENCY',
      'AWAITING_TRIAGE',
    ]);
    expect(new Set(changedDepts)).toEqual(new Set([env.ids.dept['SONC-OPD'], env.ids.dept['ED']]));

    const pending = await env.db.escalation.findMany({
      where: { subjectId: originId, firedAt: null, cancelledAt: null },
    });
    expect(pending.map((e) => [e.kind, e.targetDutyRole, minutesFromT0(e.dueAt)]).sort()).toEqual([
      ['RED_DOCTOR_REVIEW_EMERGENCY', 'CASUALTY_MO', 35],
      ['RED_DOCTOR_REVIEW_EMERGENCY', 'DUTY_MS', 65],
      ['RED_NURSE_ASSESSMENT', 'TRIAGE_LEAD', 15],
    ]);
    expect(pending.every((e) => e.departmentId === env.ids.dept['ED'])).toBe(true);
    // Emergency's triage lead was told at once.
    const arrival = await env.db.escalation.findFirstOrThrow({
      where: { subjectId: originId, kind: 'RED_ARRIVAL_ALERT', departmentId: env.ids.dept['ED'] },
    });
    expect(arrival.resolvedStaffId).toBe(env.ids.staff['N202']);
  });

  it("Emergency's queue shows her at the top; a second send is refused", async () => {
    const q = await request(env.app)
      .get(`/queue/${env.ids.dept['ED']}`)
      .set((await edNurse()).headers);
    expect(q.body.queue[0].id).toBe(originId);
    const again = await post(
      (await opdNurse()).headers,
      `/visits/${originId}/send-to-emergency`,
      {},
    );
    expect(again.status).toBe(409);
  });
});

describe('Part B: Emergency door', () => {
  it('B1: the triage card opens pre-filled, the SOS referral already a red flag', async () => {
    const res = await request(env.app)
      .get(`/visits/${originId}/triage-card`)
      .set((await edNurse()).headers);
    expect(res.status).toBe(200);
    expect(res.body.patient).toMatchObject({ age: 80, sex: 'F' });
    expect(res.body.record).toMatchObject({ activeCancerTreatment: true });
    expect(res.body.record.referrals[0]).toMatchObject({
      kind: 'SOS_ADMISSION',
      fromDepartment: 'Surgical Oncology OPD',
    });
    expect(res.body.record.labs).toEqual([
      { code: 'NA', value: 126, hoursAgo: 6 },
      { code: 'LACTATE', value: 3.1, hoursAgo: 6 },
    ]);
    expect(res.body.redFlags).toEqual(['OVERRIDE_ACTIVE_SOS_REFERRAL']);
  });

  it('B2: NEWS2 4, score 80, two overrides, RED — normal blood pressure lowers nothing', async () => {
    env.clock.advanceMinutes(3);
    const res = await post((await edNurse()).headers, `/visits/${originId}/triage`, B2);
    expect(res.status).toBe(201);
    const a = res.body.assessment;
    expect(a.news2.total).toBe(4);
    expect(a.components).toEqual({ context: 30, vitals: 10, labs: 20, signs: 20 });
    expect(a.score).toBe(80);
    expect(a.overrides).toEqual(['ACTIVE_SOS_REFERRAL', 'CANCER_WITH_ACUTE_ABDOMEN']);
    expect(a.tier).toBe('RED');
    expect(res.body.visit).toMatchObject({
      tier: 'RED',
      tierSource: 'NURSE',
      triaged: true,
      state: 'WAITING_CONSULT',
      priorityScore: 80,
    });
    expect(res.body.visit.tierReasons).toEqual([
      'OVERRIDE_ACTIVE_SOS_REFERRAL',
      'OVERRIDE_CANCER_WITH_ACUTE_ABDOMEN',
      'SCORE_RED',
    ]);
    // The nurse clocks are satisfied; the doctor clock keeps its original deadline.
    const pending = await env.db.escalation.findMany({
      where: { subjectId: originId, firedAt: null, cancelledAt: null },
    });
    expect(pending.map((e) => e.kind)).toEqual([
      'RED_DOCTOR_REVIEW_EMERGENCY',
      'RED_DOCTOR_REVIEW_EMERGENCY',
    ]);
    const saved = await env.db.triageAssessment.findFirstOrThrow({ where: { visitId: originId } });
    expect(saved).toMatchObject({
      news2Total: 4,
      score: 80,
      tier: 'RED',
      nurseId: env.ids.staff['N202'],
    });
    const audit = await env.db.auditLog.findFirstOrThrow({
      where: { action: 'visit.triage', entityId: originId },
    });
    expect(audit.actorRole).toBe('TRIAGE_NURSE');
    expect(JSON.stringify(audit.after)).not.toMatch(/Origin Case|SYN-/);
  });

  it('B3: the public board shows her token with RED and no name', async () => {
    const res = await request(env.app).get(`/public/board/${env.ids.dept['ED']}`);
    expect(res.status).toBe(200);
    expect(res.body.entries[0]).toEqual({
      tokenNumber: 1001,
      tier: 'RED',
      room: 'Emergency',
      statusKey: 'DOCTOR',
    });
    expect(JSON.stringify(res.body)).not.toMatch(/synthetic|SYN-|tokenCode|[A-Z2-9]{10}/);
    expect((await request(env.app).get('/public/board/not-a-uuid')).status).toBe(404);
    expect((await request(env.app).get(`/public/board/${env.ids.dept['ICU']}`)).status).toBe(404);
  });

  it('B4: setting her to GREEN without a reason is rejected; a clerk cannot at all', async () => {
    const noReason = await post((await edNurse()).headers, `/visits/${originId}/tier`, {
      tier: 'GREEN',
    });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.code).toBe('REASON_REQUIRED');
    const clerk = await pinLogin(env, 'ED counter 1', 'C102');
    expect(
      (await post(clerk.headers, `/visits/${originId}/tier`, { tier: 'GREEN', reason: 'x' }))
        .status,
    ).toBe(403);
    // A new, better reading does not lower her either.
    const better = await post((await edNurse()).headers, `/visits/${originId}/triage`, NORMAL);
    expect(better.body.assessment.tier).toBe('RED'); // the SOS referral still overrides
    const v = await env.db.visit.findUniqueOrThrow({ where: { id: originId } });
    expect(v.tier).toBe('RED');
    expect(v.priorityScore).toBe(80);
  });

  it('B5: no doctor review — CASUALTY_MO alerted at 30 min, DUTY_MS at 60, each with who acknowledged', async () => {
    env.clock.advanceMinutes(27); // T0+35: 30 min after the transfer
    await env.deps.escalations.processDue(env.clock.now());
    const casualty = await env.db.escalation.findFirstOrThrow({
      where: { subjectId: originId, kind: 'RED_DOCTOR_REVIEW_EMERGENCY', level: 1 },
    });
    expect(casualty.firedAt).not.toBeNull();
    expect(casualty.resolvedStaffId).toBe(env.ids.staff['D301']);
    const ack = await post((await edDoctor()).headers, `/escalations/${casualty.id}/acknowledge`, {
      note: 'Coming',
    });
    expect(ack.status).toBe(200);
    expect(ack.body.escalation).toMatchObject({ acknowledgedBy: env.ids.staff['D301'] });

    env.clock.advanceMinutes(30); // T0+65
    await env.deps.escalations.processDue(env.clock.now());
    const ms = await env.db.escalation.findFirstOrThrow({
      where: { subjectId: originId, kind: 'RED_DOCTOR_REVIEW_EMERGENCY', level: 2 },
    });
    expect(ms.firedAt).not.toBeNull();
    expect(ms.resolvedStaffId).toBe(env.ids.staff['M501']);
  });
});

describe('tier rules at the triage card', () => {
  const issue = async (key: string) =>
    (await post((await clerk()).headers, '/visits', { patientId: env.ids.patient[key] })).body.visit
      .id as string;

  it('a GREEN patient with a sign the nurse sees becomes AMBER and gets the 120-min doctor clock', async () => {
    const id = await issue('well-adult');
    const res = await post((await opdNurse()).headers, `/visits/${id}/triage`, {
      ...NORMAL,
      signs: { activeBleeding: true },
    });
    expect(res.body.visit).toMatchObject({
      tier: 'AMBER',
      tierSource: 'NURSE',
      tierReasons: ['OBJECTIVE_SIGN'],
    });
    const clocks = await env.db.escalation.findMany({
      where: { subjectId: id, cancelledAt: null },
    });
    expect(clocks.map((c) => c.kind)).toEqual(['AMBER_DOCTOR_REVIEW']);

    // Lowering with a reason, by a nurse: recorded with who and why; the AMBER clock stops.
    const low = await post((await opdNurse()).headers, `/visits/${id}/tier`, {
      tier: 'GREEN',
      reason: 'Old wound, dressed',
    });
    expect(low.status).toBe(200);
    expect(low.body.visit).toMatchObject({ tier: 'GREEN', tierReasons: ['STAFF_LOWERED'] });
    const v = await env.db.visit.findUniqueOrThrow({ where: { id } });
    expect(v).toMatchObject({
      tierLoweredBy: env.ids.staff['N201'],
      tierLoweredReason: 'Old wound, dressed',
    });
    expect(
      await env.db.escalation.count({ where: { subjectId: id, firedAt: null, cancelledAt: null } }),
    ).toBe(0);
    expect(
      await env.db.auditLog.count({ where: { action: 'visit.tier_lowered', entityId: id } }),
    ).toBe(1);
    expect(
      (await post((await opdNurse()).headers, `/visits/${id}/tier`, { tier: 'GREEN', reason: 'x' }))
        .status,
    ).toBe(400);
  });

  it('pain-only AMBER starts the 10-minute nurse check; a verified re-check stops it', async () => {
    const id = await issue('continuity-due');
    const res = await post((await opdNurse()).headers, `/visits/${id}/triage`, {
      ...NORMAL,
      selfReportedPain: 8,
    });
    expect(res.body.assessment).toMatchObject({
      tier: 'AMBER',
      reasons: ['PAIN_HIGH_UNVERIFIED'],
      painCheckRequired: true,
    });
    const running = () =>
      env.db.escalation.count({
        where: { subjectId: id, kind: 'PAIN_NURSE_CHECK', firedAt: null, cancelledAt: null },
      });
    expect(await running()).toBe(1);
    await post((await opdNurse()).headers, `/visits/${id}/triage`, {
      ...NORMAL,
      selfReportedPain: 8,
      painVerifiedByNurse: true,
    });
    expect(await running()).toBe(0);
  });

  it('a nurse may raise a tier without a reason; implausible readings are refused', async () => {
    const id = await issue('second-sos'); // RED from record
    const bad = await post((await opdNurse()).headers, `/visits/${id}/triage`, {
      vitals: { ...NORMAL.vitals, sbp: 1200 },
    });
    expect(bad.status).toBe(400);
    const fillers = await env.db.visit.findMany({
      where: { tier: 'GREEN', state: 'WAITING_CONSULT' },
      take: 1,
    });
    const up = await post((await opdNurse()).headers, `/visits/${fillers[0]!.id}/tier`, {
      tier: 'RED',
    });
    expect(up.status).toBe(200);
    expect(up.body.visit.tierReasons).toEqual(['STAFF_RAISED']);
  });

  it('a non-RED patient needs a reason to be sent to Emergency', async () => {
    const v = { id: await issue('routine-chemo') }; // GREEN, waiting for the doctor
    expect(
      (await post((await clerk()).headers, `/visits/${v.id}/send-to-emergency`, {})).status,
    ).toBe(400);
    const ok = await post((await clerk()).headers, `/visits/${v.id}/send-to-emergency`, {
      reason: 'Chest pain',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.visit.state).toBe('AWAITING_TRIAGE');
  });
});
