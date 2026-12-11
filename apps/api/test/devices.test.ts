import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { idem, passwordLogin, pinLogin, setup, type TestEnv } from './helpers.ts';

let env: TestEnv;
let it_: { headers: Record<string, string> };
beforeAll(async () => {
  env = await setup();
  it_ = await passwordLogin(env, 'I701');
});
afterAll(() => env.close());

const body = (patch: object = {}) => ({
  label: 'SONC counter 2',
  location: 'Surgical Oncology OPD counter 2',
  departmentId: env.ids.dept['SONC-OPD'],
  tokenBlockStart: 5001,
  tokenBlockEnd: 5999,
  ...patch,
});

describe('device registration', () => {
  let deviceId: string;
  let deviceSecret: string;

  it('IT registers a device; the secret is shown once and works', async () => {
    const res = await request(env.app)
      .post('/admin/devices')
      .set(it_.headers)
      .set(idem())
      .send(body());
    expect(res.status).toBe(201);
    ({ deviceId, deviceSecret } = res.body);
    const stored = await env.db.device.findUniqueOrThrow({ where: { id: deviceId } });
    expect(stored.secretHash).not.toContain(deviceSecret);
    const self = await request(env.app)
      .get('/device')
      .set({ 'X-Device-Id': deviceId, 'X-Device-Secret': deviceSecret });
    expect(self.status).toBe(200);
    expect(self.body.department.name).toBe('Surgical Oncology OPD');
    const audit = await env.db.auditLog.findFirstOrThrow({
      where: { action: 'device.register', entityId: deviceId },
    });
    expect(JSON.stringify(audit.after)).not.toContain(deviceSecret);
    expect(audit.actorStaffId).toBe(env.ids.staff['I701']);
  });

  it('refuses overlapping token blocks so offline counters never collide', async () => {
    const res = await request(env.app)
      .post('/admin/devices')
      .set(it_.headers)
      .set(idem())
      .send(body({ label: 'x', tokenBlockStart: 1500, tokenBlockEnd: 1600 }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TOKEN_BLOCK_OVERLAP');
  });

  it('validates the block range and department', async () => {
    const bad = await request(env.app)
      .post('/admin/devices')
      .set(it_.headers)
      .set(idem())
      .send(body({ tokenBlockStart: 10, tokenBlockEnd: 5 }));
    expect(bad.status).toBe(400);
    const nodept = await request(env.app)
      .post('/admin/devices')
      .set(it_.headers)
      .set(idem())
      .send(body({ departmentId: randomUUID(), tokenBlockStart: 8001, tokenBlockEnd: 8999 }));
    expect(nodept.status).toBe(404);
  });

  it('deactivating a device ends its sessions and blocks it', async () => {
    const headers = { 'X-Device-Id': deviceId, 'X-Device-Secret': deviceSecret };
    const login = await request(env.app)
      .post('/auth/pin')
      .set(headers)
      .send({ staffCode: 'C101', pin: '1111' });
    expect(login.status).toBe(201);
    const res = await request(env.app)
      .post(`/admin/devices/${deviceId}/deactivate`)
      .set(it_.headers)
      .set(idem());
    expect(res.status).toBe(200);
    expect((await request(env.app).get('/device').set(headers)).status).toBe(401);
    const s = await env.db.staffSession.findFirstOrThrow({ where: { deviceId } });
    expect(s.endReason).toBe('DEVICE_DEACTIVATED');
  });

  it('a clerk cannot register devices', async () => {
    const clerk = await pinLogin(env, 'SONC counter 1', 'C101');
    expect(
      (await request(env.app).post('/admin/devices').set(clerk.headers).set(idem()).send(body()))
        .status,
    ).toBe(403);
  });
});

describe('idempotency (safe offline replay)', () => {
  it('replays the stored reply for a repeated key and applies the change once', async () => {
    const nurse = await pinLogin(env, 'ED triage 1', 'N202');
    const key = { 'Idempotency-Key': randomUUID() };
    const send = () =>
      request(env.app)
        .post('/duty')
        .set(nurse.headers)
        .set(key)
        .send({ dutyRole: 'HEAD_NURSE', departmentId: env.ids.dept['ED'] });
    const [a, b, c] = await Promise.all([send(), send(), send()]);
    expect([a.status, b.status, c.status]).toEqual([201, 201, 201]);
    expect(a.body.dutySession.id).toBe(b.body.dutySession.id);
    expect(b.body.dutySession.id).toBe(c.body.dutySession.id);
    const rows = await env.db.dutySession.count({
      where: { staffId: env.ids.staff['N202'], dutyRole: 'HEAD_NURSE' },
    });
    expect(rows).toBe(1);
    expect(
      await env.db.auditLog.count({
        where: { action: 'duty.start', entityId: a.body.dutySession.id },
      }),
    ).toBe(1);
  });

  it('refuses a key reused for a different request', async () => {
    const nurse = await pinLogin(env, 'ED triage 1', 'N202');
    const key = { 'Idempotency-Key': randomUUID() };
    await request(env.app)
      .post('/duty')
      .set(nurse.headers)
      .set(key)
      .send({ dutyRole: 'WARD_NURSE', departmentId: env.ids.dept['ED'] });
    const res = await request(env.app)
      .post('/duty')
      .set(nurse.headers)
      .set(key)
      .send({ dutyRole: 'DUTY_ADMIN', departmentId: env.ids.dept['ED'] });
    expect(res.status).toBe(422);
  });

  it('a failed request does not consume its key', async () => {
    const nurse = await pinLogin(env, 'ED triage 1', 'N202');
    const key = { 'Idempotency-Key': randomUUID() };
    const fail = await request(env.app)
      .post('/duty')
      .set(nurse.headers)
      .set(key)
      .send({ dutyRole: 'WARD_NURSE', departmentId: randomUUID() });
    expect(fail.status).toBe(404);
    expect(
      await env.db.idempotencyRecord.findUnique({ where: { key: key['Idempotency-Key'] } }),
    ).toBeNull();
  });
});
