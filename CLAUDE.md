# CLAUDE.md

Guidance for AI assistants and contributors working in this repository.

## Project

**pawmap** is a social network for dog owners. An owner turns on *walk mode* to show up on a live map, finds other owners nearby so the dogs can play, and makes friends. It is a portfolio project built to production standards: clean architecture, tests at every layer, Docker, CI/CD and continuous deployment to Fly.io.

**The source of truth is [docs/PLAN.md](docs/PLAN.md)**: scope, privacy rules, architecture, DB schema, API and WebSocket contracts, implementation order and testing strategy. Read the relevant section before changing anything. Architecture decisions live in [docs/adr/](docs/adr/).

MVP features: auth (with email verification and password reset), owner and dog profiles, friend requests (also from map markers), walk mode with a live map, 1:1 messages between friends, block and report, a minimal admin API for reports, GDPR export and account deletion.

## Non-negotiable rules

- **Location privacy (PLAN §1.2).**
  - True coordinates are fuzzed on ingest and **never** stored or logged.
  - Positions live only in Redis with a TTL, and there is no location history.
  - Clients see distance buckets, never exact distances.
  - Every change near walk mode needs the privacy tests to pass.
- **Verified email gates every social feature (PLAN §1.5).**
  - New controllers and socket handlers get `@RequireVerifiedEmail()` unless they deal only with the user's own profile or dogs, or with GDPR rights.
  - Exceptions go in `apps/api/src/common/auth/verification-exempt.ts`.
  - The coverage test fails otherwise. Do not weaken that test.
- **Blocks apply everywhere, in both directions.** Use `RelationshipPolicy`; never re-implement block or friendship checks.
- **Admin routes** use `@Roles('admin')`, which reads the role from the DB and returns 404 to non-admins. There is no API that grants roles.
- **Photos** go through the sharp pipeline, which re-encodes them and strips EXIF.

## Stack

| Layer | Choice |
|---|---|
| Monorepo | pnpm workspaces: `apps/api`, `apps/web`, `packages/shared` |
| Backend | NestJS, Drizzle ORM ([ADR 0001](docs/adr/0001-orm-drizzle.md)), PostgreSQL 17 + PostGIS, Redis (GEO, TTL keys, pub/sub), Socket.IO with the Redis adapter |
| Contracts | zod schemas, socket event maps and constants in `packages/shared`, used by both API and web |
| Frontend | React 19 + TypeScript + Vite PWA, React Router, TanStack Query, react-hook-form, Tailwind, MapLibre GL with OpenFreeMap (OSM) tiles |
| Email | `MailerPort`: Mailpit locally, Resend in production |
| Storage | S3-compatible: MinIO locally, Tigris in production |
| Tests | Vitest (+ `unplugin-swc` for Nest), Testcontainers, supertest, React Testing Library + MSW, Playwright |
| Infra | Docker Compose (local), GitHub Actions CI, Fly.io CD (`pawmap-web` nginx serves the app and proxies to `pawmap-api`) |

## Conventions (PLAN §3.4)

| Category | Convention |
|---|---|
| Naming | Files are `kebab-case.ts` with a Nest role suffix (`friends.service.ts`, `friends.repository.ts`). Types and classes are `PascalCase`; constants are `SCREAMING_SNAKE`. DB columns are `snake_case`, mapped to `camelCase` in Drizzle. |
| Errors | Services throw domain errors (`NotFoundError`, `ForbiddenError`, `ConflictError`, `RateLimitedError`). The global filter maps them to HTTP status and the envelope `error: { code, message }`. Never leak internals. |
| Responses | Every REST response is `{ success, data, error, meta }`. `meta` carries cursor pagination. |
| Logging | `nestjs-pino`, JSON, with a request ID. Redact `password`, `authorization`, `cookie`, `*.lat`, `*.lng`, `*.latitude`, `*.longitude`. No `console.log`. |
| Data access | Only repositories touch Drizzle. Pass transactions explicitly with `db.transaction()`. Business logic never imports Drizzle. |
| Immutability | DTOs and domain objects are `readonly`. Return new objects; don't mutate. |
| Writes vs pushes | State changes go over REST. The socket carries server pushes plus the `walk:position` heartbeat only. |
| Tests | Unit tests are `*.spec.ts`, next to the code. Integration tests are `apps/api/test/**/*.int-spec.ts`. E2E tests are `apps/web/e2e/*.spec.ts`. Use Arrange-Act-Assert and behaviour-describing names. TDD: write the test first. |
| Commits | Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`, `docs:`, `ci:`, `refactor:`, `perf:`). One implementation step from PLAN §9 is one commit. |
| Language | All code, comments and docs are in English. |

## Running things

> The code does not exist yet. These commands are **planned** and arrive with steps 1–3 of PLAN §9. Update this section when they really work.

```bash
pnpm install

# Local infrastructure: Postgres+PostGIS, Redis, MinIO, Mailpit
docker compose -f docker/compose.yml up -d
#   Mailpit inbox: http://localhost:8025   MinIO console: http://localhost:9001

pnpm dev                          # api + web in watch mode
pnpm --filter api db:generate     # drizzle-kit: generate a migration from schema changes
pnpm --filter api db:migrate      # apply migrations
pnpm --filter api seed:admin      # idempotent admin seed (ADMIN_EMAIL / ADMIN_PASSWORD)
pnpm --filter api seed:demo       # pre-verified demo accounts

pnpm lint && pnpm typecheck
pnpm test                         # unit tests, all packages
pnpm test:int                     # API integration tests (Testcontainers; needs Docker)
pnpm test:e2e                     # Playwright against `docker compose --profile full`
pnpm test:coverage                # gate: 80% api/shared, 70% web
```

Copy `.env.example` to `.env` for local configuration. Env is validated with zod at boot, and the app refuses to start if something is missing.

## Workflow

1. Find the current step in PLAN §9. Each step is sized for one session and ends with a green CI run and a single commit.
2. Write tests first, then the implementation, then refactor.
3. Keep functions under about 50 lines and files under about 800 lines, and organise by feature.
4. Before committing, run lint, typecheck and tests. Merges to `main` deploy to production automatically (from step 3 on).
5. If an implementation choice departs from the plan, update `docs/PLAN.md` (or add an ADR) in the same commit.
