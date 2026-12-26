# Caniva

**Caniva** (Latin *canis* + *via*, "the way dogs meet") is a social network for dog owners. Turn on walk mode to show up on a live map, find other owners nearby so the dogs can play, and make friends.

**Live:** https://caniva.app

![The Caniva map on a phone, light theme](docs/screenshots/map-pixel7-light.png)

It is a portfolio project built to production standards: clean architecture, tests at every layer, Docker, CI/CD and continuous deployment to Fly.io. Location privacy is a hard rule of the design: coordinates are fuzzed on ingest, live only in Redis with a TTL, and other users see distance buckets, never exact distances. The project is built step by step (PLAN §9); walk mode and friends come in the next phase.

## Stack

| Layer | Choice |
|---|---|
| Monorepo | Turborepo + pnpm workspaces: `apps/web`, `apps/api`, `apps/notifications`, `packages/shared-types` |
| Web | Next.js App Router PWA (Serwist), Apollo Client, Tailwind + shadcn/ui, MapLibre GL on OpenFreeMap tiles |
| API | NestJS, GraphQL code-first (Apollo), REST + Swagger for auth and health, JWT with a rotating refresh cookie; Socket.IO for live walk positions comes later in the plan |
| Worker | NestJS + BullMQ; email through Resend (Mailpit locally) |
| Data | PostgreSQL 17 + PostGIS (TypeORM), Redis, S3-compatible storage |
| Tests | Vitest, Testcontainers, supertest, React Testing Library + MSW, Playwright |
| Infra | Docker Compose, GitHub Actions, Fly.io |

The plan, privacy rules, API contracts and testing strategy are in [docs/PLAN.md](docs/PLAN.md); architecture decisions are in [docs/adr/](docs/adr/).

## Run locally

Requires Node ≥ 22.12, pnpm via corepack (`corepack enable pnpm`) and Docker.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/notifications/.env.example apps/notifications/.env

docker compose -f docker/compose.yml up -d --wait   # Postgres+PostGIS, Redis, MinIO, Mailpit
pnpm --filter api db:migrate
pnpm turbo dev
```

- Web: http://localhost:3000
- API: http://localhost:3001 (Swagger at `/api/docs`, GraphQL Sandbox at `/graphql`)
- Mailpit, where every local email lands: http://localhost:8025

Checks:

```bash
pnpm turbo lint typecheck test build   # the full local gate
pnpm turbo test:int                    # integration tests (Testcontainers, needs Docker)
pnpm --filter web test:e2e             # Playwright against the compose `full` profile
```

The whole stack in containers: `docker compose -f docker/compose.yml --profile full up -d --build --wait`.
