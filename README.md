<p align="center"><img src="assets/logo.svg" alt="sIDP logo" width="96" /></p>

# sIDP

## Description

SimpleIDP (sIDP) is a tiny, ready-to-use Identity Provider, built on top of the [Nest.js](https://github.com/nestjs/nest) framework and PostgreSQL.

## Requirements

- Node.js 24 LTS (see `.nvmrc`). The app runs on Node 22.12+, but the test suite needs Node 24.9+.
- pnpm, in the version pinned by `packageManager` in `package.json` (run `corepack enable`, or `npm i -g corepack && corepack enable` on Node 25+).
- PostgreSQL (or Docker, see below).

## Installation

```bash
$ pnpm install
$ cp .env.example .env   # then fill in the database settings, the JWT key and the refresh secret
$ mkdir -p secrets
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out secrets/jwt-key.pem   # set JWT_PRIVATE_KEY_FILE=secrets/jwt-key.pem
```

## Running the app

```bash
# start only the database in Docker
$ pnpm run db

# create the schema
$ pnpm run migration:run

# create the first admin user (asks for the password; or set ADMIN_PASSWORD)
$ pnpm run seed:admin -- --username=admin

# development (watch mode); run the admin SPA with `pnpm --dir frontend dev`
$ pnpm run start:dev

# production
$ pnpm run build:all
$ pnpm run start:prod
```

The API is served under `/api`, the Swagger UI at `/docs`, and the admin SPA at `/`.

Security defaults:

- Public signup (`POST /api/auth/signup`) is off. Set `SIGNUP_ENABLED=true` to allow it; otherwise admins create users.
- Swagger UI is off when `NODE_ENV=production`, unless `SWAGGER_ENABLED=true`.
- If a username already exists, `seed:admin` promotes it only when the password matches. `--reset-password` takes the account over and sets the new password.
- Sign-in lockout (on top of the per-IP rate limit): 10 failures for a username from one IP lock that IP for 15 minutes. 100 failures for a username across all IPs lock it for new IPs only; IPs where the owner signed in during the last 30 days still work. An attacker therefore cannot lock the owner out of their usual network.
- Signup always answers `202` with the same message, also when the username or email is taken, so it does not reveal existing accounts. It returns no tokens: sign in afterwards.
- The `admin` role cannot be renamed or deleted, and the last admin cannot lose the role or be deleted.

## Authentication flow

- `POST /api/auth/signin` returns `{ accessToken, refreshToken }` and also sets the refresh token in the `sidp_refresh` cookie: `HttpOnly`, `SameSite=Strict`, `Secure`, `Path=/api/auth`.
- `GET /api/auth/refresh` reads the refresh token from that cookie, or from `Authorization: Bearer <refresh token>` for API clients. Every refresh rotates it: always keep the last pair you received. Replaying an older refresh token signs the user out of every device.
- `POST /api/auth/logout` (access token in the `Authorization` header) signs out the current device and clears the cookie. It answers `204`.
- `GET /api/auth/sessions` lists the caller's devices. `DELETE /api/auth/sessions/:id` signs out one of them, `DELETE /api/auth/sessions` signs out all the others.
- Usernames are case-insensitive: they are stored trimmed and lowercase, and you can sign in with any casing.
- The cookie is `Secure`, which browsers accept on `http://localhost` (Chrome, Firefox). If local development runs over plain HTTP on another host, or in Safari, set `REFRESH_COOKIE_SECURE=false`. Never do this in production.

## Verifying tokens in other services

Access tokens are signed with the asymmetric key from `JWT_PRIVATE_KEY` / `JWT_PRIVATE_KEY_FILE` (ES256 or RS256). Other services verify them with the public keys at `GET /api/.well-known/jwks.json` and must check `iss` (`JWT_ISSUER`) and `aud` (`JWT_AUDIENCE`). They cannot mint tokens. To rotate the key, replace it and restart: tokens signed with the old key stop working (at most `JWT_ACCESS_TTL` of access, users then refresh).

## Upgrading an existing installation

These notes cover the changes from PR #19, #20, #22 and #23. Read them before you deploy.

**Before the deploy**

1. Back up the database.
2. Check for usernames that differ only by case. The `CaseInsensitiveUsernames` migration stops if it finds any, and lists them:
   ```sql
   SELECT LOWER(TRIM(username)), STRING_AGG(username, ', ')
     FROM "user" GROUP BY 1 HAVING COUNT(*) > 1;
   ```
   If the query returns rows, rename or delete one account per group.
3. Update `.env` (compare with `.env.example`):
   - Remove `JWT_SECRET`. Access tokens are now signed with an asymmetric key. Create it with `mkdir -p secrets && openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out secrets/jwt-key.pem`, then set `JWT_PRIVATE_KEY_FILE=secrets/jwt-key.pem` (or put the PEM in `JWT_PRIVATE_KEY`). `secrets/` is in `.gitignore` and `.dockerignore`.
   - Keep `JWT_REFRESH_SECRET`. It must be at least 32 characters (`openssl rand -base64 48`).
   - Set `DATABASE_PASSWORD` to a strong password. It is required and has no default.
   - Set `SIGNUP_ENABLED=true` only if anyone may register. The default is `false`: admins create users.
   - Set `CORS_ORIGIN` only if a browser app on another origin calls the API. Empty now means CORS is off (it used to allow any origin).
   - Set `TRUST_PROXY` to the hop count (e.g. `1`) when the app runs behind a reverse proxy.
   - Optional: `DATABASE_MIGRATIONS_RUN=true` runs migrations at startup (docker-compose sets it). `SWAGGER_ENABLED=true` keeps Swagger on in production. `JWT_ISSUER` and `JWT_AUDIENCE` set the `iss` and `aud` claims.
4. Docker: the image name is now `ehystiv/sidp` (lowercase), the base image is `node:24-alpine`, and Postgres is published on `127.0.0.1` only.

**During the deploy**

5. Run the migrations: `pnpm run migration:run`, or start the container with `DATABASE_MIGRATIONS_RUN=true`. `DeviceSessions` replaces the old `user.refreshToken` column with the `session` table. `CaseInsensitiveUsernames` lowercases every username.

**After the deploy**

6. All users must sign in again: old tokens carry no session and no `iss`/`aud`, and old refresh tokens are gone.
7. Tell users that usernames are now lowercase. They can still type them with any casing.

**API changes for clients**

| Before | Now |
|---|---|
| `GET /api/auth/logout` | `POST /api/auth/logout`, answers `204` with no body |
| Refresh token only in the JSON body | Also in the `sidp_refresh` httpOnly cookie. Browsers no longer need to store it. |
| Access tokens signed with HS256 | ES256/RS256, verified with `GET /api/.well-known/jwks.json` and the `iss`/`aud` claims |
| One refresh token per user (a new sign-in signed out the other devices) | One session per device, revoked immediately on logout, password change or account deletion |
| `John` and `john` were different users | Usernames are case-insensitive and stored lowercase |
| `PATCH /api/users/:id` returned a TypeORM `UpdateResult` | Returns the updated user |
| Duplicate role names and other unique conflicts answered `500` | `409` |
| Malformed ids in the path answered `500` | `400` |
| `POST /api/auth/signup` always open | Off unless `SIGNUP_ENABLED=true` (`403`) |
| `POST /api/auth/signup` answered `201` with tokens, or `400` when taken | Always `202` with `{ message }` and no tokens; sign in afterwards |

## Docker

```bash
$ docker compose up --build
```

A prebuilt image for amd64 and arm64 is on Docker Hub as [`ehystiv/sidp`](https://hub.docker.com/r/ehystiv/sidp) (tags `1.0.0` and `latest`). To use it instead of building, run `docker compose pull` and then `docker compose up -d`.

The app container runs pending migrations at startup (`DATABASE_MIGRATIONS_RUN=true`).

- Signing key: docker-compose mounts `./secrets` read-only at `/app/secrets`, the container's working directory. Keep `JWT_PRIVATE_KEY_FILE=secrets/jwt-key.pem` and the same `.env` works for local runs and for Docker. The app runs as user `node` (uid 1000), so the file must be readable by that uid. Without the file the app stops at startup with `ENOENT`.
- First admin: the image has no ts-node, so run the compiled script. It asks for the password:
  ```bash
  $ docker compose exec -it app node dist/scripts/seed-admin.js --username=admin
  ```

## Test

```bash
# unit tests
$ pnpm run test

# e2e tests (need a PostgreSQL database configured in the environment)
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## Stay in touch

- Author - [Stefano Bichicchi](https://stefanobichicchi.it)

## License

sIDP is under [GNU GPLv3](LICENSE) license.
