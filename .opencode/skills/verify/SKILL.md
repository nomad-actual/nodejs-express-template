---
name: verify
description: End-to-end verification for this repo — typecheck, tests (if any), boot the service, hit the endpoints (including an authed check with a short-lived minted token), and confirm graceful shutdown. Use after code changes and before committing.
---

# Verify

Run the steps in order. Stop and report at the first failure. Run everything from the repo root.

## 1. Typecheck (build gate)

This repo has no build/emit step — the gate is strict TypeScript:

```bash
npm run typecheck
```

Must exit 0 with no output.

## 2. Tests (if any)

Read the `test` script in `package.json`. If it is the npm placeholder (`echo "Error: no test specified" && exit 1`), skip this step. Otherwise run `npm test` — it must pass.

## 3. Boot, endpoints, shutdown

Run this script (it cleans up after itself, including on failure):

```bash
mkdir -p /tmp/opencode
LOG=/tmp/opencode/verify.log

node --env-file=.env src/main.ts > "$LOG" 2>&1 &
PID=$!
trap 'kill "$PID" 2>/dev/null || true' EXIT

fail() { echo "VERIFY FAILED: $1"; grep -E '"level":(40|50)' "$LOG" | tail -5; exit 1; }

# boot: wait for health (up to 20s)
for i in $(seq 1 40); do
  curl -sf -o /dev/null localhost:3001/health && break
  kill -0 "$PID" 2>/dev/null || fail "server exited during boot"
  sleep 0.5
done
curl -sf -o /dev/null localhost:3001/health || fail "health endpoint never came up"

code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

# endpoints
[ "$(code localhost:3001/health)" = 200 ] || fail "health != 200"
[ "$(code localhost:3000/v1/users/hello)" = 401 ] || fail "users/hello without token != 401"
[ "$(code -X POST localhost:3000/v1/auth/login -H 'Content-Type: application/json' -d '{"username":"a","pass":"b","deviceId":"c"}')" = 401 ] || fail "login (valid body) != 401"
[ "$(code -X POST localhost:3000/v1/auth/login -H 'Content-Type: application/json' -d '{"username":"a"}')" = 400 ] || fail "login (missing fields) != 400"

# authed checks: mint a 30s token in-process (secret never printed)
node --input-type=module --env-file=.env -e '
import jwt from "jsonwebtoken";
process.stdout.write(jwt.sign({ userId: "verify", role: "user" }, process.env.JWT_SECRET, { algorithm: "HS384", expiresIn: "30s", audience: process.env.JWT_AUDIENCE }));
' > /tmp/opencode/verify-token
[ -s /tmp/opencode/verify-token ] || fail "could not mint verification token"
[ "$(code -H "Authorization: Bearer $(cat /tmp/opencode/verify-token)" localhost:3000/v1/users/hello)" = 200 ] || fail "users/hello with valid token != 200"
[ "$(code -H "Authorization: Bearer $(cat /tmp/opencode/verify-token)" localhost:3000/v1/users/123)" = 404 ] || fail "users/:id with valid token != 404"

# startup log sanity
grep -q 'Application HTTP Server Started' "$LOG" || fail "app server start line missing"
grep -q 'Test write to db successful' "$LOG" || fail "db test write missing from log"
[ "$(grep -c '"level":50' "$LOG")" = 0 ] || fail "error-level lines in startup log"

# graceful shutdown
kill -TERM "$PID"
for i in $(seq 1 30); do
  kill -0 "$PID" 2>/dev/null || break
  sleep 0.5
done
if kill -0 "$PID" 2>/dev/null; then
  echo "VERIFY FAILED: server did not exit after SIGTERM"; kill -9 "$PID"; exit 1
fi
grep -q 'Shutdown commencing' "$LOG" || fail "graceful shutdown lines missing"

: > /tmp/opencode/verify-token
echo "VERIFY PASSED"
```

Expected results:

| Check | Expected |
|---|---|
| `GET :3001/health` | 200 |
| `GET :3000/v1/users/hello`, no token | 401 |
| `POST :3000/v1/auth/login`, valid body | 401 (auth is a stub — this is correct) |
| `POST :3000/v1/auth/login`, missing fields | 400 (zod) |
| `GET :3000/v1/users/hello`, valid `Bearer` | 200 |
| `GET :3000/v1/users/:id`, valid `Bearer` | 404 |
| startup log | `Application HTTP Server Started` + `Test write to db successful`, no error-level lines |
| after SIGTERM | process exits (grace period + close), `Shutdown commencing` in log |

Notes:

- The verification token is minted in-process via `--env-file=.env` and written to a temp file; the JWT secret is never printed.
- If the log shows `EADDRINUSE`, ports 3000/3001 are taken by something else — report it, do not kill unknown processes.
- The log stays at `/tmp/opencode/verify.log` for inspection after the run.
