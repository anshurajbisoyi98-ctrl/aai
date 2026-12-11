import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.ts';
import { SimClock } from '../src/clock.ts';
import { loadConfig } from '../src/config.ts';
import { createDb } from '../src/db.ts';
import { createDeps } from '../src/deps.ts';
import { FakeNotifier } from '../src/notifier.ts';
import { seed, type SeedIds } from '../src/seed.ts';
import * as data from '../../../seed/data.ts';
import { resetDatabase } from './db.ts';

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://hosp:hosp_dev_only@localhost:5432/hosp_test';

/** Drop everything and re-apply the committed migrations. */
export const resetDatabaseForTests = () => resetDatabase(TEST_DB_URL);

export const T0 = new Date('2026-12-03T04:30:00.000Z'); // 10:00 IST

export async function setup() {
  await resetDatabaseForTests();
  const config = loadConfig({
    DATABASE_URL: TEST_DB_URL,
    NODE_ENV: 'test',
    SIM_CLOCK: 'true',
    ESCALATION_TICK_SECONDS: '10',
  });
  const clock = new SimClock(T0);
  const notifier = new FakeNotifier();
  const db = createDb(TEST_DB_URL);
  const deps = createDeps(config, { db, clock, notifier });
  const ids: SeedIds = await seed(db, T0);
  const app = createApp(deps);
  return { deps, db, clock, notifier, ids, app, close: () => db.$disconnect() };
}

export type TestEnv = Awaited<ReturnType<typeof setup>>;

export function deviceHeaders(label: string, env: TestEnv): Record<string, string> {
  const d = data.devices.find((x) => x.label === label);
  if (!d) throw new Error(`No seed device ${label}`);
  return { 'X-Device-Id': env.ids.device[label]!, 'X-Device-Secret': d.devSecret };
}

export async function pinLogin(env: TestEnv, deviceLabel: string, staffCode: string) {
  const s = data.staff.find((x) => x.staffCode === staffCode);
  const res = await request(env.app)
    .post('/auth/pin')
    .set(deviceHeaders(deviceLabel, env))
    .send({ staffCode, pin: s?.pin });
  if (res.status !== 201)
    throw new Error(`PIN login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    token: res.body.token as string,
    headers: { ...deviceHeaders(deviceLabel, env), Authorization: `Bearer ${res.body.token}` },
  };
}

export async function passwordLogin(env: TestEnv, staffCode: string) {
  const res = await request(env.app)
    .post('/auth/login')
    .send({ staffCode, password: data.DEV_PASSWORD });
  if (res.status !== 201) throw new Error(`Password login failed: ${res.status}`);
  return {
    token: res.body.token as string,
    headers: { Authorization: `Bearer ${res.body.token}` },
  };
}

export const idem = () => ({ 'Idempotency-Key': randomUUID() });
