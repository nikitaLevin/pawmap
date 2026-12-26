# CLAUDE.md

Guidance for AI assistants and contributors working in this repository.

## Project

**Caniva** (renamed from pawmap on 2026-12-26) is a social network for dog owners. An owner turns on *walk mode* to show up on a live map, finds other owners nearby so the dogs can play, and makes friends. It is a portfolio project built to production standards: clean architecture, tests at every layer, Docker, CI/CD and continuous deployment to Fly.io.

**The source of truth is [docs/PLAN.md](docs/PLAN.md)**: scope, privacy rules, architecture, DB schema, GraphQL/REST/WebSocket contracts, implementation order, and testing & CI. Read the relevant section before changing anything. Infrastructure, package, database and storage identifiers keep the `pawmap` name on purpose (PLAN §8, "Naming"); only user-facing text says Caniva. Architecture decisions live in [docs/adr/](docs/adr/):

| ADR | Decision | Status |
|---|---|---|
| 0001 | Drizzle | Superseded by 0002 |
| 0002 | TypeORM | Accepted |
| 0003 | Next.js App Router PWA | Accepted |
| 0004 | Own Redis throttler storage and zod → OpenAPI until Nest 12 support | Accepted (interim) |

MVP features: auth (with email verification and password reset), owner and dog profiles, friend requests (also from map markers), walk mode with a live map, 1:1 messages between friends, block and report, a minimal admin API for reports, GDPR export and account deletion.

## Non-negotiable rules

- **Location privacy (PLAN §1.2).**
  - True coordinates are fuzzed on ingest and **never** stored or logged.
  - Positions live only in Redis with a TTL, and there is no location history.
  - Clients see distance buckets, never exact distances.
  - Every change near walk mode needs the privacy tests to pass.
- **Verified email gates every social feature (PLAN §1.5).**
  - Every new **REST route, GraphQL query or mutation, and Socket.IO handler** gets `@RequireVerifiedEmail()`, unless it only touches the user's own profile or dogs, or GDPR rights.
  - Exceptions go in `apps/api/src/common/auth/verification-exempt.ts`.
  - The coverage test (PLAN §10.3) fails otherwise. Do not weaken that test.
  - Field resolvers on `Me` and `Dog` must not expose other users' data.
- **Blocks apply everywhere, in both directions.** Use `RelationshipPolicy`; never re-implement block or friendship checks.
- **Admin routes** use `@Roles('admin')`, which reads the role from the DB and returns 404 to non-admins. There is no API that grants roles.
- **Photos** go through the sharp pipeline, which re-encodes them and strips EXIF.
- **Entities never leave the persistence layer.** GraphQL models and REST DTOs are separate classes.

## Stack

Next.js 16 differs from older versions; before changing `apps/web`, follow @apps/web/AGENTS.md (it points to the docs bundled with the installed `next`).

| Layer | Choice |
|---|---|
| Monorepo | **Turborepo + pnpm workspaces**: `apps/web`, `apps/api`, `apps/notifications`, `packages/shared-types` |
| Web | **Next.js App Router** (TypeScript) PWA with **Serwist**. Apollo Client + graphql-codegen, react-hook-form + zod, Tailwind + shadcn/ui (design tokens as CSS variables, light and dark themes). MapLibre GL is client-only (`next/dynamic`, `ssr: false`) with OpenFreeMap tiles. Next.js rewrites proxy `/graphql` and `/api/v1/*` to the API. |
| API | **NestJS + TypeORM** (PostgreSQL 17 + PostGIS) + **JWT** (passport-jwt, rotating refresh cookie). **GraphQL code-first (Apollo)** is the main client API. **REST + Swagger** only for auth, uploads, health, GDPR export and admin. **Socket.IO** (Redis adapter) for walk positions and pushes. |
| Worker | `apps/notifications`: a NestJS application context consuming **BullMQ** jobs from Redis; sends email through `MailerPort` (Mailpit locally, Resend in production). Web Push comes later. |
| Shared | `packages/shared-types`: zod schemas, constants, enums, Socket.IO event maps, BullMQ job names and payload schemas |
| Data stores | PostgreSQL + PostGIS; Redis (GEO, TTL keys, pub/sub, BullMQ; `noeviction`); S3-compatible storage (MinIO locally, Tigris in production) |
| Tests | Vitest (+ `unplugin-swc` for Nest), Testcontainers, supertest (REST and `/graphql`), socket.io-client, React Testing Library + MSW (REST and GraphQL handlers), Playwright |
| Infra | Docker Compose (local), GitHub Actions CI, Fly.io CD (`pawmap-web`, `pawmap-api`, `pawmap-notifications`, `pawmap-redis`) |

## Conventions (PLAN §3.5)

