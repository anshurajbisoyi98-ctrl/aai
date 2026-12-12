import { PgBoss } from 'pg-boss';
import type { Deps } from './http/context.ts';
import { WORKER_HEARTBEAT_NAME } from './health.ts';

const QUEUE = 'escalation-tick';

/**
 * One pg-boss queue drives the escalation engine. A tick is enqueued every
 * ESCALATION_TICK_SECONDS as a singleton, so several API processes never run it at once;
 * each tick fires whatever escalations are due on the authoritative clock.
 */
export async function startEscalationWorker(deps: Deps): Promise<() => Promise<void>> {
  const boss = new PgBoss({ connectionString: deps.config.DATABASE_URL, schema: 'pgboss' });
  boss.on('error', (e: Error) => console.error(`[worker] pg-boss error: ${e.name}`));
  await boss.start();
  await boss.createQueue(QUEUE).catch(() => undefined); // already exists

  const tickSeconds = deps.config.ESCALATION_TICK_SECONDS;
  await boss.work(QUEUE, { pollingIntervalSeconds: Math.max(0.5, tickSeconds / 2) }, async () => {
    await deps.escalations.processDue(deps.clock.now());
    const beatAt = new Date();
    await deps.db.workerHeartbeat.upsert({
      where: { name: WORKER_HEARTBEAT_NAME },
      create: { name: WORKER_HEARTBEAT_NAME, beatAt },
      update: { beatAt },
    });
  });

  const enqueue = () =>
    boss
      .send(
        QUEUE,
        {},
        { singletonKey: 'tick', singletonSeconds: Math.max(1, Math.floor(tickSeconds)) },
      )
      .catch((e: Error) => console.error(`[worker] enqueue failed: ${e.name}`));
  await enqueue();
  const timer = setInterval(enqueue, tickSeconds * 1000);

  return async () => {
    clearInterval(timer);
    await boss.stop({ graceful: true });
  };
}
