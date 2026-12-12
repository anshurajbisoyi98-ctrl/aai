import { loadConfig } from './config.ts';
import { createDb } from './db.ts';
import { seed } from './seed.ts';

const config = loadConfig();
const db = createDb(config.DATABASE_URL);
try {
  const ids = await seed(db);
  console.info(
    `[seed] loaded synthetic data: ${Object.keys(ids.dept).length} departments, ` +
      `${Object.keys(ids.staff).length} staff, ${Object.keys(ids.device).length} devices`,
  );
} finally {
  await db.$disconnect();
}
