import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WORKER_HEARTBEAT_NAME } from '../src/health.ts';
import { setup, type TestEnv } from './helpers.ts';

let env: TestEnv;
beforeAll(async () => {
  env = await setup();
});
afterAll(() => env.close());

describe('/health', () => {
  it('is degraded (503) until the worker beats and the socket server is attached', async () => {
    const res = await request(env.app).get('/health');
    expect(res.status).toBe(503);
    expect(res.body.checks).toEqual({ database: true, worker: false, socket: false });
  });

  it('is ok when all three checks pass, and shows no personal data', async () => {
    await env.db.workerHeartbeat.create({
      data: { name: WORKER_HEARTBEAT_NAME, beatAt: new Date() },
    });
    env.deps.health.socketServerAttached = true;
    const res = await request(env.app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      checks: { database: true, worker: true, socket: true },
      rulesetVersion: '1.0.0-draft',
    });
  });

  it('reports a stale worker heartbeat', async () => {
    await env.db.workerHeartbeat.update({
      where: { name: WORKER_HEARTBEAT_NAME },
      data: { beatAt: new Date(Date.now() - 5 * 60_000) },
    });
    const res = await request(env.app).get('/health');
    expect(res.status).toBe(503);
    expect(res.body.checks.worker).toBe(false);
  });
});
