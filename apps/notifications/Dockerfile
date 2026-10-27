# syntax=docker/dockerfile:1
# pawmap-notifications (PLAN §8). Build context: the repo root.
#   docker build -f apps/notifications/Dockerfile .
# Same stages as apps/api/Dockerfile: prune, build, then a slim non-root runtime.

ARG NODE_IMAGE=node:22.22-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    TURBO_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@2.11.10 prune @pawmap/notifications --docker

FROM base AS builder
COPY --from=pruner /repo/out/json/ .
RUN pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
# Every package extends the root tsconfig, which turbo prune leaves out.
COPY --from=pruner /repo/tsconfig.base.json ./
RUN pnpm turbo run build --filter=@pawmap/notifications \
 && pnpm deploy --filter=@pawmap/notifications --prod /prod/notifications

FROM ${NODE_IMAGE} AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder --chown=node:node /prod/notifications/package.json ./
COPY --from=builder --chown=node:node /prod/notifications/node_modules ./node_modules
COPY --from=builder --chown=node:node /repo/apps/notifications/dist ./dist
USER node
# Internal /health only (fly/notifications.toml); the worker has no public HTTP API.
EXPOSE 8080
CMD ["node", "dist/main.js"]
