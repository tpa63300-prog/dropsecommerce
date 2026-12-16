import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const addonUri = (process.env.POSTGRESQL_ADDON_URI || process.env.DATABASE_URL || '').trim();

let dbCredentials:
  | {
      host: string;
      port?: number;
      user: string;
      password: string;
      database: string;
      ssl: boolean | { rejectUnauthorized: boolean };
    };

if (addonUri) {
  const parsed = new URL(addonUri);
  const isLocalHost =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '::1';
  const sslMode = (parsed.searchParams.get('sslmode') || process.env.PGSSLMODE || '').toLowerCase();
  const useSsl = sslMode === 'disable' ? false : Boolean(sslMode || !isLocalHost);
  dbCredentials = {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 5432,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ''),
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  };
} else {
  const sqlHost = process.env.SQL_HOST;
  const sqlDbName = process.env.SQL_DB_NAME;
  const user = process.env.SQL_ADMIN_USER;
  const password = process.env.SQL_ADMIN_PASSWORD;

  if (!sqlHost) {
    throw new Error('SQL_HOST (ou POSTGRESQL_ADDON_URI) must be set in environment variables.');
  }
  if (!sqlDbName) {
    throw new Error('SQL_DB_NAME (ou POSTGRESQL_ADDON_URI) must be set in environment variables.');
  }
  if (!user) {
    throw new Error('SQL_ADMIN_USER (ou POSTGRESQL_ADDON_URI) must be set in environment variables.');
  }
  if (!password) {
    throw new Error('SQL_ADMIN_PASSWORD (ou POSTGRESQL_ADDON_URI) must be set in environment variables.');
  }

  dbCredentials = {
    host: sqlHost,
    user,
    password,
    database: sqlDbName,
    ssl: false,
  };
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials,
  verbose: true,
});
