import { rulesetV1, type Ruleset } from '@hosp/rules';
import { SimClock, systemClock, type Clock } from './clock.ts';
import type { Config } from './config.ts';
import { createDb, type Db } from './db.ts';
import { EscalationEngine } from './escalation/engine.ts';
import type { Deps } from './http/context.ts';
import { ConsoleNotifier, type Notifier } from './notifier.ts';

export function createDeps(
  config: Config,
  overrides: { db?: Db; clock?: Clock; notifier?: Notifier; ruleset?: Ruleset } = {},
): Deps {
  const db = overrides.db ?? createDb(config.DATABASE_URL);
  const clock = overrides.clock ?? (config.SIM_CLOCK ? new SimClock() : systemClock);
  const notifier = overrides.notifier ?? new ConsoleNotifier();
  const ruleset = overrides.ruleset ?? rulesetV1;
  return {
    db,
    clock,
    config,
    notifier,
    ruleset,
    escalations: new EscalationEngine({ db, clock, notifier, ruleset }),
    health: {
      socketServerAttached: false,
      workerMaxAgeSeconds: Math.max(30, config.ESCALATION_TICK_SECONDS * 3),
    },
    broadcast: { departmentChanged: () => undefined },
  };
}
