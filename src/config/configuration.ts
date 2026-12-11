import { join } from 'path';
import { DataSourceOptions } from 'typeorm';
import { Role } from 'src/roles/entities/role.entity';
import { User } from 'src/users/entities/user.entity';
import { Session } from 'src/sessions/entities/session.entity';

/**
 * Parses CORS_ORIGIN. Unset or empty disables CORS (the SPA is served from
 * the same origin, and Vite proxies `/api` in development). Otherwise it is a
 * comma-separated list of allowed origins.
 */
export function parseCorsOrigin(value: string | undefined): string[] | false {
  const origins = (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return origins.length > 0 ? origins : false;
}

/**
 * Parses TRUST_PROXY into the value Express expects: a boolean, a hop count,
 * or a list of trusted addresses / subnets.
 */
export function parseTrustProxy(
  value: string | undefined,
): boolean | number | string {
  if (value === undefined || value === '' || value === 'false') return false;
  if (value === 'true') return true;
  if (/^\d+$/.test(value)) return parseInt(value, 10);
  return value;
}

/**
 * TypeORM connection options shared by the Nest app and the TypeORM CLI
 * (`src/config/data-source.ts`), so the two never drift apart.
 */
export function buildDataSourceOptions(
  env: NodeJS.ProcessEnv = process.env,
): DataSourceOptions {
  return {
    type: 'postgres',
    host: env.DATABASE_HOST,
    port: parseInt(env.DATABASE_PORT as string, 10) || 5432,
    username: env.DATABASE_USERNAME,
    password: env.DATABASE_PASSWORD,
    database: env.DATABASE_NAME,
    entities: [User, Role, Session],
    // Works both from `src` (ts-node) and from the compiled `dist` folder.
    migrations: [join(__dirname, '..', 'migrations', '*.{ts,js}')],
    synchronize: env.DATABASE_SYNCHRONIZE === 'true',
    migrationsRun: env.DATABASE_MIGRATIONS_RUN === 'true',
  };
}

export default () => ({
  app: {
    port: parseInt(process.env.PORT as string, 10) || 3000,
    host: process.env.HOST || '0.0.0.0',
    corsOrigin: parseCorsOrigin(process.env.CORS_ORIGIN),
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  },
  database: buildDataSourceOptions(process.env),
  jwt: {
    secret: process.env.JWT_SECRET,
    refresh_secret: process.env.JWT_REFRESH_SECRET,
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL || '7d',
  },
});
