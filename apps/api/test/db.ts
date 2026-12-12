import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';

const MIGRATIONS = join(import.meta.dirname, '..', 'prisma', 'migrations');

/** Only ever reset databases that are clearly for tests. */
export function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.slice(1);
  if (!/(_test|_e2e)$/.test(name)) {
    throw new Error(`Refusing to reset "${name}": test database names must end in _test or _e2e`);
  }
}

/** Drop everything and re-apply the committed migrations (the real schema, triggers included). */
export async function resetDatabase(url: string): Promise<void> {
  assertTestDatabase(url);
  const client = new pg.Client({ connectionString: url });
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
