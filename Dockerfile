# syntax=docker/dockerfile:1

# No build step: Node >= 24 runs the TypeScript source directly via
# type stripping. The builder stage only installs dependencies.
# Yarn 4 (pinned via packageManager) with enableScripts: false from
# .yarnrc.yml: native modules (argon2, better-sqlite3) load from
# prebuilds shipped in their tarballs, so no build tools are needed.

FROM node:24-bookworm-slim AS builder

WORKDIR /app

RUN corepack enable && corepack prepare yarn@4.19.0 --activate

COPY package.json yarn.lock .yarnrc.yml ./

# Install against the committed lockfile. DevDependencies are
# type-only (@types/*), so installing all dependencies is harmless.
RUN yarn install --immutable

FROM node:24-bookworm-slim

WORKDIR /app

# NODE_ENV=development selects the better-sqlite3 driver and the local
# sqlite file (./databases/lol-legacy.sqlite). Any other value selects
# the mysql driver with placeholder credentials, which fails startup.
# Bind both servers to all interfaces so they are reachable outside
# the container. Do not bake secrets into the image: pass JWT_SECRET
# and JWT_REFRESH_SECRET at runtime (docker run -e / --env-file).
ENV NODE_ENV=development \
    APP_SERVER_HOST=0.0.0.0 \
    HEALTH_SERVER_HOST=0.0.0.0

COPY --from=builder /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src

# The sqlite database directory must be writable by the non-root
# user; startDbs() creates it, but only if /app allows it.
RUN mkdir -p /app/databases && chown -R node:node /app

USER node

EXPOSE 3000 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + (process.env.HEALTH_SERVER_PORT || 3001) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# --env-file-if-exists lets a mounted .env override the environment,
# while still starting when only -e / --env-file variables are given.
CMD ["node", "--env-file-if-exists=.env", "src/main.ts"]
