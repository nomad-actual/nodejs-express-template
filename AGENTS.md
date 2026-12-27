# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project Overview

Small Express 5 + TypeScript service template (ESM, `"type": "module"`) with logging, validation, JWT auth, and a legacy TypeORM database built in. It runs two independent HTTP servers:

- **App server** (default `localhost:3000`) — API routes under `/v1/*`
- **Health server** (default `localhost:3001`) — `GET /health`

Stack: Express 5, TypeORM 1.x, Zod 4, pino / pino-http, jsonwebtoken, argon2, better-sqlite3 (local) / mysql (non-local).

## Commands

```bash
yarn install             # install dependencies (native modules: argon2, better-sqlite3)
yarn start:native        # dev: run TypeScript directly via Node type stripping
yarn typecheck           # strict TypeScript check (tsc --noEmit), no emit
```

Package manager is Yarn 4.19.0 (pinned via `packageManager` in `package.json`, managed by corepack). `.yarnrc.yml` is copied from vitrine: `enableScripts: false`, `nodeLinker: node-modules`, `npmMinimalAgeGate: 1`. Native modules load from prebuilds shipped in their tarballs, so disabled install scripts do not break them.

There is **no build/emit step** — the service runs TS source directly. `dist/` is not produced.

Both start scripts require a `.env` file in the repo root (passed via `--env-file=.env`). Copy `.env.example` to `.env` to create one.

There is **no test framework and no linter configured**. To verify changes:

1. `yarn typecheck` must pass clean (strict TypeScript).
2. Start the server and check endpoints:
   - `curl localhost:3001/health` → `200 OK`
   - `curl localhost:3000/v1/users/hello` → `401` (auth middleware runs; no valid token)
   - `curl -X POST localhost:3000/v1/auth/login -H 'Content-Type: application/json' -d '{"username":"a","pass":"b","deviceId":"c"}'` → `401` (login always rejects until real auth is hooked up)
   - Omitting a required field in the login body → `400` with zod issues

## Architecture

