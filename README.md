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
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out jwt-key.pem   # set JWT_PRIVATE_KEY_FILE=jwt-key.pem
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
- After 10 failed sign-ins in 15 minutes, a username is locked for the rest of that window (on top of the per-IP limit).
- The `admin` role cannot be renamed or deleted, and the last admin cannot lose the role or be deleted.

## Verifying tokens in other services

Access tokens are signed with the asymmetric key from `JWT_PRIVATE_KEY` / `JWT_PRIVATE_KEY_FILE` (ES256 or RS256). Other services verify them with the public keys at `GET /api/.well-known/jwks.json` and must check `iss` (`JWT_ISSUER`) and `aud` (`JWT_AUDIENCE`). They cannot mint tokens. To rotate the key, replace it and restart: tokens signed with the old key stop working (at most `JWT_ACCESS_TTL` of access, users then refresh).

## Docker

```bash
$ docker compose up --build
```

The app container runs pending migrations at startup (`DATABASE_MIGRATIONS_RUN=true`).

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
