# syntax=docker/dockerfile:1
# pawmap-web (PLAN §8, ADR 0003). Build context: the repo root.
#   docker build -f apps/web/Dockerfile --build-arg API_INTERNAL_URL=http://api:3001 .
# Next's standalone output already traces the server's dependencies, so the runtime gets
# only that bundle plus the static assets, and runs as a non-root user.

ARG NODE_IMAGE=node:22.22-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    TURBO_TELEMETRY_DISABLED=1 \
    NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@2.11.10 prune @pawmap/web --docker

FROM base AS builder
COPY --from=pruner /repo/out/json/ .
RUN pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
# Every package extends the root tsconfig, which turbo prune leaves out.
COPY --from=pruner /repo/tsconfig.base.json ./
# Rewrites are compiled into the build, so the API origin is a build arg, not a runtime secret.
ARG API_INTERNAL_URL
RUN test -n "$API_INTERNAL_URL" || (echo "API_INTERNAL_URL build arg is required" >&2 && exit 1)
RUN pnpm turbo run build --filter=@pawmap/web

FROM ${NODE_IMAGE} AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=builder --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
# The standalone server serves `public/` but does not copy it (demo avatars, from step 6a).
COPY --from=builder --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
