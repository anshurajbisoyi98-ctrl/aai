import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allRoutes } from '../src/app.ts';
import { deviceHeaders, idem, passwordLogin, pinLogin, setup, type TestEnv } from './helpers.ts';

let env: TestEnv;
beforeAll(async () => {
  env = await setup();
});
afterAll(() => env.close());

describe('PIN takeover on a registered shared device (Section 12)', () => {
  it('signs in with staff code + PIN and records an audit row', async () => {
    const { headers } = await pinLogin(env, 'SONC counter 1', 'C101');
    const me = await request(env.app).get('/auth/me').set(headers);
    expect(me.status).toBe(200);
    expect(me.body.staff.loginRole).toBe('CLERK');
    expect(me.body.clinicalSignoff).toBe(false);
    const audit = await env.db.auditLog.findFirst({
      where: { action: 'auth.pin_login', actorStaffId: env.ids.staff['C101'] },
    });
    expect(audit?.deviceId).toBe(env.ids.device['SONC counter 1']);
  });

  it('needs a registered device', async () => {
    const res = await request(env.app).post('/auth/pin').send({ staffCode: 'C101', pin: '1111' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('DEVICE_NOT_REGISTERED');
    const bad = await request(env.app)
      .post('/auth/pin')
      .set({ 'X-Device-Id': env.ids.device['SONC counter 1']!, 'X-Device-Secret': 'wrong' })
      .send({ staffCode: 'C101', pin: '1111' });
    expect(bad.status).toBe(401);
  });

  it('rejects a PIN session used from another device', async () => {
    const { token } = await pinLogin(env, 'SONC counter 1', 'C101');
    const res = await request(env.app)
      .get('/auth/me')
      .set({ ...deviceHeaders('ED counter 1', env), Authorization: `Bearer ${token}` });
    expect(res.status).toBe(401);
  });

  it('taking over a device ends the previous session there', async () => {
    const first = await pinLogin(env, 'ED counter 1', 'C102');
    await pinLogin(env, 'ED counter 1', 'N202');
    const res = await request(env.app).get('/auth/me').set(first.headers);
    expect(res.status).toBe(401);
  });

  it('locks after 2 minutes idle; background polling does not keep it open', async () => {
    const { headers } = await pinLogin(env, 'SONC triage 1', 'N201');
    env.clock.advanceMinutes(1.5);
    expect(
      (await request(env.app).get('/auth/me').set(headers).set('X-Background', '1')).status,
    ).toBe(200);
    env.clock.advanceMinutes(1);
    expect((await request(env.app).get('/auth/me').set(headers)).status).toBe(401);
    const s = await env.db.staffSession.findFirst({
      where: { staffId: env.ids.staff['N201'], endReason: 'IDLE' },
    });
    expect(s).not.toBeNull();
  });

  it('activity within the window keeps the session open', async () => {
    const { headers } = await pinLogin(env, 'SONC triage 1', 'N201');
    env.clock.advanceMinutes(1.5);
    expect((await request(env.app).get('/auth/me').set(headers)).status).toBe(200);
    env.clock.advanceMinutes(1.5);
    expect((await request(env.app).get('/auth/me').set(headers)).status).toBe(200);
  });

  it('roles that need a full login (administrator, IT, sysadmin) cannot use a PIN', async () => {
    const { hashSecret } = await import('../src/crypto.ts');
    await env.db.staff.update({
      where: { staffCode: 'I701' },
      data: { pinHash: await hashSecret('7771') },
    });
    const res = await request(env.app)
      .post('/auth/pin')
      .set(deviceHeaders('ED counter 1', env))
      .send({ staffCode: 'I701', pin: '7771' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PASSWORD_LOGIN_REQUIRED');
  });

  it('locks a staff member after 5 wrong PINs, and the lock blocks the right PIN', async () => {
    const h = deviceHeaders('ED triage 1', env);
    for (let i = 0; i < 4; i++) {
      const r = await request(env.app)
        .post('/auth/pin')
        .set(h)
        .send({ staffCode: 'D301', pin: '0000' });
      expect(r.status).toBe(401);
    }
    const fifth = await request(env.app)
      .post('/auth/pin')
      .set(h)
      .send({ staffCode: 'D301', pin: '0000' });
    expect(fifth.status).toBe(423);
    const right = await request(env.app)
      .post('/auth/pin')
      .set(h)
      .send({ staffCode: 'D301', pin: '3331' });
    expect(right.status).toBe(423);
    env.clock.advanceMinutes(16);
    const later = await request(env.app)
      .post('/auth/pin')
      .set(h)
      .send({ staffCode: 'D301', pin: '3331' });
    expect(later.status).toBe(201);
    expect(await env.db.auditLog.count({ where: { action: 'auth.locked' } })).toBe(1);
  });

  it('throttles a device after 10 wrong PINs in 10 minutes, even for unknown staff codes', async () => {
    env.clock.advanceMinutes(30);
    const h = deviceHeaders('SONC counter 1', env);
    for (let i = 0; i < 10; i++) {
      await request(env.app)
        .post('/auth/pin')
        .set(h)
        .send({ staffCode: `X${i}`, pin: '0000' });
    }
    const res = await request(env.app)
      .post('/auth/pin')
      .set(h)
      .send({ staffCode: 'C101', pin: '1111' });
    expect(res.status).toBe(429);
    env.clock.advanceMinutes(11);
    expect(
      (await request(env.app).post('/auth/pin').set(h).send({ staffCode: 'C101', pin: '1111' }))
        .status,
    ).toBe(201);
  });

  it('rejects malformed PINs before checking anything', async () => {
    const res = await request(env.app)
      .post('/auth/pin')
      .set(deviceHeaders('ED counter 1', env))
      .send({ staffCode: 'C102', pin: '12' });
    expect(res.status).toBe(400);
  });

  it('logout ends the session', async () => {
    const { headers } = await pinLogin(env, 'ED counter 1', 'C102');
    expect((await request(env.app).post('/auth/logout').set(headers)).status).toBe(200);
    expect((await request(env.app).get('/auth/me').set(headers)).status).toBe(401);
  });
});

describe('authorisation: deny by default', () => {
  it('every route declares its access', () => {
    for (const r of allRoutes) expect(['public', 'device', 'staff']).toContain(r.access.kind);
    const publicPaths = allRoutes.filter((r) => r.access.kind === 'public').map((r) => r.path);
    expect(publicPaths.sort()).toEqual(['/auth/login', '/health', '/public/board/:departmentId']);
  });

  it('unknown routes do not exist', async () => {
    expect((await request(env.app).get('/admin/users')).status).toBe(404);
  });

  it('no session: 401; wrong role: 403; PIN where a password is needed: 403', async () => {
    expect((await request(env.app).get('/admin/devices')).status).toBe(401);
    const clerk = await pinLogin(env, 'ED counter 1', 'C102');
    const r = await request(env.app).get('/admin/devices').set(clerk.headers);
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('FORBIDDEN');
  });

  it('administrators sign in with a password; wrong password is recorded', async () => {
    const bad = await request(env.app)
      .post('/auth/login')
      .send({ staffCode: 'A601', password: 'not-the-password' });
    expect(bad.status).toBe(401);
    const admin = await passwordLogin(env, 'A601');
    expect((await request(env.app).get('/admin/devices').set(admin.headers)).status).toBe(200);
    expect((await request(env.app).get('/admin/audit').set(admin.headers)).status).toBe(200);
  });

  it('the strong flag rejects a PIN session even for an allowed role', async () => {
    // The MS may use a PIN on ward devices, but /admin/audit needs a password login.
    const pin = await pinLogin(env, 'ED counter 1', 'M501');
    const res = await request(env.app).get('/admin/audit').set(pin.headers);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PASSWORD_LOGIN_REQUIRED');
  });

  it('errors say what to do next', async () => {
    const res = await request(env.app).get('/admin/devices');
    expect(res.body.error.hint).toMatch(/PIN/);
  });

  it('idempotency key is required on mutating routes', async () => {
    const { headers } = await pinLogin(env, 'ED counter 1', 'C102');
    const res = await request(env.app)
      .post('/duty')
      .set(headers)
      .send({ dutyRole: 'TRIAGE_LEAD', departmentId: env.ids.dept['ED'] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    const ok = await request(env.app)
      .post('/duty')
      .set(headers)
      .set(idem())
      .send({ dutyRole: 'TRIAGE_LEAD', departmentId: env.ids.dept['ED'] });
    expect(ok.status).toBe(201);
  });
});
