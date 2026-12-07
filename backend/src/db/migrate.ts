import * as fs from 'node:fs';
import * as path from 'node:path';
import { Pool } from 'pg';

function resolveMigrationsDir(): string {
  const fromModule = path.resolve(__dirname, '../../migrations');
  if (fs.existsSync(fromModule)) return fromModule;

  const fromCwd = path.resolve(process.cwd(), 'migrations');
  if (fs.existsSync(fromCwd)) return fromCwd;

  throw new Error(
    `Migrations directory not found (checked ${fromModule} and ${fromCwd})`,
  );
}

/**
 * Runs pending SQL migrations from backend/migrations/ in filename order.
 * Tracks applied filenames in `schema_migrations`.
 */
export async function runMigrations(pg: Pool): Promise<string[]> {
  const migrationsDir = resolveMigrationsDir();
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  await pg.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const appliedRes = await pg.query<{ filename: string }>(
    'SELECT filename FROM schema_migrations',
  );
  const applied = new Set(appliedRes.rows.map((r) => r.filename));
  const newlyApplied: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const client = await pg.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING',
        [file],
      );
      await client.query('COMMIT');
      newlyApplied.push(file);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return newlyApplied;
}

if (require.main === module) {
  const connectionString =
    process.env.DATABASE_URL ??
    'postgresql://postgres:postgres@localhost:5432/nal';
  const pg = new Pool({ connectionString });

  runMigrations(pg)
    .then((applied) => {
      console.log(
        applied.length > 0
          ? `Applied migrations: ${applied.join(', ')}`
          : 'Database schema is up to date.',
      );
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exitCode = 1;
    })
    .finally(() => pg.end());
}
