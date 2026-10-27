# syntax=docker/dockerfile:1
# pawmap-api (PLAN §8). Build context: the repo root.
#   docker build -f apps/api/Dockerfile .
# Stages: prune the monorepo to the API's dependency graph, build it, then copy only
# production dependencies and `dist/` into a slim runtime that runs as a non-root user.

ARG NODE_IMAGE=node:22.22-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    TURBO_TELEMETRY_DISABLED=1
# pnpm comes from corepack at the version pinned in package.json (`packageManager`).
RUN corepack enable
WORKDIR /repo

FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@2.11.10 prune @pawmap/api --docker

FROM base AS builder
# Manifests first, so the dependency layer is cached until a package.json or the lockfile changes.
COPY --from=pruner /repo/out/json/ .
RUN pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
# Every package extends the root tsconfig, which turbo prune leaves out.
COPY --from=pruner /repo/tsconfig.base.json ./
RUN pnpm turbo run build --filter=@pawmap/api \
 && pnpm deploy --filter=@pawmap/api --prod /prod/api

FROM ${NODE_IMAGE} AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder --chown=node:node /prod/api/package.json ./
COPY --from=builder --chown=node:node /prod/api/node_modules ./node_modules
# `pnpm deploy` honours .gitignore, which excludes dist/, so the build output is copied explicitly.
COPY --from=builder --chown=node:node /repo/apps/api/dist ./dist
USER node
EXPOSE 3001
# fly/api.toml's release_command runs the migrations from this image before machines update.
CMD ["node", "dist/main.js"]
