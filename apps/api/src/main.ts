import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createDeps } from './deps.ts';
import { ConsoleNotifier, FanoutNotifier, type Notifier } from './notifier.ts';
import { attachRealtime } from './realtime.ts';
import { startEscalationWorker } from './worker.ts';

const config = loadConfig();

// The socket notifier exists only after the HTTP server does; route notices through a
// late-bound fan-out so the escalation engine can be built first.
const sinks: Notifier[] = [new ConsoleNotifier()];
const deps = createDeps(config, { notifier: new FanoutNotifier(sinks) });

const app = createApp(deps);
const server = createServer(app);
const realtime = attachRealtime(server, deps);
sinks.push(realtime.notifier);
deps.broadcast = realtime.broadcast;

const stopWorker = await startEscalationWorker(deps);

server.listen(config.PORT, () => {
  console.info(
    `[api] listening on :${config.PORT}` +
      (config.SIM_CLOCK ? ' (SIMULATED CLOCK)' : '') +
      (config.CLINICAL_SIGNOFF ? '' : ' (draft rules: not for clinical use)'),
  );
});

async function shutdown() {
  server.close();
  await stopWorker();
  await deps.db.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
