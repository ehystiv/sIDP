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
$ cp .env.example .env   # then fill in the database settings and the two JWT secrets
```

## Running the app

```bash
# start only the database in Docker
$ pnpm run db

# create the schema
$ pnpm run migration:run

# create the first admin user
$ pnpm run seed:admin -- --username=admin --password='Str0ng!Pass'

# development (watch mode); run the admin SPA with `pnpm --dir frontend dev`
$ pnpm run start:dev

# production
$ pnpm run build:all
$ pnpm run start:prod
```

The API is served under `/api`, the Swagger UI at `/docs`, and the admin SPA at `/`.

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
