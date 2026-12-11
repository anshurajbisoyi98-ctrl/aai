import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

/** Fresh synthetic database for every run; seeded ids go to e2e/.seed.json. */
export default function globalSetup() {
  execFileSync('node', ['test/e2e-db.ts'], {
    cwd: join(import.meta.dirname, '..', '..', 'api'),
    stdio: 'inherit',
    env: { ...process.env, E2E_SEED_OUT: join(import.meta.dirname, '.seed.json') },
  });
}
