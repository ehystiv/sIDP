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
 * Swagger UI is on by default, except in production, where it would publish
 * the full API map to anyone. SWAGGER_ENABLED=true|false overrides both.
 */
export function parseSwaggerEnabled(
  value: string | undefined,
  nodeEnv: string | undefined,
): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return nodeEnv !== 'production';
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
    signupEnabled: process.env.SIGNUP_ENABLED === 'true',
    swaggerEnabled: parseSwaggerEnabled(
      process.env.SWAGGER_ENABLED,
      process.env.NODE_ENV,
    ),
  },
  database: buildDataSourceOptions(process.env),
  jwt: {
    // PEM of the key that signs access tokens (or a path to it).
    privateKey: process.env.JWT_PRIVATE_KEY || undefined,
    privateKeyFile: process.env.JWT_PRIVATE_KEY_FILE || undefined,
    issuer: process.env.JWT_ISSUER || 'sidp',
    audience: process.env.JWT_AUDIENCE || 'sidp',
    refresh_secret: process.env.JWT_REFRESH_SECRET,
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL || '7d',
    // The refresh token cookie is `Secure` unless explicitly turned off
    // (browsers still accept Secure cookies on http://localhost).
    refreshCookieSecure: process.env.REFRESH_COOKIE_SECURE !== 'false',
  },
});
