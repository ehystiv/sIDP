# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

sIDP (SimpleIDP) is a tiny, ready-to-use Identity Provider built on NestJS, backed by PostgreSQL via TypeORM.

## Commands

Package manager: pnpm is recommended (pnpm-lock.yaml is checked in), though npm/yarn also work.

- `pnpm run start:dev` — run the app in watch mode (most common during development)
- `pnpm run build` — compile via `nest build`
- `pnpm run lint` — eslint with `--fix` over `src`, `apps`, `libs`, `test`
- `pnpm run format` — prettier `--write` over `src/**/*.ts` and `test/**/*.ts`
- `pnpm run test` — unit tests (Jest, rootDir `src`, matches `*.spec.ts`). Needs Node 24.9+: NestJS 12 packages are ESM-only and the test scripts run Jest with `--experimental-vm-modules` so it can `require()` them.
- `pnpm run test:watch` — unit tests in watch mode
- `pnpm run test:cov` — unit tests with coverage
- `pnpm run test:e2e` — e2e tests using `test/jest-e2e.json` config
- Run a single unit test file: `pnpm run test src/path/to/file.spec.ts`
- Run a single e2e test file: `pnpm run test:e2e test/path/to/file.e2e-spec.ts`
- `pnpm run migration:run` / `migration:generate src/migrations/<Name>` / `migration:revert` — TypeORM CLI via ts-node, using `src/config/data-source.ts`. Set `DATABASE_MIGRATIONS_RUN=true` to run pending migrations at app startup (docker-compose does this, since the production image has no ts-node).
- `pnpm run seed:admin -- --username=<u> [--name=<n>] [--reset-password]` — standalone script (`src/scripts/seed-admin.ts`) that bootstraps the first admin: creates the `admin` role if missing, creates the user if missing, and assigns the role. The password comes from `ADMIN_PASSWORD` or an interactive prompt (`--password=` still works but warns). An existing user is promoted only if the given password matches its hash (signup may be public, so someone else could own that username); `--reset-password` overrides by resetting the password. Idempotent — safe to re-run. This is the only way to bootstrap an admin since all `roles`/`users` write endpoints are guarded behind an existing admin.

The app requires a running PostgreSQL instance and a `.env` file (see `.env.example`). A root `docker-compose.yml` is available to spin up app + Postgres together.

A Vue 3 + Vite admin SPA lives in `frontend/` (separate `package.json`, not a pnpm workspace member). `pnpm run build:all` builds the frontend then the backend; `pnpm run build:frontend` builds only the SPA into `frontend/dist`, which the backend serves at `/` in production via `@nestjs/serve-static`. During `start:dev`, run the SPA separately with `pnpm --dir frontend dev` (Vite proxies `/api` to `http://localhost:3000`, see `frontend/vite.config.ts`).

## Architecture

Standard NestJS module layout under `src/`, each feature as a module with controller/service/dto:

