import path from 'path';
import fs from 'fs';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { createPool } from './index.ts';

export interface ProductionMigrationResult {
  ok: boolean;
  skipped: boolean;
  appliedMigrations: number;
  statementsExecuted: number;
  tableCount: number;
  message: string;
  error: string | null;
}

let lastMigrationError: string | null = null;
let migrationPromise: Promise<ProductionMigrationResult> | null = null;

export function getLastMigrationError(): string | null {
  return lastMigrationError;
}

export function isProductionMigrationHost(): boolean {
  return (
    process.env.SKIP_DEMO_SEED === 'true' ||
    Boolean((process.env.POSTGRESQL_ADDON_URI || '').trim()) ||
    Boolean((process.env.DATABASE_URL || '').trim())
  );
}

export async function countPublicBaseTables(): Promise<number> {
  const pool = createPool();
  const res = await pool.query<{ c: number }>(
    `SELECT COUNT(*)::int AS c FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '__drizzle_migrations'`
  );
  return Number(res.rows?.[0]?.c || 0);
}

async function runMigrationsInternal(): Promise<ProductionMigrationResult> {
  if (!isProductionMigrationHost()) {
    const tableCount = await countPublicBaseTables();
    return {
      ok: true,
      skipped: true,
      appliedMigrations: 0,
      statementsExecuted: 0,
      tableCount,
      message: 'Environnement Cloud SQL géré détecté : migrations production ignorées.',
      error: null,
    };
  }

  const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
  if (!fs.existsSync(path.join(migrationsFolder, 'meta', '_journal.json'))) {
    const msg = `Dossier de migrations SQL introuvable (${migrationsFolder}).`;
    lastMigrationError = msg;
    const tableCount = await countPublicBaseTables().catch(() => 0);
    return {
      ok: false,
      skipped: false,
      appliedMigrations: 0,
      statementsExecuted: 0,
      tableCount,
      message: msg,
      error: msg,
    };
  }

  const migrations = readMigrationFiles({ migrationsFolder });
  const pool = createPool();
  const client = await pool.connect();

  let appliedMigrations = 0;
  let statementsExecuted = 0;

  try {
    await client.query(`SET statement_timeout = '60000'`);

    // Table de suivi directement dans le schéma "public" (aucun CREATE SCHEMA requis sur PostgreSQL 15+/18)
    await client.query(`
      CREATE TABLE IF NOT EXISTS "public"."__drizzle_migrations" (
        "id" serial PRIMARY KEY,
        "hash" text NOT NULL,
        "created_at" bigint
      )
    `);

    const appliedRes = await client.query<{ hash: string }>(
      `SELECT "hash" FROM "public"."__drizzle_migrations"`
    );
    const appliedHashes = new Set(appliedRes.rows.map((r) => r.hash));

    for (const migration of migrations) {
      if (appliedHashes.has(migration.hash)) {
        continue;
      }

      await client.query('BEGIN');
      try {
        for (let i = 0; i < migration.sql.length; i++) {
          const stmt = migration.sql[i]?.trim();
          if (!stmt) continue;

          const sp = `sp_mig_${i}`;
          await client.query(`SAVEPOINT ${sp}`);
          try {
            await client.query(stmt);
            await client.query(`RELEASE SAVEPOINT ${sp}`);
            statementsExecuted += 1;
          } catch (stmtErr: any) {
            const pgCode = String(stmtErr?.code || '');
            // 42P07 = duplicate_table, 42710 = duplicate_object (constraint/index), 42701 = duplicate_column
            if (pgCode === '42P07' || pgCode === '42710' || pgCode === '42701') {
              await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
              await client.query(`RELEASE SAVEPOINT ${sp}`);
              continue;
            }
            await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
            throw stmtErr;
          }
        }

        await client.query(
          `INSERT INTO "public"."__drizzle_migrations" ("hash", "created_at") VALUES ($1, $2)`,
          [migration.hash, migration.folderMillis]
        );
        await client.query('COMMIT');
        appliedMigrations += 1;
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      }
    }

    const tableCount = await countPublicBaseTables();
    lastMigrationError = null;
    return {
      ok: true,
      skipped: false,
      appliedMigrations,
      statementsExecuted,
      tableCount,
      message:
        appliedMigrations > 0
          ? `Schéma PostgreSQL initialisé avec succès (${tableCount} tables prêtes, ${statementsExecuted} instructions exécutées).`
          : `Schéma PostgreSQL déjà à jour (${tableCount} tables détectées).`,
      error: null,
    };
  } catch (err: any) {
    const errMsg = err?.message || 'Erreur inconnue lors de la création des tables PostgreSQL.';
    lastMigrationError = errMsg;
    const tableCount = await countPublicBaseTables().catch(() => 0);
    return {
      ok: false,
      skipped: false,
      appliedMigrations,
      statementsExecuted,
      tableCount,
      message: errMsg,
      error: errMsg,
    };
  } finally {
    client.release();
  }
}

export async function runProductionMigrations(): Promise<ProductionMigrationResult> {
  if (!migrationPromise) {
    migrationPromise = runMigrationsInternal().finally(() => {
      migrationPromise = null;
    });
  }
  return migrationPromise;
}
