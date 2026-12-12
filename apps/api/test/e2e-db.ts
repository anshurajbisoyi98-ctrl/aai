/** Reset and seed the end-to-end database. Used by the web package's Playwright setup. */
import { createDb } from '../src/db.ts';
import { seed } from '../src/seed.ts';
import { resetDatabase } from './db.ts';

const url =
  process.env.E2E_DATABASE_URL ?? 'postgresql://hosp:hosp_dev_only@localhost:5432/hosp_e2e';
await resetDatabase(url);
const db = createDb(url);
try {
  const ids = await seed(db);
  // Seeded ids for the Playwright tests (they pair a device without the admin screen).
  if (process.env.E2E_SEED_OUT) {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(process.env.E2E_SEED_OUT, JSON.stringify(ids, null, 2));
  }
} finally {
  await db.$disconnect();
}
console.info('[e2e] database reset and seeded');