| Category | Convention |
|---|---|
| Naming | Files are `kebab-case.ts` with a role suffix: `*.entity.ts` (TypeORM), `*.model.ts` (GraphQL type), `*.input.ts`, `*.resolver.ts`, `*.controller.ts`, `*.service.ts`, `*.repository.ts`, `*.processor.ts`. Types and classes are `PascalCase`; constants are `SCREAMING_SNAKE`. DB columns are `snake_case` (`SnakeNamingStrategy`); properties are `camelCase`. GraphQL operations are `camelCase` verbs. |
| Errors | Services throw domain errors (`NotFoundError`, `ForbiddenError`, `ConflictError`, `RateLimitedError`, …). REST maps them to HTTP status and the envelope `error: { code, message }`. GraphQL maps them to `extensions.code` (`NOT_FOUND`, `EMAIL_NOT_VERIFIED`, …). Never leak internals. |
| Responses | REST: `{ success, data, error, meta }`. GraphQL: standard `{ data, errors }`. Lists use cursor connections `{ items, nextCursor }`. |
| Validation | Zod schemas from `shared-types` are the single source of input rules: `ZodValidationPipe` on REST bodies and GraphQL args, `z.toJSONSchema` for Swagger (`common/http/openapi.ts`), `zodResolver` in web forms. |
| GraphQL | Code-first. `schema.gql` is committed and drift-checked. Every relation field uses a per-request DataLoader. Depth and complexity limits stay on. No GraphQL subscriptions (Socket.IO handles realtime). |
| Logging | `nestjs-pino`, JSON, with a request ID (job ID in the worker). Redact `password`, `authorization`, `cookie`, `token`, `*.lat`, `*.lng`, `*.latitude`, `*.longitude`, and job payloads. No `console.log`. |
| Data access | Only repositories inject TypeORM `Repository<T>` or `DataSource`. Use `dataSource.transaction(manager => …)` and pass the `EntityManager` down explicitly. `synchronize: false` always; schema changes only via reviewed migrations. Raw query results are mapped to explicit types (no `any`). |
| Immutability | DTOs, models and domain objects are `readonly`. Return new objects; don't mutate. |
| Writes vs pushes | State changes go through GraphQL mutations or REST. The socket carries server pushes plus the `walk:position` heartbeat only. |
| Web | `(public)` routes are Server Components. The `(app)` area is client-rendered (the access token lives in memory only). Browser-only code stays behind `'use client'` and `next/dynamic`. |
| Tests | Unit tests are `*.spec.ts`, next to the code. Integration tests are `apps/*/test/**/*.int-spec.ts`. E2E tests are `apps/web/e2e/*.spec.ts`. Use Arrange-Act-Assert and behaviour-describing names. TDD: write the test first. Full strategy in PLAN §10. |
| Commits | Conventional Commits with an app scope (`feat(api):`, `feat(web):`, `feat(notifications):`, `chore:`, `ci:`, `docs:`, `test:`, `refactor:`, `perf:`). One implementation step from PLAN §9 is one commit. |
| Language | All code, comments and docs are in English. |

## Running things

Requires Node ≥ 22.12 and pnpm via corepack (`corepack enable pnpm`; the version is pinned in `package.json`).

**Works now (steps 1–9):**

```bash
pnpm install
cp apps/api/.env.example apps/api/.env  # values match docker/compose.yml
cp apps/notifications/.env.example apps/notifications/.env  # worker: Redis + Mailpit SMTP

# Local infrastructure: Postgres+PostGIS, Redis, MinIO, Mailpit
docker compose -f docker/compose.yml up -d --wait
#   Mailpit inbox (every email the worker sends locally): http://localhost:8025   MinIO console: http://localhost:9001 (pawmap / pawmap-local-only)

pnpm --filter api db:migrate           # apply migrations (the api needs them before /health/ready is green)
pnpm turbo dev                         # web http://localhost:3000, api http://localhost:3001 (/api/v1/health/ready), worker
                                       # Swagger (outside production): http://localhost:3001/api/docs
                                       # Design system (dev only, 404 in production): http://localhost:3000/design
pnpm turbo lint typecheck test build   # the full local gate; a second run is a full cache hit
pnpm --filter api test --coverage      # per-package coverage gates: 80% api/notifications/shared-types, 70% web
pnpm turbo test:int                    # integration tests (Testcontainers; needs Docker, not the compose stack)
pnpm --filter web test:e2e              # Playwright against the running compose `full` profile; email tests read Mailpit's API (install once: pnpm --filter web exec playwright install chromium)
pnpm format:check                      # Prettier (Markdown and the generated schema.gql are excluded on purpose)
pnpm --filter api schema:generate      # rewrite apps/api/src/schema.gql from the resolvers (Testcontainers; needs Docker)
                                       # GraphQL Sandbox (outside production): http://localhost:3001/graphql
pnpm turbo codegen                     # regenerate apps/web/src/graphql/generated from apps/api/src/schema.gql (commit it; CI checks drift)
pnpm --filter @pawmap/web screenshots:map  # docs/screenshots/ from production (existing account in apps/web/.env.screenshots, gitignored)

pnpm --filter api db:generate -- add-users  # migration from entity changes (kebab-case name), then
                                            # register it in src/infra/db/migrations/index.ts and review the SQL
pnpm --filter api db:check             # fail if entities changed without a migration (needs a migrated DB)
pnpm --filter api db:revert            # revert the latest migration

# The whole stack in containers, built from the apps' Dockerfiles (a one-shot `migrate` runs first)
docker compose -f docker/compose.yml --profile full up -d --build --wait
docker compose -f docker/compose.yml --profile full stop web api notifications  # free ports 3000/3001 for `pnpm dev`
```

