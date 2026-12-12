import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../src/app.ts';
import { SimClock } from '../src/clock.ts';
import { loadConfig } from '../src/config.ts';
import { createDb } from '../src/db.ts';
import { createDeps } from '../src/deps.ts';
import { FakeNotifier } from '../src/notifier.ts';
import { seed, type SeedIds } from '../src/seed.ts';
import * as data from '../../../seed/data.ts';

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://hosp:hosp_dev_only@localhost:5432/hosp_test';

if (!/_test\b|test/.test(new URL(TEST_DB_URL).pathname)) {
  throw new Error('Refusing to run tests against a database whose name does not contain "test"');
}

const MIGRATIONS = join(import.meta.dirname, '..', 'prisma', 'migrations');

/** Drop everything and re-apply the committed migrations (the real schema, triggers included). */
export async function resetDatabase(): Promise<void> {
  const client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    const dirs = (await readdir(MIGRATIONS, { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    for (const dir of dirs) {
      await client.query(await readFile(join(MIGRATIONS, dir, 'migration.sql'), 'utf8'));
    }
  } finally {
    await client.end();
  }
}

export const T0 = new Date('2026-12-03T04:30:00.000Z'); // 10:00 IST

export async function setup() {
  await resetDatabase();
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
