# nodejs-express-template

A simple way to have a small running service with some reasonable good
practices and a place to have documentation and logging built-in from the
start.

It is meant to be experimental and offers only the opinions of the few
libraries chosen: Express 5, TypeScript run directly via Node type
stripping (no build step), Zod 4, pino, JWT auth, and a legacy TypeORM 1.x
database (better-sqlite3 locally, mysql elsewhere).

## Quickstart

```bash
corepack enable           # once: enables the pinned yarn@4.19.0 shim
yarn install              # native modules: argon2, better-sqlite3
cp .env.example .env      # start scripts require a .env at the repo root
yarn start:native         # run src/main.ts directly (Node >= 24)
```

- App server (default `localhost:3000`) — API routes under `/v1/*`
- Health server (default `localhost:3001`) — `GET /health` (constant `OK`; does not check the database)

`yarn typecheck` is the verification gate (strict `tsc --noEmit`).
There is no build/emit step. `yarn test` is a placeholder that exits 1.

## Docker

```bash
docker build -t nodejs-template .
docker run --rm -p 3000:3000 -p 3001:3001 --env-file .env nodejs-template
```

The image sets `NODE_ENV=development` (better-sqlite3) and binds both
servers to `0.0.0.0`. Pass `JWT_SECRET` and `JWT_REFRESH_SECRET` at
runtime. No secrets are baked into the image. The container runs with
`--rm` and no volume, so the sqlite data in `./databases` is lost on
each run.

Architecture, conventions, and gotchas live in `AGENTS.md`.

## Todo

- [x] typed requests (zod validation on body/params/query)
- [x] TypeORM legacy database with initial migration
- [ ] openapi docs (deps are installed but nothing is wired up yet)
- [ ] real authentication (login/refresh/logout are stubs — login always 401s)
- [ ] MongoDB

## Known issues

- Auth is a stub end-to-end: no server-side session store, refresh never
  verifies the presented token, logout is a no-op, and access/refresh share
  one audience with no `typ` claim.
- `UserModel` still carries `pass`; `validate()` discards zod parse results
  (transforms/defaults never reach handlers).
- `buildLegacyDbConfig()` is placeholder: hardcoded `test/test` creds, port
  5432 with a mysql driver and a sqlite path.
- Shutdown sleeps the grace period before closing servers, has no
  double-signal guard, and exits 0 even if a stop rejects; no
  `unhandledRejection` handler.
- No global error handler / 404 catch-all, no rate limiting on `/login`,
  `x-powered-by` exposed, no `LOG_LEVEL` / `trust proxy`.
- Dead code: `rbac.middleware.ts` is never applied; `zod-to-openapi` and
  `express-openapi-validator` are in deps but imported nowhere;
  `toSha256Base64` (returns hex) and `isProd` are unused.
- No tests, linter, CI, or `.nvmrc`.
