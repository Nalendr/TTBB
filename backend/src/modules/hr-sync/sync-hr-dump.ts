import * as path from 'node:path';
import { Pool } from 'pg';
import { databaseConfig } from '../../config/database.config';
import { loadDotEnv } from '../../config/env.loader';
import { importHrTruthDump } from './hr-truth-importer';

loadDotEnv();

async function main() {
  const args = process.argv.slice(2);
  const keepDemos = args.includes('--keep-demos');
  const fileArgs = args.filter((a) => !a.startsWith('--'));
  const fileArg = fileArgs.length > 0 ? fileArgs.join(' ') : undefined;
  const dumpPath = path.resolve(
    fileArg ?? process.env.HR_DUMP_PATH ?? 'D:\\Downloads\\hr (12).sql',
  );

  const pg = new Pool({ connectionString: databaseConfig().pgUrl });
  try {
    const summary = await importHrTruthDump(pg, dumpPath, {
      retireDemoUsers: !keepDemos,
    });
    console.log(JSON.stringify({ dumpPath, ...summary }, null, 2));
  } finally {
    await pg.end();
  }
}

main().catch((err) => {
  console.error('HR truth sync failed:', err);
  process.exit(1);
});