- `src/main.ts` — entrypoint. Starts DB, health server, app server; handles SIGINT/SIGTERM graceful shutdown. Imports `reflect-metadata` (required before any TypeORM usage).
- `src/server/app.server.ts` — app express instance, JSON parsing, pino-http request logging, route registration.
- `src/server/health.server.ts` — separate express instance for `/health` (constant OK, does not check the DB).
- `src/routes/` — route files (`auth.routes.ts`, `user.routes.ts`) + shared zod schemas/types in `src/routes/types.ts`.
- `src/server/middleware/` — `auth.middleware.ts` (JWT HS384 verify, hydrates `req.context`), `rbac.middleware.ts` (role scoring; **not applied to any route yet**), `validation.middleware.ts` (zod parse of body/params/query).
- `src/server/db/` — `database.ts` (start/stop/testWrite), `legacy/legacy.db.ts` (DataSource singleton), `legacy/entities/` (TypeORM entities), `legacy/migrations/` (initial schema migration), `db.logger.ts` (pino adapter implementing TypeORM's `Logger`).
- `src/utils/` — `config.ts` (all env access goes through `loadConfig()`), `logger.ts` (pino instance with auth-header redaction), `httpLogger.ts`, `system.utils.ts` (argon2 password hashing, etc.).
- `src/types/express/index.d.ts` — extends `Express.Request` with `context` (userId, role).

### Configuration

All config comes from environment variables via `loadConfig()` in `src/utils/config.ts` (the only other `process.env` read is the unused `isProd()` helper in `system.utils.ts`). Variables: `APP_SERVER_HOST/PORT`, `HEALTH_SERVER_HOST/PORT`, `GRACEFUL_SHUTDOWN_MS`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_AUDIENCE`. Legacy DB connection values are currently hardcoded in `buildLegacyDbConfig()` (`./databases/lol-legacy.sqlite` locally).

`isLocal()` (NODE_ENV of `development` or `local`) selects the `better-sqlite3` driver; anything else uses `mysql`. Anything non-local (e.g. unset `NODE_ENV`) tries `mysql` with the placeholder creds in `buildLegacyDbConfig()` and fails startup — keep `NODE_ENV=development` locally.

## Conventions & Gotchas

- **ESM imports**: relative imports must end in `.ts` (e.g. `import { x } from './foo.ts'`) — required so Node can execute the file directly via type stripping. Enforced by `module: nodenext` + `allowImportingTsExtensions`; `rewriteRelativeImportExtensions` rewrites them to `.js` if you ever emit.
- **Zod**: import from the `zod/v4` subpath, not bare `zod` (project convention).
- **TypeORM 1.x**: the sqlite driver name is `better-sqlite3` (the old `sqlite`/sqlite3 driver was removed in 1.0). `synchronize` is `false`; schema changes require migrations.
- **Strict tsconfig**: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitOverride`. Use `!` definite assignment on entity fields.
- **No decorators**: TypeORM entities use `EntitySchema` (see `src/server/db/legacy/entities/User.entity.ts`) because Node's type stripping/transform modes do not support legacy decorators. Keep `reflect-metadata` imported at startup (TypeORM internals still use it).
- **Logging**: use the shared pino logger (`src/utils/logger.ts`); never `console.log` in server code. Auth headers are redacted automatically.
- **Logging errors**: pass errors as `{ err: e }` — pino's `stdSerializers.err` only applies to the `err` key; `{ error: e }` logs an object with no message/stack.
- **Route order**: register static routes before parameterized ones (`/:id` shadows anything registered after it — see `user.routes.ts`).
- **Validation**: `validate()` discards zod parse output, so `.transform()`/`.default()` never reach handlers — keep schemas pure validation until that is fixed.
- **Auth is a stub**: login/refresh/logout return fixed responses (login always 401, logout 204) — `user`/`session` are `null` placeholders. Real auth is a README todo, not a bug to fix.
- **`.env` is gitignored and contains secrets** — never read, print, or commit it. `.env.example` lists the variables.
- **Native modules**: `argon2` and `better-sqlite3` load from prebuilds shipped in their tarballs; install scripts are disabled via `.yarnrc.yml`, so no native build runs. If `node -v` changes and no prebuild matches, reinstall with `yarn install`.
- **`databases/` is gitignored** local sqlite data. **`dist/`** is a stale artifact of the removed build step — nothing emits to it anymore; it is safe to delete.

## Database Bootstrapping

`synchronize` is `false`; the schema is created by the initial migration in `src/server/db/legacy/migrations/` (`migrationsRun: true` applies pending migrations on `initialize()`). A fresh clone has no `databases/` directory — `startDbs()` creates it locally before opening the sqlite file. `testWrite()` runs its check inside a transaction and rolls back, so it does not grow the table.

To change the schema: add a migration file to `src/server/db/legacy/migrations/` (timestamped name, `MigrationInterface` with `up`/`down`) and register the class in the `migrations: []` array in `src/server/db/legacy/legacy.db.ts` — unregistered migrations never run.

## Version Notes (as of 2026-08)

- **Node >= 24 is the minimum** (`engines.node` in `package.json`) — do not lower it. Run as close to TypeScript native as possible: prefer code Node executes directly via type stripping (`yarn start:native`) over transpile runtimes (no tsx/ts-node), and avoid TS features that need more than type stripping (enums, namespaces, parameter properties) unless unavoidable.
- TypeScript 7.x (native compiler) is the typechecker; `yarn typecheck` is `tsc --noEmit`. There is no transpile/emit step.
- `typeorm@1.1.4` declares a `better-sqlite3@^12 || ^13` peer dependency. The project uses `better-sqlite3@^13`.
- Express 5: async route errors propagate to the error handler automatically (no per-route try/catch needed for async handlers).
