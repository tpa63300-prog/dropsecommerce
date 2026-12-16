import 'dotenv/config';
import { createPool } from './index.ts';
import { runProductionMigrations } from './migrateProduction.ts';

async function main() {
  console.log('[DB-MIGRATE] Initialisation du schéma PostgreSQL...');
  const result = await runProductionMigrations();
  if (result.ok) {
    console.log(`[DB-MIGRATE] OK — ${result.message}`);
  } else {
    console.error(`[DB-MIGRATE] ERREUR — ${result.error}`);
    process.exitCode = 1;
  }
  const pool = createPool();
  await pool.end().catch(() => {});
}

main().catch((err) => {
  console.error('[DB-MIGRATE] Erreur fatale:', err);
  process.exit(1);
});