- **`config/configuration.ts`** — single source of typed config (`app`, `database`, `jwt` namespaces) loaded via `@nestjs/config` from environment variables; read elsewhere with `ConfigService.get('namespace.key')`. `buildDataSourceOptions()` there is shared by the app and the TypeORM CLI (`config/data-source.ts`). Env vars are validated with Joi in `app.module.ts`.
- **`app.module.ts`** — wires `ConfigModule` (global) and `TypeOrmModule.forRootAsync` (Postgres connection built from `ConfigService`), then imports `UsersModule`, `AuthModule`, `HealthModule`, `RolesModule`, and `ServeStaticModule` (serves `frontend/dist` at `/`, excluding `/api*` and `/docs*`).
- **`app.setup.ts`** — `configureApp(app)` applies the global HTTP setup (request id, helmet, CORS, `api` prefix, `ValidationPipe`, `AllExceptionsFilter`, logging + serializer interceptors). Both `main.ts` and the e2e tests call it, so tests run the same pipeline as production. Every controller is mounted under `/api/...`; Swagger UI is at `/docs` (set up in `main.ts`).
- **`common/filters/all-exceptions.filter.ts`** — uniform error body; maps Postgres unique violations (`23505`) to 409.
- **`users/`** — `User` TypeORM entity (uuid pk, unique `username`, hashed `password`, soft-delete via `deletedAt`, many-to-many `roles`). `UsersService` is the only place that touches the `User` repository (create/find/update/soft-delete/hard-delete; `findOneWithRoles` loads the `roles` relation for the `RolesGuard`). `UsersController` exposes REST endpoints under `/api/users`, all behind `AccessTokenGuard`: `GET /` is admin-only, `GET /:id` is self or admin, write/delete routes are restricted to the caller's own account (`req.user.sub === id`). `AdminUsersController` (`/api/admin/users`) holds the admin-only writes. `UsersService.register()` is the one place that checks username/email uniqueness (soft-deleted users included) and hashes the password. Route ids are validated with `ParseUUIDPipe`.
- **`auth/`** — implements signup/signin/refresh/logout against `UsersService`:
  - `AuthService` hashes passwords with `argon2` and issues an access token (15m), signed with an asymmetric key (ES256/RS256, `SigningKeysService` in `auth/signing-keys.service.ts`, from `JWT_PRIVATE_KEY` or `JWT_PRIVATE_KEY_FILE`, with `iss`/`aud`/`kid`), and a refresh token (7d) signed with the HMAC `jwt.refresh_secret`. `JwksController` publishes the public key at `GET /api/.well-known/jwks.json`; `AccessTokenStrategy` pins the algorithm, issuer and audience. Every sign-in opens a row in the `session` table (`sessions/`, one per device); both tokens carry its id as `sid`. `SessionsService` stores a SHA-256 of the current refresh token, rotates it on refresh, and revokes all of a user's sessions when an older token is replayed (reuse detection; the token replaced in the last 30s is only refused, for concurrent tabs). `AccessTokenStrategy` checks the session in the DB on every request, so logout, password change/reset and account deletion take effect immediately. `GET/DELETE /api/auth/sessions[/:id]` let users see and sign out devices. The refresh token is also set in the httpOnly `sidp_refresh` cookie (`auth/refresh-cookie.ts`, path `/api/auth`, SameSite=Strict); `RefreshTokenStrategy` reads the cookie first, then the Bearer header. Logout is `POST /api/auth/logout` (204). Usernames are normalized with `normalizeUsername()` (trim + lowercase) in DTOs and `UsersService`, and a DB check constraint enforces lowercase.
  - Two Passport strategies: `AccessTokenStrategy` (`'jwt'`) validates the access token; `RefreshTokenStrategy` (`'jwt-refresh'`) validates the refresh token and also attaches the raw refresh token from the `Authorization` header onto the validated payload (needed to compare against the stored hash).
  - `AccessTokenGuard` / `RefreshTokenGuard` in `common/guards/` are thin `AuthGuard()` wrappers around those two strategies — use these (not raw `AuthGuard('jwt')`) when protecting routes.
  - `IDPRequest` (in `auth/idp-request.interface.ts`) is the typed `Request` shape (`req.user`) to use in controllers after either guard runs.
- **`roles/`** — custom, runtime-modifiable roles (not a fixed enum). `Role` entity (uuid pk, unique `name`, nullable `description`) in a many-to-many with `User`. `RolesService` does role CRUD plus `assignToUser`/`removeFromUser`. `RolesController` (`/api/roles`) and `UserRolesController` (`/api/users/:userId/roles/:roleId`) are both gated by `AccessTokenGuard` + `RolesGuard` + `@Roles('admin')`.
- **`common/guards/roles.guard.ts`** + **`common/decorators/roles.decorator.ts`** — `RolesGuard` reads required role names set via `@Roles(...)` and re-fetches the caller's roles from the database on every request (via `UsersService.findOneWithRoles`), not from the JWT payload, so role changes take effect immediately without waiting for token refresh.
- **Security switches** — `SIGNUP_ENABLED` (default false, enforced by `common/guards/signup-enabled.guard.ts`), `SWAGGER_ENABLED` (default: on unless `NODE_ENV=production`). `auth/login-attempts.service.ts` (in memory) locks a username for one IP after 10 failures in 15 minutes, and for unknown IPs after 100 failures across IPs; IPs with a successful sign-in in the last 30 days stay allowed. `POST /api/auth/signup` always answers 202 with the same body and no tokens, also when the username/email is taken (same argon2 work on both paths), so it cannot enumerate accounts; e2e tests use `test/helpers.ts` `signupAndSignIn()`. The `admin` role name lives in `roles/admin-role.ts`; `RolesService`/`UsersService` refuse to rename or delete it and to remove the last admin.
- **`health/`** — `GET /api/health` (public, no guard) via `@nestjs/terminus`, pings the Postgres connection.
- Auth endpoints (`POST /api/auth/signup`, `POST /api/auth/signin`, `GET /api/auth/refresh`, `POST /api/auth/logout`) and the other REST endpoints above follow standard Nest DTO validation via classes in each module's `dto/` folder, enforced by a global `ValidationPipe` registered in `main.ts`.

## Conventions

- ESLint extends `@typescript-eslint/recommended` + `prettier/recommended`; `explicit-function-return-type`, `explicit-module-boundary-types`, `no-explicit-any`, and `interface-name-prefix` rules are all turned off.
- Prettier: single quotes, trailing commas everywhere (`.prettierrc`).
- Imports across modules use the `src/...` absolute-style path (e.g. `import { UsersService } from 'src/users/users.service'`) rather than relative `../../`.