**Production (Fly.io, region `fra`).** Merges to `main` deploy through `.github/workflows/deploy.yml` (PLAN §10.6); configs live in `fly/`. By hand, from the repo root (the `.` makes the repo root the build context):

```bash
fly deploy . --config fly/api.toml           # also: notifications.toml, web.toml
fly deploy --config fly/redis.toml           # Redis only by hand; its build context is fly/
fly secrets list -a pawmap-api               # names and digests only; never print values
```

Web https://caniva.app (https://pawmap-web.fly.dev 301-redirects pages there) · API https://pawmap-api.fly.dev. Web and API auto-stop when idle, so the first request after a pause takes a few seconds; the worker is always on (PLAN §8). Production mail goes through Resend from `no-reply@caniva.app` (PLAN §8).

The `db:*` scripts build the API first and run the TypeORM CLI against `dist/infra/db/data-source.js`. Migrations are listed explicitly in `migrations/index.ts`; a unit test fails if a file is not registered, and an integration test fails if entities drift from the migrations.

pnpm enforces a minimum release age for dependencies and runs install scripts only for packages allowlisted under `allowBuilds` in `pnpm-workspace.yaml`. Don't add exclusions to get around either; pick an older version instead.

**Planned** (arrive with later steps of PLAN §9; move them up when they really work):

```bash
pnpm --filter api seed:admin           # idempotent admin seed (ADMIN_EMAIL / ADMIN_PASSWORD)
pnpm --filter api seed:demo            # pre-verified demo accounts
```

The api's `.env.example` includes a **public, local-only** RS256 key (`JWT_PRIVATE_KEY`, also used by the compose `full` profile); production sets its own with `fly secrets set`. Each app has its own `.env.example`: the api, the worker and the web app. Copy it to `.env`, which the api's and the worker's `main.ts` and Next load; variables already set in the shell win. The web's `API_INTERNAL_URL` is read at **build** time (rewrites), so it is a Docker build arg, and `turbo.json` passes it to `build`. Env is validated with zod at boot (`apps/api/src/config/env.ts`, `apps/notifications/src/config/env.ts`), and the app refuses to start if something is missing. The api's `WEB_ORIGIN` is where emailed links point. The api also refuses to start if Postgres or Redis is unreachable; `/health/ready` reports outages after boot.

**Local Postgres starts empty, like production.** `postgis/postgis` pre-installs PostGIS extensions in its default database; compose and the CI service hide those init scripts so migration 0000 owns the extensions. The image is amd64-only and runs emulated on Apple silicon.

**ESM everywhere.** NestJS 12 is ESM-only, so every package is `"type": "module"`. Relative imports in the Node apps and `shared-types` end in `.js` (NodeNext). `@pawmap/shared-types` is consumed from its built `dist/`; turbo builds it first (`dependsOn: ["^build"]`). Under ESM, TypeORM relation properties must be typed with `Relation<T>` to avoid circular-import errors (step 4 onward).

**TypeScript is pinned to `~6.0`** because typescript-eslint 8 supports `<6.1`. Don't bump to 7 until typescript-eslint does.

## Workflow

1. Find the current step in PLAN §9. Phase A (steps 1–10) builds the foundations with TypeORM, JWT, the design system and GraphQL; Phase B adds features. Each step is sized for one session and ends with a green CI run and a single commit.
2. Write tests first, then the implementation, then refactor.
3. Keep functions under about 50 lines and files under about 800 lines, and organise by feature.
4. Before committing, run lint, typecheck and tests. If the GraphQL schema or entities changed, also commit the updated `schema.gql`, codegen output and migration (CI checks for drift).
5. Merges to `main` deploy to production automatically (from step 3 on), in the order api → notifications → web. Keep migrations backward-compatible.
6. If an implementation choice departs from the plan, update `docs/PLAN.md` (or add an ADR) in the same commit.
