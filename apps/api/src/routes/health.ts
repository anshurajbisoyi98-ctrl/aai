import { WORKER_HEARTBEAT_NAME } from '../health.ts';
import { defineRoute } from '../http/route.ts';

/**
 * Database, job worker and socket server (Section 12.1). Public, no personal data.
 * Returns 503 when any check fails so an outside monitor can alert IT_ON_CALL.
 */
export const health = defineRoute({
  method: 'get',
  path: '/health',
  access: { kind: 'public' },
  handler: async (ctx) => {
    const checks: Record<string, boolean> = { database: false, worker: false, socket: false };
    try {
      await ctx.deps.db.$queryRaw`SELECT 1`;
      checks.database = true;
      const beat = await ctx.deps.db.workerHeartbeat.findUnique({
        where: { name: WORKER_HEARTBEAT_NAME },
      });
      // Heartbeats use real time: a simulated clock must not make the worker look dead.
      checks.worker =
        beat !== null &&
        Date.now() - beat.beatAt.getTime() <= ctx.deps.health.workerMaxAgeSeconds * 1000;
    } catch {
      // database stays false
    }
    checks.socket = ctx.deps.health.socketServerAttached;
    const ok = Object.values(checks).every(Boolean);
    return {
      status: ok ? 200 : 503,
      body: { status: ok ? 'ok' : 'degraded', checks, rulesetVersion: ctx.deps.ruleset.version },
    };
  },
});

export const healthRoutes = [health];
