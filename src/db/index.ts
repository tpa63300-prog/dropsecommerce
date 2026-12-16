import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function buildPoolConfig(): PoolConfig {
  const uri = (process.env.POSTGRESQL_ADDON_URI || process.env.DATABASE_URL || '').trim();
  const isCleverCloud = Boolean((process.env.POSTGRESQL_ADDON_URI || '').trim());
  const defaultPoolMax = isCleverCloud ? 4 : 15;
  const parsedPoolMax = Number(process.env.PG_POOL_MAX);
  const maxConnections = Number.isFinite(parsedPoolMax) && parsedPoolMax > 0 ? parsedPoolMax : defaultPoolMax;
  const baseConfig: PoolConfig = {
    max: maxConnections,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 25000,
    statement_timeout: 25000,
  };

  if (uri) {
    let useSsl = false;
    try {
      const parsed = new URL(uri);
      const sslMode = (
        parsed.searchParams.get('sslmode') ||
        process.env.PGSSLMODE ||
        ''
      ).toLowerCase();
      const isLocalHost =
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '::1';
      if (sslMode === 'disable') {
        useSsl = false;
      } else if (sslMode || !isLocalHost) {
        useSsl = true;
      }
    } catch {
      useSsl = process.env.PGSSLMODE !== 'disable';
    }
    return {
      ...baseConfig,
      connectionString: uri,
      ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    };
  }

  return {
    ...baseConfig,
    host: process.env.SQL_HOST,
    port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
  };
}

export function getDatabaseConnectionSummary(): {
  provider: 'clever_cloud' | 'database_url' | 'cloud_sql';
  host: string;
  database: string;
} {
  const uri = (process.env.POSTGRESQL_ADDON_URI || process.env.DATABASE_URL || '').trim();
  if (uri) {
    try {
      const parsed = new URL(uri);
      return {
        provider: process.env.POSTGRESQL_ADDON_URI ? 'clever_cloud' : 'database_url',
        host: parsed.hostname || 'postgresql',
        database: parsed.pathname.replace(/^\//, '') || 'postgres',
      };
    } catch {
      return {
        provider: process.env.POSTGRESQL_ADDON_URI ? 'clever_cloud' : 'database_url',
        host: 'postgresql',
        database: 'postgres',
      };
    }
  }
  return {
    provider: 'cloud_sql',
    host: process.env.SQL_HOST || 'cloud-sql',
    database: process.env.SQL_DB_NAME || 'postgres',
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
