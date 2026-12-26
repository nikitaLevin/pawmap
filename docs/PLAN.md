# Caniva — MVP Implementation Plan

> A social network for dog owners. Turn on walk mode and you can find other owners nearby, so the dogs can play and the owners can make friends.
> This is a portfolio project, so it is built to production standards: clean architecture, tests at every layer, Docker, CI/CD, and a live deployment from early on.

Status: **approved (rev. 4)** · Last updated: 2026-12-26

The product is called **Caniva** (Latin *canis* + *via*, "the way dogs meet"). It was renamed from pawmap on 2026-12-26; technical identifiers keep the old name (§8, "Naming").

Revision history:
- Rev. 2 adds email verification, password reset, an admin role for report moderation, and Web Push on the roadmap.
- Rev. 3 makes every social feature require a verified email, enforced by a single `@RequireVerifiedEmail()` guard with a coverage test, and adds pre-verified demo accounts.
- Rev. 4 changes the stack:
  - Next.js App Router PWA ([ADR 0003](adr/0003-frontend-nextjs.md)).
  - Turborepo with a BullMQ notifications worker.
  - TypeORM ([ADR 0002](adr/0002-orm-typeorm.md) supersedes ADR 0001).
  - GraphQL (code-first, Apollo) as the main client API, with REST + Swagger for auth, uploads, health, GDPR export and admin.
  - A dedicated Testing & CI section.
  - A foundations-first implementation order covering TypeORM, JWT and GraphQL in weeks 1–2.

  Requirements, privacy rules, the verified-email rule and demo accounts are unchanged.

---

## 1. Requirements

### 1.1 MVP scope

| Area | Requirement |
|---|---|
| Auth | Email + password. Short-lived access JWT plus a rotating refresh token in an httpOnly cookie. **Email verification** with a link that expires after 24 h. **Password reset** with a 30-minute, single-use emailed token. A successful reset revokes every session. **Unverified accounts can only manage their own profile and dogs.** Every social feature requires a verified email (see §1.5). |
| Email | Sent asynchronously by the `apps/notifications` worker from a BullMQ queue. `MailerPort` has two adapters: SMTP to **Mailpit** locally (Docker Compose, web inbox on :8025) and **Resend** in production. |
| Admin | Minimal `admin` role. Protected REST endpoints (documented in Swagger) to list reports and change their status. There is no admin UI and no API that grants roles. One admin is seeded from env. |
| Demo accounts | Seeded, **pre-verified** demo owners with dogs, friendships and a conversation, so recruiters can try the live app without receiving any email. Their credentials are listed in the README. Shared accounts are protected from takeover and reset nightly (§5.3, step 23). |
| Owner profile | Display name, avatar, bio, interests chosen from a fixed list. |
| Dog profiles | Several per owner. Fields: name, photo, breed, birth date (shown as age), size, temperament tags, how well the dog gets on with other dogs. |
| Friends | Send, accept, decline and cancel requests; unfriend. Requests can be sent **straight from a map marker**, with an optional intro note of up to 140 characters ("My corgi wants to play, we're at the park entrance"). |
| Walk mode | Manual opt-in. Lasts 30, 60 or 120 minutes (default 60) and then expires. Search radius is 2 km. Visibility is `everyone` or `friends`. A live map shows nearby walkers. |
| Direct messages | 1:1 text between **friends only**. Real time, with read receipts and history pagination. No attachments. |
| Safety | Block a user (hides both people from each other everywhere and removes the friendship). Report a user. |
| Photos | Avatar and dog photos, re-encoded on the server with all metadata stripped. |
| GDPR | Export all of my data as JSON. Delete my account, which hard-deletes everything that refers to it. |
| Delivery | Turborepo monorepo. Docker Compose for local dev. GitHub Actions CI. **CD to Fly.io, starting from step 3**, so every feature goes to production as soon as it is done. |

### 1.2 Location privacy rules (non-negotiable)

1. **Opt-in only.** The app shares location only during an active walk session the user started themselves. The first walk shows a consent screen that explains what is shared.
2. **Auto-expiry.** Every walk session has a hard TTL. When it runs out, the user's position disappears and the client gets `walk:expired`.
3. **Fuzzing on ingest.** The server offsets the true position by 100–200 m **before storing it**. The offset is random but stays fixed for the whole walk session, so an attacker cannot average many samples to recover the real point. The true coordinates are never written to Redis, Postgres or the logs.
4. **No exact distances.** Other users see a distance bucket (`< 500 m`, `500 m – 1 km`, `1 – 2 km`), never a number. This prevents trilateration.
5. **Visibility.** `friends` means only accepted friends can see you. `everyone` means any walker within the radius can see you. Blocks override both, in both directions. **Walk mode in any visibility requires a verified email** (§1.5). This makes it costlier to create throwaway accounts just to watch strangers.
6. **Reciprocity.** You can only see other walkers while you are on a walk yourself.
7. **No history.** Redis holds only the current position, with a TTL. There is no location table in Postgres, and the pino logger redacts `lat`/`lng`.
8. **Staleness.** A position older than 3 minutes is hidden. This covers a phone that was backgrounded or lost signal.
9. **No EXIF leaks.** Uploaded photos are re-encoded with `sharp`, which removes GPS EXIF data from dog photos.
10. **The tile provider sees the map area.** Map tiles come straight from OpenFreeMap, so it learns which tiles (about 600 m across at the closest zoom) a browser shows, with that browser's IP address and our origin as Referer, as with any embedded map. No coordinate goes to it otherwise. The walk consent screen (step 18) says so; self-hosting tiles is the way out if that ever matters more.

### 1.3 Shared constants (`packages/shared-types/src/constants.ts`)

```ts
export const WALK_DURATIONS_MIN = [30, 60, 120] as const;
export const WALK_DEFAULT_DURATION_MIN = 60;
export const NEARBY_RADIUS_M = 2_000;
export const POSITION_MIN_INTERVAL_S = 15;
export const POSITION_STALE_AFTER_S = 180;
export const FUZZ_MIN_M = 100;
export const FUZZ_MAX_M = 200;
export const FRIEND_REQUEST_NOTE_MAX = 140;
export const FRIEND_REQUEST_DAILY_LIMIT = 20;
export const FRIEND_REQUEST_DECLINE_COOLDOWN_DAYS = 7;
export const MESSAGE_BODY_MAX = 2_000;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const EMAIL_VERIFICATION_TTL_H = 24;
export const PASSWORD_RESET_TTL_MIN = 30;
export const EMAIL_RESEND_COOLDOWN_S = 60;
export const GRAPHQL_MAX_DEPTH = 7;
export const GRAPHQL_MAX_COMPLEXITY = 500;
```

### 1.4 Codebase patterns

The repository holds only docs so far: the plan, ADRs and `CLAUDE.md`. There is no code, so there are no existing patterns to follow. This plan sets the conventions, listed in §3.5.

### 1.5 What unverified accounts can do

An unverified user can log in, but can only work on their own account. Everything that involves another person requires a verified email.

| Allowed while unverified | Requires a verified email (`EMAIL_NOT_VERIFIED`) |
|---|---|
| REST `/auth/*` (including verify and resend), `/health*` | Walk mode in any visibility: GraphQL `walkSession`, `startWalk`, `updateWalk`, `stopWalk`, `giveLocationConsent`; socket `walk:position` |
| Own profile: GraphQL `me`, `updateMe`; REST `PUT/DELETE /me/avatar` | Friends: `friends`, `friendRequests`, `sendFriendRequest`, `acceptFriendRequest`, `declineFriendRequest`, `cancelFriendRequest`, `removeFriend` |
| Own dogs: GraphQL `myDogs`, `createDog`, `updateDog`, `deleteDog`; REST `PUT/DELETE /dogs/:id/photo` | Messages: `conversations`, `messages`, `openConversation`, `sendMessage`, `markConversationRead`; socket `typing` |
| GDPR rights: REST `GET /me/export`, GraphQL `deleteAccount` (legal rights, never gated) | Other people's profiles: GraphQL `user(id)` |
| | Safety: `blockedUsers`, `blockUser`, `unblockUser`, `reportUser` |
| | Admin: REST `/admin/*` (the seeded admin is verified) |

The rule works in both directions: **unverified users are invisible to others.** `user(id)` returns `null` for an unverified target, and `sendFriendRequest` to an unverified user fails with `NOT_FOUND`. An unverified user never appears on the map, because they cannot walk.

**Enforcement.** One decorator, `@RequireVerifiedEmail()`, works in all three transports:
- HTTP controllers
- **GraphQL resolvers** (class or method level)
- Socket.IO `@SubscribeMessage` handlers

It is **checked by a test that fails** when an operation that is not on the allowlist lacks it (§10.3).

---

## 2. Technology decisions

| Decision | Choice | Record |
|---|---|---|
| ORM | **TypeORM** with `@nestjs/typeorm`. It supersedes the earlier Drizzle decision. | [ADR 0002](adr/0002-orm-typeorm.md) (supersedes [ADR 0001](adr/0001-orm-drizzle.md)) |
| Frontend framework | **Next.js App Router** (TypeScript) as a PWA with Serwist. It replaces React + Vite. | [ADR 0003](adr/0003-frontend-nextjs.md) |
| Client API | **GraphQL** (code-first, Apollo, `@nestjs/graphql`) is the main client API. **REST + Swagger** is used only where GraphQL is a poor fit: auth (the refresh cookie), multipart uploads, health, the GDPR export download and admin. **Socket.IO** carries live walk positions and server pushes. | §3.1 |
| Async work | **BullMQ** on Redis. The API produces jobs; `apps/notifications` (a NestJS worker) consumes them. It handles emails now and Web Push later. | §3.3 |
| Monorepo | **Turborepo + pnpm workspaces.** | §3.4 |

### Why each transport

- **GraphQL for the domain.** It covers profiles, dogs, friends, messaging and walk sessions. The screens need nested data (a walker's profile, their dogs and the relationship state), which GraphQL returns in one round trip, typed end to end through code generation. Code-first resolvers fit Nest's decorator style.
- **REST where GraphQL is awkward.**
  - The refresh token is an httpOnly cookie scoped to `/api/v1/auth`, so auth is plain HTTP.
  - File uploads are multipart, and GraphQL multipart uploads are a known CSRF risk.
  - Health checks are probed by Fly.
  - The GDPR export is a file download.
  - Admin is an internal API that is best documented and tried out in Swagger.
- **No GraphQL subscriptions.** Socket.IO already serves the walk heartbeat, which needs per-viewer acks, and the pushes, which need a Redis adapter across instances. A second realtime channel would double the infrastructure for no gain.

---

## 3. Architecture

### 3.1 Overview

```mermaid
flowchart LR
  subgraph Browser["Browser (installed PWA)"]
    UI[Next.js client components] --> AC[Apollo Client]
    UI --> REST_C[REST fetch client]
    UI --> SIO_C[socket.io-client]
    UI --> MAP["MapLibre GL<br/>(client-only)"]
  end

  subgraph Fly["Fly.io"]
    WEB["pawmap-web<br/>Next.js server: pages + rewrites"]
    API["pawmap-api<br/>NestJS: GraphQL · REST/Swagger · Socket.IO"]
    NOTIF["pawmap-notifications<br/>NestJS worker (BullMQ)"]
    RD[("Redis<br/>GEO · TTL keys · pub/sub · BullMQ")]
  end

  PG[("PostgreSQL 17 + PostGIS")]
  S3[("S3-compatible storage<br/>MinIO local / Tigris prod")]
  TILES["OpenFreeMap vector tiles<br/>(OSM data)"]
  MAIL["Email<br/>Mailpit local / Resend prod"]

  AC -- "HTTPS /graphql" --> WEB
  REST_C -- "HTTPS /api/v1" --> WEB
  WEB -- "rewrites over private network" --> API
  SIO_C -- "WSS (direct, token auth)" --> API
  MAP --> TILES
  API --> PG
  API --> RD
  API --> S3
  API -- "enqueue jobs" --> RD
  RD -- "consume jobs" --> NOTIF
  NOTIF --> MAIL
```

**Key decisions**

- **Same origin through Next.js rewrites.** `next.config.ts` rewrites `/graphql` and `/api/v1/:path*` to the API over Fly's private network (`API_INTERNAL_URL`, e.g. `http://pawmap-api.flycast`). As a result there is no CORS for data calls, and the refresh cookie can be `SameSite=Strict; HttpOnly; Secure; Path=/api/v1/auth`. This replaces the nginx proxy from rev. 3.
- **Socket.IO connects to the API directly** (`NEXT_PUBLIC_SOCKET_URL`), not through rewrites. WebSocket upgrades through Next.js rewrites are not something to depend on in production. The socket authenticates with the access token in the handshake, not cookies, so going cross-origin is safe. The API allows exactly one CORS origin for Socket.IO: the web origin.
- **Writes go through GraphQL mutations or REST; pushes go over WebSocket.**
  - Every state change passes through the same validation, auth, rate limiting and error mapping.
  - The socket only carries server pushes, plus one high-frequency client event: `walk:position`.
- **Pull-on-heartbeat for the map.** Each `walk:position` heartbeat (every 15 s, or sooner after a large move) gets back the caller's filtered nearby list as its ack. The visibility, block and friendship filters depend on who is looking, so a per-viewer query is simpler and leaks nothing, unlike broadcasting to geo rooms.
- **Horizontal scaling ready.** The Socket.IO Redis adapter fans out `user:{id}` room emits across instances. Clients use `transports: ['websocket']` only, so no sticky sessions are needed.
- **Modular monolith + one worker.** NestJS modules follow domain boundaries. Each module has layers: resolver/controller → service → repository. Only repositories touch TypeORM, and services depend on repository interfaces, so unit tests can mock them.
- **Entities ≠ GraphQL models.**
  - TypeORM entities (`*.entity.ts`) never leave the persistence layer.
  - GraphQL object types (`*.model.ts`) and REST DTOs are separate classes, mapped in services.
  - This keeps columns like `password_hash` out of the schema by construction, and lets the DB and API evolve independently.
- **Contract-first validation.** Zod schemas in `packages/shared-types` are the single source of truth for input rules:
  - GraphQL args are validated with a `ZodValidationPipe` (`@Args('input', new ZodValidationPipe(createDogSchema))`).
  - REST bodies use the same `ZodValidationPipe` (`@Body(new ZodValidationPipe(registerInputSchema))`), and Swagger documents them from the same schemas through zod's `z.toJSONSchema` (`common/http/openapi.ts`). `nestjs-zod` was planned here, but it does not support Nest 12 yet ([ADR 0004](adr/0004-interim-throttler-storage-and-openapi.md)).
  - The web app reuses the same schemas in forms (`react-hook-form` + `zodResolver`).
  - GraphQL *types* for the web are generated from the committed `schema.gql` with `graphql-codegen` (client preset).
- **Error model.**
  - **REST** responses use the envelope `{ success, data, error, meta }`.
  - **GraphQL** uses its standard `{ data, errors }`. Domain errors map to `extensions.code`: `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `BAD_USER_INPUT`, `EMAIL_NOT_VERIFIED`, `DEMO_ACCOUNT`.
  - Stack traces are stripped by `formatError` outside development.
- **GraphQL hardening.**
  - Depth and complexity limits (`GRAPHQL_MAX_DEPTH`, `GRAPHQL_MAX_COMPLEXITY`, via `graphql-query-complexity`).
  - Per-request **DataLoaders** for every relation field (no N+1).
  - `GqlThrottlerGuard` (throttler adapted to the GraphQL context).
  - Introspection and Apollo Sandbox only outside production.
  - CSRF prevention on (`csrfPrevention: true`).
- **Verified-email gate.**
  - **Where it lives:** `@RequireVerifiedEmail()` is in `common/auth/require-verified-email.decorator.ts`. It is `applyDecorators(SetMetadata(REQUIRE_VERIFIED_EMAIL, true), UseGuards(VerifiedEmailGuard))`.
  - **Contexts:** the guard handles `http`, `graphql` and `ws` (`context.getType<GqlContextType>()`).
    - REST gets a 403 envelope with code `EMAIL_NOT_VERIFIED`.
    - GraphQL gets an error with `extensions.code = 'EMAIL_NOT_VERIFIED'`.
    - Sockets get the ack `{ error: { code: 'EMAIL_NOT_VERIFIED' } }`.
  - **No DB lookup:** the guard reads the `ev` (email verified) claim from the access JWT. A claim can only be stale in the safe direction, because an account never goes from verified to unverified in the MVP. `POST /auth/verify-email` returns a fresh access token, so the change applies at once.
  - **Allowlist:** the operations unverified users may call are listed in one file, `common/auth/verification-exempt.ts`.
- **Access tokens** are RS256 JWTs signed with `JWT_PRIVATE_KEY`; the API verifies them with the derived public key. The plan first said EdDSA, but `jsonwebtoken` (behind `passport-jwt`) does not support it (step 4). The key in `apps/api/.env.example` and `docker/compose.yml` is public and for local use only: the API refuses to boot with it when `NODE_ENV=production` (`config/dev-jwt-key.ts` compares SHA-256 fingerprints of the public key, so a re-encoded PEM is caught too).
- **Authorization.** A JWT guard for users: `JwtAuthGuard` for REST and `GqlAuthGuard` for GraphQL, both using the same passport-jwt strategy. `@Roles('admin')` + `RolesGuard` protect `/admin/*`; the guard **reads the role from the DB** on every admin request, so removing someone's admin role takes effect at once.

### 3.2 Walk mode: Redis data model

| Key | Type | TTL | Content |
|---|---|---|---|
| `walk:session:{userId}` | Hash | = session duration | `sessionId`, `visibility`, `startedAt`, `expiresAt`, `offsetBearingDeg`, `offsetDistanceM`, `lastPositionAt` |
| `walk:geo` | GEO (sorted set) | none (members swept) | member `userId` → **fuzzed** lng/lat |
| `walk:expiry` | Sorted set | none | member `userId`, score `expiresAt` (ms) |
| `walk:seen` | Sorted set | none | member `userId`, score `lastPositionAt` (ms), used for staleness |

Members of a GEO set cannot expire individually. Two mechanisms make sure the TTL holds anyway:

1. **Lazy filter.** Every nearby query drops members whose `walk:session:*` key is gone, or whose `walk:seen` score is older than `POSITION_STALE_AFTER_S`.
2. **Sweeper.** A sweeper runs every 30 s, with a Redis lock so only one instance runs it. It does `ZRANGEBYSCORE walk:expiry -inf now`, then `ZREM` from all three sets, then emits `walk:expired` to `user:{id}`.

Nearby query: `GEOSEARCH walk:geo FROMMEMBER {me} BYRADIUS 2000 m WITHDIST ASC COUNT 100`. Then a single Postgres query (TypeORM query builder) loads the profile and dog cards, plus the friendship and block state for the candidate IDs. The service drops blocked users, `friends`-only walkers who are not friends, and stale entries, and maps distances to buckets.

Fuzzing is a pure function, `fuzzPosition(point, offset) → point`, in `apps/api/src/modules/walk/domain/fuzz.ts`. The offset is drawn once per session with `crypto.randomInt`. The output is rounded to 5 decimal places. Unit tests cover the distance bounds, uniform bearing, stability within a session and edge cases at the poles and the antimeridian.

### 3.3 Notifications worker (BullMQ)

- **Queue:** `notifications` on the same Redis. Job names and **zod payload schemas** live in `packages/shared-types/src/queues.ts`. The producer validates before enqueueing, and the consumer validates again before processing, so neither side trusts external data.
- **Jobs (MVP):**
  - `email.verify`: `{ emailTokenId, to, displayName, url }`
  - `email.password-reset`: `{ emailTokenId, to, url }`
  - `email.password-changed`: `{ userId, to }`
  - Payloads are strict zod objects (`EMAIL_JOB_SCHEMAS`): nothing beyond what the email needs reaches Redis.
- **Producer:** `NotificationsQueue` in `apps/api/src/infra/queue/`. Each job uses `jobId = "<name>.<sourceId>"` (`emailJobId`; BullMQ refuses `:` in custom ids): the email token for verify and reset, the consumed reset token for password-changed. Enqueueing happens after the database commit, never throws, and gives up after 2 s (`addSafely`), so a queue outage never changes an HTTP response.
- **Forgot password** never looks the account up in the request (see §5.2): the handler only adds `password-reset.requested { email }` to the API-internal queue `password-reset-requests`, and `PasswordResetRequestProcessor`, running in the API, does the lookup and issues the token.
- **Consumer:** `apps/notifications` is a NestJS application context with no HTTP API, apart from a tiny `/health` for Fly checks. It runs `@nestjs/bullmq` processors and owns `MailerPort` (SMTP for Mailpit, Resend, and in-memory for tests) and the email templates.
- **Reliability:**
  - `attempts: 5` with exponential backoff (10 s doubling, about 5 minutes in all).
  - `removeOnComplete: true` and `removeOnFail: true`. A job that used up its attempts, or failed for good (`UnrecoverableError`: invalid payload, a provider's 4xx, mail disabled), is recorded in the **dead-letter list** `<prefix>:notifications-dead` (a Redis list capped at the newest 1 000, because Redis runs `noeviction` and nothing consumes it; `LRANGE` reads it) as metadata only (`{ jobId, name, attemptsMade, failedReason, failedAt }`, `deadLetterEntrySchema`), so no address or link outlives the job. A job that stalls twice (worker killed mid-send) is failed by BullMQ without a `failed` event; the worker logs every stall with the job id.
  - **Idempotent sends.** BullMQ delivers at least once, so the worker sets a sent-marker (`<prefix>:notifications:sent:<jobId>`, 7 days) after each send and skips a job that already has one; Resend also gets the job id as `Idempotency-Key`. Accepted: if Redis fails between the send and the marker, the retry sends a second email (Resend's key still dedupes it; SMTP does not).
  - Failures are logged with the job ID, never the payload.
  - Redis runs with `maxmemory-policy noeviction`, as BullMQ requires.
  - **Shutdown with Redis gone** cannot hang: BullMQ's connections stop reconnecting once shutdown starts (`QueueConnectionLifecycle`, 5 s cap), and a processor force-closes its worker when the app's Redis client is not ready.
- **Secrets in jobs:** verification and reset links contain a raw single-use token. They exist briefly in Redis on the private network. Mitigations: `removeOnComplete`/`removeOnFail`, payload-free dead letters, short token TTLs, and redaction of `url` (and `job.data`) in logs. Links carry the token in the **fragment** (`/verify-email#token=…`), so it never reaches a server log or a `Referer`.
- **Web Push (post-MVP)** adds `push.*` jobs to the same worker (§12).

### 3.4 Monorepo layout (Turborepo + pnpm)

```
pawmap/
├── apps/
│   ├── api/                              # NestJS: GraphQL + REST/Swagger + Socket.IO
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── schema.gql                # generated by code-first; committed; drift-checked in CI
│   │   │   ├── config/                   # zod-validated env (fail fast at boot)
│   │   │   ├── common/
│   │   │   │   ├── auth/                 # JWT strategy, JwtAuthGuard, GqlAuthGuard, @CurrentUser,
│   │   │   │   │                         # @RequireVerifiedEmail + guard, verification-exempt.ts, RolesGuard
│   │   │   │   ├── errors/               # DomainError subclasses (code → HTTP status / extensions.code)
│   │   │   │   ├── graphql/              # error formatting, complexity plugin, DataLoader factory, ZodValidationPipe
│   │   │   │   ├── http/                 # envelope interceptor, exception filter, Swagger setup
│   │   │   │   └── logging/              # nestjs-pino options: request ID, redaction (shared-types/logging.ts)
│   │   │   ├── infra/
│   │   │   │   ├── db/                   # data-source.ts, typeorm config, migrations/
│   │   │   │   ├── redis/                # ioredis provider, lock helper
│   │   │   │   ├── queue/                # BullMQ producer (NotificationsQueue)
│   │   │   │   └── storage/              # S3 client, image pipeline (sharp)
│   │   │   └── modules/                  # each: *.entity.ts, *.model.ts, *.resolver.ts and/or
│   │   │       │                         #       *.controller.ts, *.service.ts, *.repository.ts
│   │   │       ├── health/               # REST
│   │   │       ├── auth/                 # REST: register, login, refresh, logout, verify, reset
│   │   │       ├── users/                # GraphQL: me, updateMe, user(id); REST: avatar upload
│   │   │       ├── dogs/                 # GraphQL CRUD; REST: photo upload
│   │   │       ├── safety/               # GraphQL: blocks, reports; RelationshipPolicy
│   │   │       ├── admin/                # REST + Swagger: report moderation
│   │   │       ├── friends/              # GraphQL
│   │   │       ├── realtime/             # Socket.IO gateway, socket auth, Redis adapter, Notifier
│   │   │       ├── walk/                 # GraphQL session ops; domain/ (fuzz, buckets); sweeper; WS handler
│   │   │       ├── messaging/            # GraphQL
│   │   │       └── privacy/              # REST export; GraphQL deleteAccount
│   │   ├── scripts/                      # seed-admin.ts, seed-demo.ts
│   │   ├── test/                         # integration tests (Testcontainers), factories, gql helpers
│   │   └── Dockerfile
│   ├── notifications/                    # NestJS worker (BullMQ consumer)
│   │   ├── src/
│   │   │   ├── main.ts                   # application context + /health
│   │   │   ├── config/
│   │   │   ├── processors/               # email.processor.ts (push.processor.ts post-MVP)
│   │   │   └── mail/                     # MailerPort, smtp + resend + in-memory adapters, templates/
│   │   ├── test/
│   │   └── Dockerfile
│   └── web/                              # Next.js App Router PWA
│       ├── src/
│       │   ├── app/
│       │   │   ├── (public)/             # landing, login, register, forgot/reset, verify-email, privacy
│       │   │   ├── (app)/                # authenticated area: map, friends, messages, profile, dogs, settings
│       │   │   ├── manifest.ts           # web app manifest
│       │   │   └── sw.ts                 # Serwist service worker
│       │   ├── features/                 # auth/ profile/ dogs/ friends/ walk/ messages/ settings/
│       │   ├── graphql/                  # *.graphql operations + generated/ (codegen output)
│       │   └── shared/                   # apollo client, rest client, socket provider, ui kit, hooks
│       ├── e2e/                          # Playwright specs
│       ├── codegen.ts
│       ├── next.config.ts                # rewrites, headers (CSP), Serwist plugin, output: 'standalone'
│       └── Dockerfile
├── packages/
│   └── shared-types/
│       └── src/
│           ├── schemas/                  # zod: auth, user, dog, friend, walk, message, admin, common
│           ├── events.ts                 # typed Socket.IO ServerToClient / ClientToServer maps
│           ├── queues.ts                 # BullMQ job names + zod payload schemas
│           ├── constants.ts              # §1.3
│           └── enums.ts                  # interests, temperaments, sizes, report reasons
├── docker/
│   └── compose.yml                       # postgis, redis, minio, mailpit (+ `full` profile: api, notifications, web)
├── .github/workflows/                    # ci.yml, deploy.yml, demo-reset.yml
├── docs/
│   ├── PLAN.md
│   └── adr/
├── fly/                                  # api.toml, notifications.toml, web.toml, redis.toml
├── turbo.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── package.json
```

Turborepo tasks: `build`, `dev`, `lint`, `typecheck`, `test`, `test:int`, `test:e2e`, `codegen`. They declare the right `dependsOn` and `outputs` (for example, `web#codegen` depends on `api#build`, which writes `schema.gql`). Docker images use `turbo prune <app> --docker`, so each image contains only its own dependency graph.

### 3.5 Conventions (set by this plan)

| Category | Convention |
|---|---|
| Naming | Files are `kebab-case.ts` with a role suffix: `*.entity.ts` (TypeORM), `*.model.ts` (GraphQL type), `*.input.ts` (GraphQL input), `*.resolver.ts`, `*.controller.ts`, `*.service.ts`, `*.repository.ts`, `*.processor.ts` (BullMQ). Types and classes are `PascalCase`; constants are `SCREAMING_SNAKE`. DB columns are `snake_case` (TypeORM `SnakeNamingStrategy`); TS properties are `camelCase`. GraphQL operations are `camelCase` verbs (`sendFriendRequest`). |
| Errors | Services throw domain errors (`NotFoundError`, `ForbiddenError`, `ConflictError`, `RateLimitedError`, …). The REST exception filter maps them to HTTP status and the envelope `error: { code, message }`. The GraphQL `formatError` maps them to `extensions.code`. Messages never leak internals. |
| Logging | `nestjs-pino`, JSON, with a request ID (and job ID in the worker). Redacted fields: `password`, `authorization`, `cookie`, `token`, `*.lat`, `*.lng`, `*.latitude`, `*.longitude`, and job payloads. |
| Data access | Only repositories inject TypeORM `Repository<T>` or `DataSource`. Transactions use `dataSource.transaction(manager => …)`, and the `EntityManager` is passed down explicitly. `synchronize` is always `false`; the schema changes only through migrations. Entities never leave the persistence layer. |
| Immutability | DTOs, GraphQL models and domain objects are `readonly`. Updates return new objects. |
| Tests | `*.spec.ts` sits next to the code (unit). `apps/*/test/**/*.int-spec.ts` holds integration tests. `apps/web/e2e/*.spec.ts` holds Playwright tests. Tests follow Arrange-Act-Assert with behaviour-describing names. See §10. |
| Commits | Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`, `docs:`, `ci:`, `refactor:`, `perf:`), with the app as the scope (`feat(api):`, `feat(web):`, `feat(notifications):`). |

---

## 4. Database schema (PostgreSQL 17 + PostGIS)

Below is the **target DDL**. It is implemented as TypeORM entities plus generated migrations; every generated migration is reviewed by hand. A few things are not expressible as entity decorators: the `LEAST/GREATEST` partial unique index, enum arrays validated at the app layer, and the extensions. These are written as raw SQL inside migrations. `CHECK` constraints use `@Check()`.

IDs are UUIDv7, assigned in the app (`uuidv7()` in the repository's `create`), which makes them time-sortable for cursor pagination. All timestamps are `timestamptz`. Enum-like arrays are `text[]` (`array: true`), validated against the shared enums.

```sql
-- 0000_init: extensions
CREATE EXTENSION IF NOT EXISTS postgis;   -- used from Phase 3
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE user_role AS ENUM ('user', 'admin');

CREATE TABLE users (
  id             uuid PRIMARY KEY,
  email          citext NOT NULL UNIQUE,
  email_verified_at timestamptz,                  -- null = unverified
  password_hash  text   NOT NULL,                 -- argon2id
  role           user_role NOT NULL DEFAULT 'user',
  is_demo        boolean NOT NULL DEFAULT false,  -- shared demo account: takeover-protected, reset nightly
  display_name   varchar(50) NOT NULL,
  bio            varchar(500),
  interests      text[] NOT NULL DEFAULT '{}',    -- shared INTERESTS enum
  avatar_key     text,                            -- object storage key
  consented_location_at timestamptz,              -- walk-mode consent (GDPR record)
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (
  id           uuid PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id    uuid NOT NULL,                     -- rotation chain; reuse => revoke family
  token_hash   text NOT NULL UNIQUE,              -- sha256 of opaque token
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  replaced_by_id uuid REFERENCES refresh_tokens(id),
  grace_used_at timestamptz,                      -- one grace-window sibling per rotated token (F8)
  parent_id    uuid REFERENCES refresh_tokens(id) ON DELETE SET NULL,  -- rotated or graced from (F8)
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON refresh_tokens (user_id);
CREATE INDEX ON refresh_tokens (family_id);
CREATE INDEX ON refresh_tokens (parent_id);

CREATE TYPE email_token_purpose AS ENUM ('verify_email', 'reset_password');

-- Single-use, short-lived tokens. Only the sha256 hash is stored; the raw token
-- exists only in the emailed link. Issuing a new token marks older unused
-- tokens of the same purpose as used. The link carries `<id>.<secret>` (selector
-- and verifier): the row is found by primary key and the secret's hash compared
-- with `timingSafeEqual` (step 9).
CREATE TABLE email_tokens (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     email_token_purpose NOT NULL,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,              -- verify: 24 h, reset: 30 min
  used_at     timestamptz,                        -- set atomically on consume
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON email_tokens (user_id, purpose);

CREATE TYPE dog_size AS ENUM ('small', 'medium', 'large', 'giant');
CREATE TYPE dog_sociability AS ENUM ('friendly', 'selective', 'not_friendly');

CREATE TABLE dogs (
  id             uuid PRIMARY KEY,
  owner_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name           varchar(40) NOT NULL,
  breed          varchar(60) NOT NULL,            -- shared BREEDS list + "mixed"/"other"
  birth_date     date,                            -- approximate is fine; UI shows age
  size           dog_size NOT NULL,
  temperament    text[] NOT NULL DEFAULT '{}',    -- shared TEMPERAMENTS enum
  sociability    dog_sociability NOT NULL,        -- "friendly with other dogs"
  photo_key      text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON dogs (owner_id);

CREATE TYPE friend_request_status AS ENUM ('pending', 'accepted', 'declined', 'cancelled');

CREATE TABLE friend_requests (
  id            uuid PRIMARY KEY,
  sender_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note          varchar(140),                     -- optional intro from the map
  status        friend_request_status NOT NULL DEFAULT 'pending',
  created_at    timestamptz NOT NULL DEFAULT now(),
  responded_at  timestamptz,
  CHECK (sender_id <> receiver_id)
);
-- at most one pending request per unordered pair (raw SQL in migration)
CREATE UNIQUE INDEX friend_requests_one_pending
  ON friend_requests (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id))
  WHERE status = 'pending';
CREATE INDEX ON friend_requests (receiver_id, status);
CREATE INDEX ON friend_requests (sender_id, status);

CREATE TABLE friendships (
  user_a_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_a_id, user_b_id),
  CHECK (user_a_id < user_b_id)                    -- canonical ordering
);
CREATE INDEX ON friendships (user_b_id);

CREATE TABLE blocks (
  blocker_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX ON blocks (blocked_id);

CREATE TYPE report_reason AS ENUM ('harassment', 'spam', 'fake_profile', 'unsafe_behavior', 'other');
CREATE TYPE report_status AS ENUM ('open', 'reviewed', 'dismissed');

CREATE TABLE reports (
  id           uuid PRIMARY KEY,
  reporter_id  uuid REFERENCES users(id) ON DELETE SET NULL,
  reported_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason       report_reason NOT NULL,
  details      varchar(1000),
  status       report_status NOT NULL DEFAULT 'open',
  reviewed_by  uuid REFERENCES users(id) ON DELETE SET NULL,  -- admin who changed status
  reviewed_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON reports (status, created_at DESC);

CREATE TABLE conversations (
  id               uuid PRIMARY KEY,
  user_a_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_message_at  timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_a_id, user_b_id),
  CHECK (user_a_id < user_b_id)
);

CREATE TABLE conversation_participants (
  conversation_id  uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_at     timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX ON conversation_participants (user_id);

CREATE TABLE messages (
  id               uuid PRIMARY KEY,               -- UUIDv7 => cursor
  conversation_id  uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body             varchar(2000) NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON messages (conversation_id, id DESC);
```

`conversation_participants` is somewhat redundant next to the ordered pair. It is kept because it gives a clean place for per-user read state and makes a later move to group chats painless.

Token consumption is a single atomic statement (TypeORM `createQueryBuilder().update()…returning()`), which rules out double-use races: `UPDATE email_tokens SET used_at = now() WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now() RETURNING user_id`.

Account deletion uses `ON DELETE CASCADE` everywhere except `reports.reporter_id` and `reports.reviewed_by`, so moderation history survives with those people anonymised. Messages in shared conversations are deleted along with the account. That is the simplest GDPR-correct choice for 1:1 chats.

---

## 5. API

### 5.1 GraphQL (`/graphql`, code-first, main client API)

All operations need `Authorization: Bearer <access JWT>` (15 min). 🔒 marks `@RequireVerifiedEmail()`; unmarked operations are on the exemption list (§1.5). Lists use cursor connections, shaped as `{ items, nextCursor }`. Field resolvers that load relations (`UserProfile.dogs`, `Conversation.otherUser`, `Conversation.lastMessage`, `FriendRequest.sender`, …) go through per-request DataLoaders.

```graphql
type Query {
  me: Me!                                                         # own profile incl. emailVerified, role
  myDogs(first: Int = 10, after: String): DogConnection!          # own dogs only, oldest first; ≤ DOGS_PER_OWNER_MAX
  user(id: ID!): UserProfile                                      # 🔒 null if missing, blocked either way, or unverified
  friends(after: String, first: Int = 20): UserConnection!        # 🔒
  friendRequests(direction: RequestDirection!): [FriendRequest!]! # 🔒 pending only
  blockedUsers: [UserSummary!]!                                   # 🔒
  walkSession: WalkSession                                        # 🔒 current session or null
  conversations(after: String, first: Int = 20): ConversationConnection!                # 🔒 with lastMessage, unreadCount
  messages(conversationId: ID!, before: ID, first: Int = 30): MessageConnection!         # 🔒 participant only
}

type Mutation {
  updateMe(input: UpdateMeInput!): Me!                            # displayName, bio, interests
  createDog(input: CreateDogInput!): Dog!
  updateDog(id: ID!, input: UpdateDogInput!): Dog!                # owner only; another owner's dog is NOT_FOUND
  deleteDog(id: ID!): Boolean!                                    # owner only (NOT_FOUND otherwise); also deletes the photo object (step 11)
  deleteAccount(password: String!): Boolean!                      # GDPR; refused for demo accounts; clears the refresh cookie via context.res

  giveLocationConsent: Me!                                        # 🔒
  startWalk(input: StartWalkInput!): WalkSession!                 # 🔒 durationMin 30|60|120, visibility; requires consent
  updateWalk(input: UpdateWalkInput!): WalkSession!               # 🔒 visibility?, extendByMin?; total ≤ 180 min
  stopWalk: Boolean!                                              # 🔒 removes all Redis state immediately

  sendFriendRequest(input: SendFriendRequestInput!): FriendRequest!  # 🔒 receiverId, note?
  acceptFriendRequest(id: ID!): UserSummary!                      # 🔒 receiver only; transaction
  declineFriendRequest(id: ID!): Boolean!                         # 🔒 receiver only; sender is not told
  cancelFriendRequest(id: ID!): Boolean!                          # 🔒 sender only
  removeFriend(userId: ID!): Boolean!                             # 🔒

  blockUser(userId: ID!): Boolean!                                # 🔒 transaction: drops friendship, pending requests, conversation visibility
  unblockUser(userId: ID!): Boolean!                              # 🔒
  reportUser(input: ReportUserInput!): Boolean!                   # 🔒 throttled

  openConversation(userId: ID!): Conversation!                    # 🔒 get-or-create; friends only
  sendMessage(input: SendMessageInput!): Message!                 # 🔒 body, clientId; friends and not blocked
  markConversationRead(input: MarkReadInput!): Boolean!           # 🔒 pushes message:read
}
```

Domain rules carried over from rev. 3:
- **`sendFriendRequest` error codes:**
  - `NOT_FOUND`: the users are blocked either way, or the receiver is unverified.
  - `CONFLICT`: already friends, or a request is already pending.
  - `RATE_LIMITED`: past the daily limit, or within 7 days of a decline.
- **Pushes:** `sendFriendRequest` pushes `friend-request:new`, `acceptFriendRequest` pushes `friend-request:accepted`, and `sendMessage` pushes `message:new`.
- **`clientId`** lets the sender's client match its optimistic message.

### 5.2 REST (`/api/v1`, documented with Swagger at `/api/docs` outside production)

Every REST response uses the envelope `{ success, data, error, meta }`.

**Health**
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | Liveness check. |
| GET | `/health/ready` | Pings the DB, Redis and the queue connection. Used by the Fly health check. |

**Auth** (REST because of the httpOnly refresh cookie)
| Method | Path | Body / Notes |
|---|---|---|
| POST | `/auth/register` | `{ email, password, displayName }` → access token and refresh cookie. Enqueues `email.verify`. Throttled. |
| POST | `/auth/login` | `{ email, password }`. Throttled per IP and per email. Errors are generic. |
| POST | `/auth/refresh` | Cookie only. Rotates the token; if an old token is reused, the whole family is revoked. |
| POST | `/auth/logout` | Revokes the current family and clears the cookie. |
| POST | `/auth/verify-email` | `{ token }`. Consumes the token and sets `email_verified_at` (kept if already set). **Returns no session** (step 9): an emailed link proves the mailbox, not the password, so it must not sign anyone in; the client calls `/auth/refresh`, whose access token reads `ev` from the database. |
| POST | `/auth/verify-email/resend` | Bearer auth. Issues a new token and invalidates the previous one. A no-op once verified. 60 s cooldown and max 5 per day per account; 10 per hour per IP. |
| POST | `/auth/password/forgot` | `{ email }`. **Always returns 202 with the same body**, whether or not the account exists (no account enumeration). The handler only queues the request, so timing does not depend on the account either. 5 per 15 min per IP, 3 per hour per address named. Demo accounts never get a reset email. |
| POST | `/auth/password/reset` | `{ token, newPassword }`. Consumes the token and, in one transaction, sets the new hash, marks the email verified, invalidates every other reset token and **revokes every refresh token family** (each family locked first, so a refresh in flight cannot slip a token past it); then enqueues `email.password-changed`. Returns no session. Refused for demo accounts. Socket disconnect arrives with step 15. |

Email-token notes (step 9):
- **Tokens:** 256 random bits, only the SHA-256 stored, single use, verify 24 h and reset 30 min. Unknown, wrong secret, wrong purpose, used and expired all answer `400 INVALID_TOKEN` "This link is invalid or has expired. Request a new one." Two concurrent uses of one link: exactly one succeeds (row lock).
- **Links** are built from `WEB_ORIGIN` (env, https in production), never from the request's `Host`.
- **Login vs reset.** Login re-checks the password hash and starts its refresh family under a per-user advisory lock (`sessions:<userId>`) that the reset's revoke-everything also takes, so a login racing a reset either commits first (and its family is revoked) or fails with the generic credentials error.
- **Accepted (review, step 9):** a forgot request voids the account's previous unused reset link, so a stranger can keep invalidating it (3 per hour per address); the worker trusts the link in a validated job, because only the API can write to the private Redis; raw tokens can outlive their job in Redis's AOF until it is rewritten (they expire within 24 h and are single use); a resend counts against the cooldown even if Redis was down and nothing was queued; a reset request whose first attempt fails is retried by the API's own worker, which waits if the API machine auto-stops meanwhile (the user can ask again); argon2 runs inside the reset transaction (throttled to 10 per 15 minutes per address).
- **Known limit:** access tokens are stateless JWTs, so one issued before a password reset stays valid until it expires (at most 15 minutes) although every refresh token is revoked. Revisit with step 15 (a per-user token version checked at the socket handshake and by the JWT strategy, or a short deny list).

Auth implementation notes (step 4):
- **Rotation and reuse.** Each refresh locks the presented row (`SELECT … FOR UPDATE`), inserts its successor in the same family and marks the old row revoked, all in one transaction. A revoked token presented again counts as reuse: the family is revoked and the error is thrown only after that commit. Logout takes the same lock, so a refresh in flight cannot leave a live token behind. There is no grace window yet, so two tabs refreshing at the same moment, or a retry after a lost response, log the user out (F8, step 6).
- **Login limits** count failed attempts only (`LoginAttemptLimiter`, Redis): 5 per 15 minutes per address and account, and 50 per hour per account across all addresses. A success clears that address's count. A stranger's wrong passwords therefore block the stranger, not the owner; the per-account ceiling stops guessing spread over many addresses. Requests are also limited per address (`default` throttler).
- **Accepted for now.** `register` answers `CONFLICT` for a taken email, which reveals that the account exists; it is throttled to 5 per hour per IP (F9, deferred to step 24).

**Uploads** (REST because of multipart; ≤ 5 MB, jpeg/png/webp/heic; sharp re-encodes to WebP and strips EXIF)
| Method | Path | Notes |
|---|---|---|
| PUT | `/me/avatar` | Own avatar. |
| DELETE | `/me/avatar` | |
| PUT | `/dogs/:id/photo` | Owner only. |
| DELETE | `/dogs/:id/photo` | Owner only. |

**Privacy** (REST because it is a file download)
| Method | Path | Notes |
|---|---|---|
| GET | `/me/export` | JSON download: profile, dogs, friends, requests, blocks, reports filed, conversations and messages, plus signed photo URLs. Throttled to 1 per hour. Allowed while unverified. |

**Admin** (🔒 verified + role `admin`)
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/reports?status=open\|reviewed\|dismissed&cursor=` | Cursor-paginated, newest first. Includes reporter and reported user summaries (id, display name, email), plus how many open reports the reported user has. |
| GET | `/admin/reports/:id` | One report with full details. |
| PATCH | `/admin/reports/:id` | `{ status: 'reviewed'\|'dismissed'\|'open' }`. Sets `reviewed_by` and `reviewed_at`. Every change is written to the structured log as an audit event. |

Non-admins get **404** (not 403) on `/admin/*`, so they cannot tell the admin area exists. There is deliberately no endpoint for assigning roles. The admin is seeded by `scripts/seed-admin.ts` from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The script is idempotent: it creates the user or promotes an existing one, and marks the email verified. In production it runs once with `fly ssh console -C "node dist/scripts/seed-admin.js"`.

### 5.3 Demo account protection

For accounts with `is_demo = true`:
- Password reset, password change and `deleteAccount` are refused with `DEMO_ACCOUNT`.
- Everything else works normally, including editing profiles and dogs and chatting.
- All demo data is restored every night (step 23).

---

## 6. WebSocket events (Socket.IO)

Clients connect **directly** to the API at `NEXT_PUBLIC_SOCKET_URL` with `transports: ['websocket']` and `auth: { token: <access JWT> }`. CORS allows only the web origin.
- **Handshake:** the server checks the JWT and joins the socket to room `user:{id}`.
- **Token expiry:** the server emits `auth:expired` and disconnects. The client refreshes the token over REST and reconnects.
- **Types:** event names and payloads are typed in `packages/shared-types/src/events.ts` and shared by both sides.

Every client → server handler has `@RequireVerifiedEmail()`, and the coverage test checks gateways as well as controllers and resolvers. The web client only opens the socket once the user is verified, because an unverified account has no social events to receive.

### Client → Server
| Event | Payload | Ack | Notes |
|---|---|---|---|
| `walk:position` | `{ lat, lng, accuracyM }` | `{ nearby: NearbyWalker[], expiresAt }` or `{ error }` | Requires an active session. The server throttles to one per `POSITION_MIN_INTERVAL_S` and rejects `accuracyM > 500`. The true position is fuzzed, then stored. |
| `typing` | `{ conversationId }` | — | Relayed only to a participant who is a friend and not blocked. Throttled. |

### Server → Client
| Event | Payload | When |
|---|---|---|
| `walk:expired` | `{ sessionId }` | The sweeper removed the session. |
| `walk:ended` | `{ sessionId }` | The walk was stopped from another device or tab. |
| `friend-request:new` | `FriendRequestPayload` | Someone sent me a request. |
| `friend-request:accepted` | `{ requestId, friend: UserSummaryPayload }` | My request was accepted. |
| `friendship:removed` | `{ userId }` | Unfriended, or blocked (the payload does not say which). |
| `message:new` | `MessagePayload` (with `clientId` for the sender's own tabs) | New message in one of my conversations. |
| `message:read` | `{ conversationId, userId, lastReadMessageId }` | The other participant read up to a message. |
| `typing` | `{ conversationId, userId }` | |
| `auth:expired` | — | The access token expired, so the client should refresh and reconnect. |

Socket payload shapes match the corresponding GraphQL types, so the client can write them straight into the Apollo cache.

```ts
// NearbyWalker (packages/shared-types)
type NearbyWalker = Readonly<{
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  position: { lat: number; lng: number };   // fuzzed
  distanceBucket: 'lt_500m' | '500m_1km' | '1km_2km';
  relationship: 'none' | 'pending_out' | 'pending_in' | 'friends';
  dogs: ReadonlyArray<{ id: string; name: string; breed: string; size: DogSize;
                        sociability: DogSociability; photoUrl: string | null }>;
}>;
```

---

## 7. Frontend (Next.js App Router PWA)

- **Stack:**
  - Next.js (App Router, TypeScript strict, `output: 'standalone'`), React 19, Tailwind CSS.
  - **Design system (step 5):** shadcn/ui components on Radix primitives, styled through design tokens (CSS variables) so the palette and type can change in one place. Light and dark themes (system preference + toggle). Visible focus states, AA contrast and ≥ 44 px touch targets. A dev-only `/design` page shows every component and state.
  - **Apollo Client** with `graphql-codegen` (client preset, typed documents).
  - react-hook-form + zod (schemas from `shared-types`).
  - **Serwist** (`@serwist/next`) for the service worker.
  - `maplibre-gl` through `react-map-gl/maplibre`.
- **Rendering model.** The access token lives **in memory only**, so the server has no user session to render with. As a result:
  - `(public)` routes are Server Components: landing, login, register, forgot/reset password, verify-email, privacy notice.
  - The `(app)` layout is a Client Component boundary that mounts `AuthProvider`, `ApolloProvider` and `SocketProvider`.
  - Authenticated screens render on the client. This is deliberate: it keeps tokens out of server memory and avoids an SSR auth layer the MVP doesn't need.
- **Map is client-only.** `features/map/walk-map.tsx` (step 6a) is a `'use client'` component loaded with `next/dynamic(() => import(...), { ssr: false })` from a client wrapper, because MapLibre needs `window` and WebGL. Map data (markers, sheets) is plain React state that can be tested without the map.
- **Rewrites and headers.** `next.config.ts` does three things:
  - rewrites `/graphql` and `/api/v1/:path*` to `API_INTERNAL_URL`
  - sets security headers (CSP: `connect-src` self + socket origin + tile origin; `img-src` self + storage origin + tiles; `worker-src 'self'`, because MapLibre's worker is served as a same-origin asset)
  - configures `images.remotePatterns` for the storage origin
- **PWA.**
  - `app/manifest.ts` (installable) and `app/sw.ts` (Serwist).
  - The service worker precaches the app shell and serves an offline fallback page.
  - **API and GraphQL responses are never cached** (network-only).
  - Push handlers are added post-MVP.
- **Tiles:** [OpenFreeMap](https://openfreemap.org) vector tiles of OSM data. No API key is needed, and it allows production use. The public `tile.openstreetmap.org` usage policy forbids heavy app traffic, so it is only a dev fallback. OSM attribution is always shown.
- **Screens:**
  - Mobile-first tabs: Map (home), Friends, Messages, Profile/Dogs, Settings (privacy, export, delete account).
  - Auth screens: Forgot password (`/forgot-password`, linked from `/login`), Reset password (`/reset-password#token=`), Verify email (`/verify-email#token=`). The token is in the fragment and is removed from the address bar on load (`history.replaceState`); these pages send `Referrer-Policy: no-referrer` (header and meta tag).
  - Until the email is verified, the Map, Friends and Messages tabs show a `VerifyEmailGate` ("Verify your email to meet other owners") with a resend button. Profile, Dogs and Settings work fully. The gate is a UI convenience; the API enforces the rule.
- **Walk UX:**
  - A "Start walk" bottom sheet (duration, visibility, short privacy explainer).
  - A countdown chip with Extend and Stop buttons.
  - `navigator.geolocation.watchPosition` with a 15 s heartbeat, and a stale indicator when no fix has arrived.
  - Tapping a marker opens a user sheet with owner and dog cards and a **"Say hi"** button, which sends a friend request with an optional note.
- **Data layer:**
  - Apollo `authLink` adds the in-memory token.
  - The `errorLink` refreshes once on `UNAUTHENTICATED`, sharing a single in-flight refresh, then retries.
  - REST calls (auth, uploads, export) go through a small typed fetch wrapper with the same refresh logic.
  - Socket events update the Apollo cache (`cache.modify` / `writeQuery`), so there is no separate client store.

---

## 8. Deployment (Fly.io)

| Component | Production | Local (Docker Compose) |
|---|---|---|
| Web | Fly app `pawmap-web`: Next.js standalone server. Rewrites go to `http://pawmap-api.flycast:3001` (a build arg: Next compiles rewrites into the build). | `pnpm dev` (`next dev`) or the `web` service in profile `full` |
| API | Fly app `pawmap-api`: NestJS, 1+ machines, `release_command` runs TypeORM migrations. A public HTTPS service for the Socket.IO origin, plus a private plain-HTTP port 3001 for Flycast (the public service's `force_https` would redirect Flycast requests on port 80). | `pnpm dev` or the `api` service in profile `full` (after the one-shot `migrate` service) |
| Notifications | Fly app `pawmap-notifications`: worker with only a private Flycast address and an internal `/health` check | `pnpm dev` or the `notifications` service in profile `full` |
| Postgres + PostGIS | **Neon** free tier (supports PostGIS), AWS `eu-central-1` (Frankfurt), the **direct** (non-pooled) connection string. Fly Managed Postgres is the alternative. | `postgis/postgis:17-3.5` |
| Redis | **Self-hosted `redis:7.4` on a Fly Machine with a 1 GB volume** (`pawmap-redis`, `fly/redis/Dockerfile`: password, AOF on, `noeviction`, `maxmemory 160mb`). Private network only (`pawmap-redis.internal`, IPv6, hence `?family=6` in `REDIS_URL`). BullMQ's blocking and polling commands are expensive on per-request-billed Redis. Upstash on a fixed-price plan is the alternative. | `redis:7-alpine` with `noeviction` |
| Object storage | Tigris via `fly storage create` (S3 API): private bucket `pawmap-uploads`, credentials set as secrets on `pawmap-api` | `cgr.dev/chainguard/minio` (MinIO stopped publishing community images in 2025; Chainguard builds it from source) |
| Email | **Resend** (HTTP API) sending from a verified domain (SPF + DKIM records) | `axllent/mailpit` (SMTP :1025, web UI :8025) |
| Secrets | `fly secrets set` per app: JWT keys, `DATABASE_URL`, `REDIS_URL`, S3 creds (api); `REDIS_URL`, `RESEND_API_KEY`, `MAIL_FROM` (notifications); `REDIS_PASSWORD` (redis); `ADMIN_EMAIL`, `ADMIN_PASSWORD` (api). The web app has none: `API_INTERNAL_URL` and the `NEXT_PUBLIC_*` vars are build args in `fly/web.toml`. | `.env` per app (git-ignored) + `.env.example` |

Each Dockerfile is built from `turbo prune <app> --docker` output (plus the root `tsconfig.base.json`, which prune leaves out), with multi-stage builds and a non-root runtime user. The Node apps' runtime gets `pnpm deploy --prod` dependencies and `dist/`; the web gets Next's standalone bundle. The build context is the repo root. CI/CD workflows are in §10.6.

**Sizing and cost (checked at step 3, Oct 2026).**
- Every machine is `shared-cpu-1x` with 256 MB and 512 MB swap, in `fra`.
- Web and API auto-stop when idle (`min_machines_running = 0`) and start on the next request.
- Redis and, since step 9, the notifications worker are always on.
- IPs: shared IPv4 only, no dedicated IPv4.
- Estimate: about $4–5 a month at portfolio traffic (mostly the Redis machine and its volume), and about $12–13 if every machine ran all month. Neon and Tigris stay within their free tiers.

**The worker runs always-on (decided in step 9).** Fly starts a stopped machine only for a request through its proxy, and BullMQ jobs sit in Redis, so an auto-stopped worker would not see them. The alternative, the API pinging `http://pawmap-notifications.flycast/health` after enqueueing, was rejected: Fly stops the machine again when proxy traffic stops, not when the queue is empty, so retries delayed by backoff (and with them the dead-letter path) could wait until the next email; it also couples the API to Fly networking. `fly/notifications.toml` sets `auto_stop_machines = "off"` and `min_machines_running = 1`, about +$2–3 a month.

**Domain (decided 2026-12-26).** The web app lives at `https://caniva.app` (Cloudflare Registrar and DNS). The records are DNS only (grey cloud), so TLS ends at Fly, which issues the certificates (`fly certs add` for `caniva.app` and `www.caniva.app` on `pawmap-web`). `.app` is on the HSTS preload list, so the domain works only over HTTPS. The API's `WEB_ORIGIN` is `https://caniva.app`; it builds the emailed links, and nothing else in the API depends on the origin: there is no CORS (the browser only talks to the web origin), the refresh cookie is host-only, and the CSP lists `'self'`. `next.config.ts` 301-redirects pages on `pawmap-web.fly.dev` and `www.caniva.app` to the same path on the apex, matching the exact `Host` so health checks (sent to the machine address) and localhost are untouched. `/api/v1/*`, `/graphql`, `/_next/*` and `/serwist/*` are not redirected: a 301 would turn a POST into a GET, and an installed PWA on the old host must still update its service worker. Cookies and `localStorage` are per host, so someone signed in on the old host signs in once more on `caniva.app`. The deploy smoke tests hit `caniva.app` and check that the old host redirects and still proxies the API.

**Email in production** goes through Resend from `Caniva <no-reply@caniva.app>` (`MAIL_TRANSPORT` and `MAIL_FROM` in `fly/notifications.toml`, `RESEND_API_KEY` as a secret). The domain is verified in Resend (region `eu-west-1`) with SPF and the return path on `send.caniva.app`, DKIM on `resend._domainkey.caniva.app`, and a DMARC record on `_dmarc.caniva.app`. `MAIL_TRANSPORT = "disabled"` stays available: every email then fails permanently into the dead-letter queue.

**Naming (decided 2026-12-26).** The product was renamed from pawmap to Caniva. Only user-facing text changed: UI copy, page titles and meta tags, the PWA manifest, email templates, the sender display name in `MAIL_FROM` defaults, the Swagger title and the docs. These identifiers keep `pawmap` on purpose, because renaming them would break deployments, sessions or saved preferences, or would cost a migration for nothing a user sees:
- Fly apps (`pawmap-web`, `pawmap-api`, `pawmap-notifications`, `pawmap-redis`), their `*.fly.dev` / `*.flycast` / `*.internal` hostnames and the Tigris bucket `pawmap-uploads`. The domain is described under "Domain" above.
- The repo name, the root package name and the `@pawmap/*` workspace scope.
- Database and local credentials (`pawmap` user, password and database in compose, CI and `.env.example`; MinIO `pawmap` / `pawmap-local-only`), the compose project name and local image tags.
- Browser storage and cookies: `pawmap-theme`, `pawmap-last-position`, the Web Lock `pawmap-refresh` and the `pawmap_refresh` cookie, so existing sessions and preferences keep working.
- Internal Redis names (`pawmap:user-rate-limit`, ioredis connection names), the `X-Pawmap-Job` mail header, and test-fixture hosts (`pawmap.example`, `pawmap.test`, `pawmap.invalid`).

---

## 9. Implementation order

Each step fits in one focused session and ends with a green CI run and a single conventional commit. From step 3 onward, every merge to `main` deploys to production.

**Phase A — Foundations.** The learning topics TypeORM, JWT and GraphQL are covered first, by building the real infrastructure and auth with them. They come up in steps 2, 4, 7 and 8, in that order: TypeORM foundations (2), entities and JWT auth (4), the GraphQL foundation (7), then TypeORM relations with GraphQL field resolvers (8).

| # | Step | Learning focus | Scope | Done when | Commit |
|---|---|---|---|---|---|
| 0 | **Plan** ✅ | — | This document, ADRs, `CLAUDE.md`. | Committed (`8865ac6`, rev. 4 follow-up). | `docs: …` |
| 1 | **Turborepo scaffold** ✅ | Turborepo | pnpm workspaces + `turbo.json` pipelines. All packages are ESM (NestJS 12 is ESM-only); TypeScript is pinned to `~6.0` until typescript-eslint supports 7. `tsconfig.base.json`, ESLint (typescript-eslint strict), Prettier. `packages/shared-types` (zod, constants). `apps/api` Nest skeleton with `/health`. `apps/notifications` Nest application-context skeleton. `apps/web` Next.js App Router skeleton. Vitest in every package (Nest apps use `unplugin-swc`). | `pnpm turbo lint typecheck test build` passes, and a cache hit appears on the second run. | `chore: scaffold turborepo with web, api, notifications and shared-types` |
| 2 | **Local infra + TypeORM foundation + CI** ✅ | **TypeORM** (DataSource, migrations CLI, naming strategy) | `docker/compose.yml` (postgis, redis, minio, mailpit; the `full` profile moves to step 3 with the Dockerfiles). Options live in `data-source-options.ts`, shared by Nest, the tests and the CLI entry `data-source.ts`; migrations are registered explicitly in `migrations/index.ts`. `SnakeNamingStrategy` is our own (adapted from `typeorm-naming-strategies`, which does not support TypeORM 1.x). ioredis 5 (TypeORM's optional peer). The drift check runs both as an integration test (schema builder) and as `db:check` in CI. Zod env config. `infra/db/data-source.ts` (shared by Nest and the CLI), `synchronize: false`, `SnakeNamingStrategy`, migration `0000` (extensions). Migration scripts (`db:generate`, `db:migrate`, `db:check`). Redis provider. `/health/ready`. pino with redaction. REST envelope and filter. Testcontainers harness that runs migrations. `ci.yml` (turbo lint, typecheck, unit, integration, migration drift check). | `/health/ready` is green locally; CI is green with one integration test against PostGIS. | `chore: add docker compose, TypeORM data source and CI pipeline` |
| 3 | **First production deploy** ✅ | Fly, `turbo prune` | Dockerfiles for all three apps. The compose `full` profile (with a one-shot `migrate`, like the `release_command`) and a CI job that builds all three images. The worker gets its internal `/health` server. `fly/*.toml`. Provision Neon, the Redis machine and Tigris. `release_command` migrations. `deploy.yml` (api → notifications → web) with smoke tests. Next.js rewrites to the API and security headers. Review follow-ups F2 and F4 (§9.1). | The public web URL renders, `/api/v1/health/ready` through the rewrite returns 200, and the worker's health check is green. | `ci: deploy web, api and notifications to Fly.io` |
| 4 | **JWT auth — backend** ✅ | **TypeORM** entities, repositories, transactions · **JWT** (access + rotating refresh) | `User` and `RefreshToken` entities and migration (incl. `email_verified_at`, `role`, `is_demo` columns). Repositories behind interfaces. Register and login with argon2id. Access JWT (`sub`, `ev`, `iat`, `exp`) signed with an asymmetric key: RS256, because `jsonwebtoken` (used by `passport-jwt`) has no EdDSA; the public key is derived from `JWT_PRIVATE_KEY`. `passport-jwt` strategy, `JwtAuthGuard`, `@CurrentUser()`. Refresh rotation with reuse detection inside a transaction. Logout. Throttler with Redis storage (our own `RedisThrottlerStorage`, an atomic Lua script, because `@nest-lab/throttler-storage-redis` does not support Nest 12; [ADR 0004](adr/0004-interim-throttler-storage-and-openapi.md)): a `default` per-IP throttler (`Fly-Client-IP`) and an `email` throttler per account named in the body. Swagger for `/auth/*`. Review follow-up F3 (§9.1). | Unit tests: token service, rotation logic. Integration tests: full auth flow; reuse ⇒ family revoked; transactional rollback on failure. | `feat(api): JWT auth with rotating refresh tokens` |
| 5 | **Design system** ✅ | **Tailwind + shadcn/ui** | Tailwind CSS and shadcn/ui set up in `apps/web`. Brand: a friendly, warm, mobile-first look for a dog-owner app. The PR proposes 2–3 palette + typography options to choose from, and the recommended one is implemented as design tokens (CSS variables), so switching later is cheap. Base components: button, input, textarea, select, card, avatar, badge, bottom sheet, dialog, toast, skeleton, tabs (mobile bottom navigation). Dark mode (system preference + toggle). Accessibility: visible focus states, AA contrast, touch targets ≥ 44 px. A dev-only `/design` page (not served in production) showcasing every component and state. **As built:** the chosen palette is "Clay", one brand colour (terracotta `#B4532A`, `#E58A5F` in dark mode) on clay-tinted neutrals, with DM Sans for everything; multi-colour options were rejected as too busy. Tokens are hex CSS variables in `app/globals.css` (`:root` light, `.dark` dark), mapped to Tailwind v4 utilities with `@theme inline`; `tokens.spec.ts` fails if a theme misses a token or a text pair drops below AA (4.5:1, 3:1 for borders and the focus ring). Dark mode uses `next-themes` (class on `<html>`, saved as `pawmap-theme`). Components are shadcn-style, copied into `src/shared/ui/` and built on the `radix-ui` package, with no `dark:` utilities, so tokens alone drive theming. Two deviations from stock shadcn: **select** is a styled native `<select>` (the phone's own picker is easier to use and accessible by default), and the **bottom sheet** is a Radix dialog anchored to the bottom rather than `vaul`. Toasts use `sonner`. Lighthouse accessibility on `/design`: 100 in light and dark (mobile). | `/design` renders every component in light and dark mode; component tests cover the interactive ones; Lighthouse accessibility ≥ 90 on `/design`. | `feat(web): design system with Tailwind and shadcn/ui` |
| 6 | **Auth — frontend + E2E harness** ✅ | Next.js App Router | `(public)` and `(app)` route groups. Login and register forms (shared zod). REST client with single-flight refresh under a cross-tab Web Lock (F8). The rewrite forwards the client address (F5, blocker). `AuthProvider`. Protected `(app)` layout. Serwist and the manifest (app shell + offline page). Playwright setup and the first spec (register → land on home). | E2E passes in CI against the compose `full` profile. **As built (two PRs):** PR A fixed F5 and the F8 server side; PR B is the rest. `(public)` (landing, login, register) are Server Components; `(app)/layout.tsx` wraps its pages in `AuthGate`, which restores the session from the refresh cookie on load (the access token lives in memory only), shows a skeleton meanwhile, and sends an anonymous visitor to `/login?next=…` (`safeNextPath` accepts only in-app paths). `AuthProvider` (root layout) holds one `createAuthSession` per tab as a `useSyncExternalStore` store; `requestJson` unwraps the REST envelope with the shared zod schemas; `authorizedRequest` refreshes once on 401 and retries. Forms use react-hook-form with the shared schemas and a message map (`authFormErrorMap`). Serwist runs through `@serwist/turbopack` (`app/serwist/[path]/route.ts` builds `/serwist/sw.js`; `sw.ts` precaches the shell and `/~offline`, serves it for failed navigations, and sends `/api/*` and `/graphql` to the network only); the manifest and PNG icons are generated by Next. `pnpm.overrides` pins `browserslist` because two copies of `serwist` (one per peer variant) broke the worker's `instanceof` check and with it the offline page. `esbuild` is allowlisted as unbuilt. **Session rules from review:** a refresh failure signs the tab out only on 401/403; an offline or 5xx answer leaves the state `unreachable` with a retry button and no redirect, so a returning PWA user is not logged out by a cold start. Logout asks the API first and stays signed in (with an error) if that fails, because the httpOnly cookie would otherwise sign the next visitor of a shared device in again; a refresh already in flight cannot resurrect the session. The refresh call times out after 15 s so a hung request cannot hold the cross-tab lock. `?next=` is resolved against a placeholder origin and rejected if it contains whitespace, control or backslash characters (`/\t/evil.example` otherwise navigates off-site). **Follow-up (dark-mode report):** `src/instrumentation-client.ts` sets `z.config({ jitless: true })` before hydration, because zod's `new Function` probe was a `script-src` CSP violation on every page; the CSP stays without `'unsafe-eval'`. `e2e/theme.spec.ts` checks the first paint with the JS bundles blocked (only next-themes' pre-paint script can set the class), a live switch of the system setting, and a console free of CSP violations. **When the CSP opens to cross-origin images or tiles (steps 11 and 18), add a cross-origin `NetworkOnly` matcher before Serwist's `defaultCache`, which would cache them with their query-string credentials.** E2E runs in the `e2e` CI job (Chromium desktop and a Pixel 7 viewport) against the compose `full` profile; Playwright sends a unique `Fly-Client-IP` per test so tests do not share the registration limit. | `feat(web): auth screens, rest client and Playwright setup` |
| 6a | **Map preview (UI only)** ✅ | MapLibre GL · CSP for third-party tiles | `/map` in `(app)`: a client-only MapLibre map (`react-map-gl/maplibre`, `next/dynamic` with `ssr: false`) on OpenFreeMap tiles (`positron` in light mode, `dark` in dark mode, following next-themes' `resolvedTheme`) with OpenFreeMap / OpenMapTiles / OpenStreetMap attribution. A "you" marker from one `getCurrentPosition` call, kept in component state only: nothing is sent to the API. If the position is denied, unavailable or unsupported, the map opens on Munich and says why. `?demo=munich` centres on the Marienplatz area and never asks for a position (screenshots, demos). Ten typed fixture walkers (dog name, breed, avatar, owner, "walking for N min") placed around the centre with seeded jitter and labelled "Preview · demo data". A marker opens the dog card in the bottom sheet, with "Say hi" disabled and a coming-soon hint. Mobile-first (Pixel 7). No API changes. | Unit tests: placement (radius and no-overlap properties over 50 seeds), the location hook (demo, granted, denied, unavailable, unsupported), the sheet and the screen with a mocked map. E2E on desktop and Pixel 7: demo render, marker → sheet, no console errors or CSP violations, denied and granted geolocation; the tile origin is routed to an offline stand-in style, so CI never depends on OpenFreeMap, and one test with real tiles runs locally only. Screenshots of `/map?demo=munich` from production in `docs/screenshots/`. **As built:** the CSP gains only `https://tiles.openfreemap.org`, in `connect-src` (style, tiles, glyphs) and `img-src` (sprites). MapLibre 6 finds its worker next to its own module, which the bundle moves, so `walk-map.tsx` calls `setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url))`: Turbopack emits the worker as a same-origin asset and `worker-src` stays `'self'` (no `blob:`), with no inline script or eval (see F10). The step 6 note is resolved: the service worker sends every cross-origin request to the network only (`isNetworkOnly` in `config/pwa.ts`). The web Dockerfile now copies `public/` (the standalone output does not; the avatars are its first files). The E2E fixture sends `Fly-Client-IP` only on the app's own API calls: as `extraHTTPHeaders` it went on cross-origin requests too and forced a CORS preflight that OpenFreeMap refuses and real browsers never send. The demo centre is about 100 m south-east of Marienplatz so the "you" dot does not cover the map's city label, and the sheet focuses the card itself on open. From review: a "Show Munich instead" button while locating (Chrome starts the geolocation timeout only after permission is granted, so an ignored prompt never answers), one always-mounted `role="status"` region for location messages, a map error boundary whose "Try again" reloads (a failed lazy chunk stays failed), 44 px MapLibre controls, and privacy rule 10 (§1.2: the tile provider sees the map area). `scripts/map-screenshots.ts` (`pnpm --filter @pawmap/web screenshots:map`) logs in with an existing account from the gitignored `apps/web/.env.screenshots`. **Follow-up (locating UX):** the map renders at once while locating, centred on the last found position or Munich, with "Finding your location…" in the status pill; a fix moves the camera there (`fitBounds`, a jump under `prefers-reduced-motion`). "Show Munich instead" appears only after 8 s without a fix (`LOCATE_GIVE_UP_MS`); a denied permission goes straight to Munich with its explanation. The last position is kept in `localStorage` (`pawmap-last-position`) **rounded to two decimals (about 1 km)**, read with zod inside try/catch, and never sent anywhere. | `feat(web): map preview with demo walkers (step 6a)` |
| 7 | **GraphQL foundation + own profile** ✅ | **GraphQL** code-first (Apollo, models, inputs, resolvers, guards, error codes) | `GraphQLModule` (Apollo driver, `autoSchemaFile: src/schema.gql`, `csrfPrevention`, sandbox outside production). `GqlAuthGuard` and GraphQL-aware `@CurrentUser`. `ZodValidationPipe`. `formatError` → `extensions.code`. Depth and complexity limits. `GqlThrottlerGuard`. `Me` model, `me` query, `updateMe` mutation. Web: Apollo Client with auth and error links, codegen, profile view and edit screens. CI: schema and codegen drift checks. | Resolver unit tests. GraphQL integration tests over HTTP (auth required, validation errors → `BAD_USER_INPUT`, depth limit rejects). Component tests with MSW GraphQL handlers. **Must hold (review):** `GqlThrottlerGuard` keys GraphQL on the same F5 `clientIp` as REST (tested); Apollo Client refreshes through the step 6 session manager, not a second implementation; the `{ __typename }` smoke check in `deploy.yml`; schema and codegen drift checks in CI; the System / Light / Dark switch on the profile screen; `UpdateMeInput` accepts only `displayName`, `bio` and `interests` (role, email, emailVerified and unknown fields → `BAD_USER_INPUT`, nothing written); interests only from `INTERESTS`, at most `INTERESTS_MAX`, no duplicates; HTTP batching off and aliases counted by complexity (100 aliased `me` fields rejected); `updateMe` limited per user (20 / min); the profile renders the bio as plain text only. **As built (two PRs; PR A is the API):** `@nestjs/graphql` and `@nestjs/apollo` 14.2 support Nest 12, so no interim workaround was needed. They require Apollo Server `^5` (deprecated, end of life 2027-06-10; v6 needs graphql 17, which `@nestjs/apollo` does not support yet), so the API is on `@apollo/server` 5.5 with graphql 16 (Apollo Server 5 does not accept 17); revisit with the next `@nestjs/apollo` major (follow-up F12, which also retires the accepted `@graphql-tools/utils` advisory by 2027-03-01). Options are one pure function (`common/graphql/graphql-options.ts`): the schema is built in memory and sorted, `csrfPrevention`, `allowBatchedHttpRequests: false`, introspection, the local Sandbox and "did you mean" hints only outside production, no stack traces. `formatError` (`gql-error.mapper.ts`) follows `originalError` to the root cause: a resolver or guard error gets the REST mapping (`toHttpError`), so a `DomainError` keeps its code and message and anything unexpected is a logged, generic `INTERNAL_SERVER_ERROR`; a request error (parse, validation, variables, depth, complexity, whose root is a `GraphQLError`) becomes `BAD_USER_INPUT`. Documents are capped at 2 000 lexical tokens (`parseOptions.maxLexicalTokens`), before any rule runs. Depth is a validation rule (`depth-limit.rule.ts`: a root field is depth 1, named fragments are followed and each is measured once per document, inline fragments and introspection fields add none; review found that without that memo a 1 KB fragment fan-out took seconds of CPU per request, before auth or throttling); complexity is a plugin on `graphql-query-complexity` (each field 1, root fields that read the DB `DB_FIELD_COMPLEXITY = 10`, every alias and fragment occurrence counted, budget 500; the library's own 10 000-node cap stops a fan-out there too; a test fails if a root field has no explicit `complexity`). `GqlThrottlerGuard` replaces the stock app guard for REST and GraphQL (it reads `req`/`res` from the GraphQL context; over the limit it throws `RATE_LIMITED`); the `email` throttler skips GraphQL. The per-user `updateMe` limit is `@RateLimitPerUser` (`UserRateLimitGuard`, after `GqlAuthGuard`, in the same Redis storage), because the app guard runs before authentication. `Me.emailVerified` comes from the account, not the token. Display names and bios refuse C0/C1 control characters and bidirectional overrides and isolates (`shared-types/src/schemas/text.ts`; a bio keeps tabs and line breaks), because NUL made Postgres answer with a 500 and overrides spoof how a name reads; registration shares the display-name rule. `Interest` and `UserRole` are GraphQL enums built from the shared lists. `UpdateMeInput` is checked three times: the GraphQL input type has no other fields, `updateMeInputSchema` is a strict zod object, and the repository writes the three profile columns by name. The schema drift check is an integration test (`test/graphql/schema-drift.int-spec.ts`) that boots the full `AppModule` and compares with the committed `src/schema.gql`; `pnpm --filter @pawmap/api schema:generate` rewrites the file. Vitest aliases `graphql` to its CommonJS build, which Node, Nest and Apollo load, because Vite would otherwise load `index.mjs` for our sources and graphql refuses types from two copies. **As built (PR B, web):** Apollo Client 4 with one link of our own (`shared/graphql/auth-link.ts`): it adds the in-memory access token and, when a result carries `UNAUTHENTICATED`, asks the session for a new token and retries the operation once. The session manager gained `getAccessToken()` and `refreshAccessToken()`, which run through the same single-flight, Web-Locked coordinator as the REST retry, so a GraphQL and a REST refresh in flight together are one request; a failed refresh returns the original error and the session alone decides between signed out (401/403) and offline. `AppShell` (inside `AuthGate`) creates one client per signed-in session, so a logout drops the cache with it, and holds the bottom navigation (Home, Map, Profile); the map screen fills the space above it (`h-full` instead of `h-dvh`). Codegen: the client preset reads `apps/api/src/schema.gql` into `apps/web/src/graphql/generated` (`pnpm turbo codegen`, `enumsAsTypes`, committed; CI regenerates and fails on any difference). `/profile` shows the own profile (bio as React text with `whitespace-pre-line`, so markup shows as markup), edits it with `react-hook-form` and the shared `updateMeInputSchema` (interest chips stop at `INTERESTS_MAX`), maps `extensions.code` to messages (the API's text for `BAD_USER_INPUT`, a slow-down hint for `RATE_LIMITED`, a generic one otherwise), and has the System / Light / Dark switch under Appearance. `FormField`, `FormAlert` and `lengthMessage` moved to `shared/forms` for the auth and profile forms. MSW 3 serves GraphQL from `msw/graphql` with handlers bound to one endpoint (`graphql.link(url)`). `deploy.yml` also smoke-tests `{ __typename }` through the web rewrite. | `feat: GraphQL foundation with own profile` |
| 8 | **GraphQL relations: dogs** | **TypeORM** relations · **GraphQL** field resolvers + DataLoader | `Dog` entity (ManyToOne `User`) and migration. `myDogs`, `createDog`, `updateDog`, `deleteDog` (owner checks). `Dog` model. DataLoader factory (`dogsByOwnerId`), ready for `UserProfile.dogs`. Shared enums (breeds, temperaments, sizes). Web: dog list, form and card components. | An integration test asserts **one** SQL query for N owners' dogs (TypeORM query counter). Ownership is tested (`NOT_FOUND`, so another owner's dog ids reveal nothing). E2E covers adding a dog. **Must hold (review):** only the owner updates or deletes a dog, and another owner gets `NOT_FOUND` with nothing changed; inputs validated by the shared zod schemas (name, breed, birth date not in the future, size enum), unknown fields refused; at most `DOGS_PER_OWNER_MAX` dogs per owner, server-side; DataLoaders created per request; list fields paginated and priced; account and dog deletes clean up rows (FK decided in the migration); no query path to other owners' dogs. **As built (PR A, API):** `DogEntity` has a plain `ownerId` column (filtered and grouped without loading the user) and a `@ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })` `owner: Relation<UserEntity>` on the same `owner_id` column, which exists for the foreign key and is never loaded; there is no inverse `OneToMany` (nothing uses it). Migration `AddDogs` (0004) documents the delete decisions: `owner_id ON DELETE CASCADE` (an account's dogs go with it), nothing references `dogs` yet, and the photo object is step 11's. `DogModel` lists seven fields (no owner, owner id or photo key); a schema test asserts the only fields returning `Dog` are `myDogs`, `createDog`, `updateDog` and `DogConnection.items`. **Contract change:** `myDogs` is a connection, `myDogs(first: Int = 10, after: String): DogConnection!`, priced by `connectionComplexity` (`10 + first × selection`, so six aliased full pages exceed the 500 budget; the estimate runs before argument validation, so `first` is clamped to 1–10 there, because review showed a `myDogs(first: -100000)` alias otherwise subtracted enough to let the other fields through); `first` is 1–`DOGS_PER_OWNER_MAX` (10). `createDog` for an account deleted while its token is still valid is `NOT_FOUND` (foreign-key violation mapped), not a 500. Cursors are opaque (`base64url` JSON, `common/graphql/connection.ts`) and validated on the way back: anything not ours is `BAD_USER_INPUT`. The owner's dogs are loaded whole (at most 10) and paged in memory; long lists (friends, messages) page in SQL. **Ownership** is one statement, `UPDATE`/`DELETE … WHERE id = $1 AND owner_id = $2`, so there is no check-then-write window, and a missing or foreign dog get the same `Dog not found`. **Cap:** `createDog` runs in a transaction that first takes `pg_advisory_xact_lock` on `dogs:<ownerId>`, then counts and inserts, so 15 concurrent creates leave exactly 10 rows. **Validation:** `shared-types/schemas/dog.ts` (strict objects; birth date an ISO calendar date, not after today in UTC+14, so an owner anywhere can add a puppy born today, and within `DOG_AGE_MAX_YEARS`; temperaments unique, at most `TEMPERAMENTS_MAX`; `dogIdSchema` keeps a malformed id out of SQL). Breeds (`BREEDS`, with `mixed` and `other`) and temperaments are text columns checked against the shared lists; size and sociability are Postgres enums. Each dog mutation is limited to 20 per account and minute. **DataLoader:** `createGraphqlOptions` takes `createLoaders`, and Apollo's `context` factory calls it for every request (`{ req, res, loaders }`); `DogLoadersFactory` (exported by `DogsModule`, injected into the GraphQL module) builds `dogsByOwnerId`, whose batch is one `owner_id IN (…)` query regrouped in key order. `myDogs` reads through it, and the test-only `testOwners { dogs }` resolver (`test/support/owners-test.resolver.ts`, asserted absent from `schema.gql` and `AppModule`) uses it for the N+1 test. **Query counting:** `test/support/query-counter.ts` wraps `dataSource.logger`, which TypeORM's Postgres query runner calls for every statement whatever the `logging` option; for 1, 5 and 20 owners the whole request is exactly one statement, a `SELECT … FROM "dogs"`. Mutation checks (each made the named test fail, then reverted): a loader querying per owner, writes without `owner_id`, no advisory lock, and one loader shared across requests (caught by a list → create → list test). **As built (PR B, web):** "Your dogs" is a section of `/profile` (`features/dogs/`): cards, an add and edit form, and removal behind an `alertdialog`. The form validates with the shared `createDogInputSchema`, reached from the input shapes by a typed `transform().pipe()` (an unpicked select is a missing field, an empty date `null`); zod 4 lets a schema-level `refine` message win over a form's error map, so the birth date messages in `shared-types` are written for people and the API returns the same text. Server answers next to the form: `BAD_USER_INPUT` shows the API's message without the `Invalid input:` prefix, `CONFLICT` says the 10-dog limit in words, `RATE_LIMITED` asks to wait, and `NOT_FOUND` on `createDog` (account gone) asks to sign in again. At 10 dogs the add button becomes a hint. Every value is React text (a name with markup shows as written, unit and E2E tested). **Cache:** `myDogs` is asked for without arguments (a full page of 10 is every dog), so `nextCursor` is always null and there is no "load more"; `createDog` appends its result with `cache.updateQuery`, `updateDog` updates `Dog:<id>` through normalisation, and `deleteDog` evicts `Dog:<id>` (and `gc`), so none refetches the list (tests count `MyDogs` requests, and mutation checks without the append or the evict fail them). **Gone elsewhere:** an edit or removal answered with `NOT_FOUND` evicts the dog, closes the form or dialog, shows "<name> was already removed, maybe in another tab." and refetches the list once (component test and a two-tab E2E). The interest picker became the shared `ChipPicker` (interests, temperaments), and `SelectField` joins `FormField` in `shared/forms`. From review: the removal dialog disables both buttons while the request is in flight (a double click used to find the dog gone and report it "already removed") and ignores clicks outside; while a form is open, the other dogs' Edit and Remove buttons and "Add a dog" are disabled, so unsaved edits are not swapped away; focus returns to the control that opened a form or dialog, or to the section heading once that control is gone; a create whose list is not cached evicts `myDogs` so it is fetched anew, and the append dedupes by id. | `feat: dog profiles over GraphQL with DataLoader` |
| 9 | **Notifications worker + email flows** | BullMQ | `shared-types/queues.ts` (job names and zod payloads). API `NotificationsQueue` producer. `EmailToken` entity and migration. `/auth/verify-email`, `resend`, `password/forgot`, `password/reset`. Reset revokes all sessions. Worker: `EmailProcessor`, `MailerPort` (SMTP for Mailpit, Resend, in-memory), templates, retries and backoff. Web: forgot, reset and verify screens. Resend domain set up in production. | Worker unit and integration tests (real Redis + BullMQ: retries, idempotent `jobId`, invalid payload rejected). API integration: double-use and expired tokens rejected, enumeration-safe responses. E2E: register → link from the **Mailpit API** → verified; forgot → reset → log in. **As built (PR A, API and worker):** BullMQ 6 with `@nestjs/bullmq` 12 in both apps (`msgpackr-extract` is left unbuilt; msgpackr falls back to JS). Tokens, links, enumeration, rate limits, reset and the dead-letter path are as in §3.3 and §5.2; `RateLimitPerUser` takes several windows. The API's own `password-reset-requests` queue keeps forgot-password free of account lookups. `QUEUE_PREFIX` (default `bull`) lets every integration-test app use its own keys on the shared Redis. Worker env: `REDIS_URL`, `MAIL_TRANSPORT` (`smtp`, `resend`, `disabled`), `SMTP_URL`, `MAIL_FROM`, `RESEND_API_KEY`; pino JSON logs with the shared redaction. Worker integration tests (Redis and Mailpit in Testcontainers) were mutation-checked: without the sent-marker the duplicate test fails, without the dead-letter write the three failure tests fail. The full integration run found that BullMQ's graceful close hung app shutdown when Redis was already down (the step 2 health test); fixed with the connection lifecycle and the forced close (§3.3). Code and security review (agents) led to: login and reset serialised per user; the reset request job fails (and retries) when its email cannot be queued; the dead letters became a capped list; stalls are logged; `url` redaction scoped to `data.url` (a bare `url` key hid every `req.url`). Always-on worker (§8). F9 deferred to step 24. **As built (PR B, web):** `/forgot-password` ("Forgot password?" on `/login`) always shows the same check-your-inbox text, whatever the address; `/reset-password` and `/verify-email` read the token from the fragment through `useLinkToken` (`useSyncExternalStore`: the server render and hydration see no token, the browser then reads it once per mount and strips it with `history.replaceState`, so StrictMode's second pass keeps it). A missing or malformed token, and `INVALID_TOKEN` from the API, show one clear message with the way forward (request a new reset link; resend from the banner). `/verify-email` verifies on open, once, and refreshes a session the tab already holds so `ev` is current. The three pages get `Referrer-Policy: no-referrer` (a header rule after the global one, plus `metadata.referrer`). `VerifyEmailBanner` in `AppShell` (unverified sessions only) resends through `authorizedRequest` and counts down `EMAIL_RESEND_COOLDOWN_S`, also after `RATE_LIMITED`; its message is a polite live region rather than a second `role="status"` on pages that have one. Component tests run against MSW; `e2e/email-flows.spec.ts` reads the links from Mailpit's API (`MAILPIT_URL`, default `http://localhost:8025`): register → verify (banner gone, no fragment left, `no-referrer`), a link used twice, resend (old link dead), forgot → reset → old password refused, new one accepted, address verified, and the forgot answer for an unknown address. CI found a latent race: turbo ran the web `typecheck` (and `lint`) next to `build`, and `next build` first deletes `.next`, including the route types `tsc` reads (`PageProps`); `turbo.json` now runs those two after the web build, which leaves the Docker build (`build` only) unchanged. | `feat: notifications worker with email verification and password reset` |
| 10 | **Verified-email gate** | Nest guards across contexts | `@RequireVerifiedEmail()` + `VerifiedEmailGuard` for `http`, `graphql` and `ws`. `verification-exempt.ts` (all current operations are exempt: auth, health, `me`, `updateMe`, dogs, uploads, export, `deleteAccount`). **The coverage test** (§10.3). Web `VerifyEmailGate`. | Guard unit tests for each context; the coverage test passes and fails on purpose when a decorator is removed. | `feat(api): verified-email gate across REST, GraphQL and WebSocket` |

**Phase B — Features.** Every step ships to production as soon as it is merged.

| # | Step | Scope | Done when | Commit |
|---|---|---|---|---|
| 11 | **Photo uploads + public profiles** | Storage module (S3). sharp pipeline (WebP, max 1024 px, strip metadata, magic-byte check). REST avatar and dog photo endpoints (Swagger). GraphQL `user(id)` 🔒 (null for blocked or unverified targets) with `UserProfile.dogs` through the DataLoader. Profile page for other users. Review follow-up F10 (§9.1). | A unit test shows EXIF GPS removed. Integration tests cover upload to MinIO; an unverified user can edit their own avatar but `user(id)` gives `EMAIL_NOT_VERIFIED`; an unverified target gives `null`. | `feat: photo uploads and public profiles` |
| 12 | **Blocks & reports** | `Block` and `Report` entities. `RelationshipPolicy` (`isBlockedEitherWay`, `areFriends`, `relationshipOf`), which every later module uses. `blockUser`, `unblockUser`, `blockedUsers`, `reportUser` 🔒. UI actions on profiles. | Policy unit tests; block side-effect integration tests. | `feat: user blocking and reporting` |
| 13 | **Admin role & report moderation** *(short)* | `RolesGuard` (role read from DB, 404 for non-admins). REST `/admin/reports` with Swagger. Audit log. `scripts/seed-admin.ts` (verified, idempotent). | Route-table test: 404 for non-admins on every `/admin/*`; list, filter and paginate; `reviewed_by` set; a demoted admin is refused at once; the seed is idempotent. **Must hold:** a server-side admin guard on REST, GraphQL and WebSocket that reads the role from the DB, not only from the JWT; a coverage test that every admin endpoint refuses a normal user with 404, never 2xx; no API path grants the admin role (seed or CLI only); an audit log of moderation actions. | `feat(api): admin role with report moderation endpoints` |
| 14 | **Friends — backend** | `FriendRequest` and `Friendship` entities, plus the raw-SQL partial unique index. Every rule from §5.1. Accept in a transaction. Unfriend. DataLoaders for request senders and receivers. | Resolver unit tests. GraphQL integration covers every `CONFLICT`, `RATE_LIMITED` and `NOT_FOUND` path, plus the concurrent-accept race. | `feat(api): friend requests with intro notes` |
| 15 | **Realtime foundation + friends UI** | Revisit the access-token window after a password reset (§5.2 known limit) together with the handshake auth. Socket.IO gateway, handshake JWT auth, Redis adapter, CORS for the web origin only, `user:{id}` rooms, `Notifier`, typed event map. Web: `SocketProvider` (connects only when verified), friends screens, badge, Apollo cache updates from events. | Integration test: two socket clients, A sends a request through GraphQL, B receives `friend-request:new`. | `feat: realtime gateway and friends UI` |
| 16 | **Walk — sessions & fuzzing** | `fuzzPosition` and distance buckets (pure). Redis session store (§3.2). `giveLocationConsent`, `walkSession`, `startWalk`, `updateWalk`, `stopWalk` 🔒. Expiry sweeper with lock, which emits `walk:expired`. | Fuzz property tests; TTL expiry (shortened TTL in tests); stop leaves no keys behind; unverified → `EMAIL_NOT_VERIFIED`. | `feat(api): walk sessions with TTL and location fuzzing` |
| 17 | **Walk — nearby search** | `walk:position` handler 🔒: throttle, accuracy check, fuzz, `GEOADD`. Nearby query with staleness, visibility, block and friends filters, reciprocity, and enrichment in one SQL query. Review follow-up F1 (§9.1). | Integration matrix: everyone/friends × friend/stranger/blocked × fresh/stale/expired. A log-capture test asserts the true coordinates never appear. | `feat(api): nearby walkers with privacy filters` |
| 18 | **Walk — map UI** | Client-only MapLibre map (`next/dynamic`, `ssr: false`), OpenFreeMap style and attribution, consent screen, start-walk sheet, geolocation heartbeat, countdown chip, markers, handling for permission denied. **The map UI exists since step 6a** (`features/map/`: map, theme-matched style, markers, dog sheet, location fallback, CSP and worker setup); this step replaces the `demo-walkers.ts` fixture with the real nearby walkers (step 17, over the socket), adds consent, the start-walk sheet, the `watchPosition` heartbeat and countdown, and decides whether `?demo=` stays (screenshots, E2E) or goes. **Revisit swipe-to-dismiss (vaul or own gesture):** the step 5 bottom sheet is a Radix dialog without `vaul`, so it closes only with the × button, Escape or a tap on the backdrop, while mobile users of the start-walk and user sheets (steps 18–19) will expect to swipe it down. | Component tests (with a mocked map); E2E covers start and stop with mocked geolocation. | `feat(web): live walk map` |
| 19 | **Walk — say hi from the map** | User sheet (owner, dogs, distance bucket, relationship). "Say hi" → `sendFriendRequest` with a note. Marker states. | Two-context E2E: A and B walk nearby, B sends a request with a note, A is notified. | `feat(web): send friend requests from map markers` |
| 20 | **Messaging — backend** | `Conversation`, `ConversationParticipant` and `Message` entities. `openConversation`, `sendMessage`, `markConversationRead`, `conversations`, `messages` 🔒 with cursors and DataLoaders. `typing` relay. Socket pushes. | Integration tests: non-friend `FORBIDDEN`, unfriended mid-chat `FORBIDDEN`, blocked `NOT_FOUND`, pagination ordering, unread counts. | `feat(api): 1:1 direct messages between friends` |
| 21 | **Messaging — frontend** | Inbox, thread view with infinite scroll upward, optimistic send matched by `clientId`, read ticks, typing indicator. | Component tests; two-context real-time E2E. | `feat(web): inbox and chat` |
| 22 | **GDPR: export & delete** | REST `/me/export` (streamed JSON). GraphQL `deleteAccount`: Redis purge, token revoke, storage cleanup, cascade delete, socket disconnect, cookie cleared; refused for demo accounts. Settings UI and privacy notice. | Integration test: nothing refers to the user afterwards, and the walk and storage objects are gone. | `feat: GDPR data export and account deletion` |
| 23 | **Hardening & portfolio polish** | `scripts/seed-demo.ts` (**pre-verified**, `is_demo`, idempotent, `--reset`), demo protection, nightly `demo-reset.yml`. Swagger and GraphQL docs polish. Lighthouse PWA and a11y ≥ 90. Rate limit review. Dependency audit. README (architecture, screenshots, live link, demo credentials, "privacy by design"). ADRs for walk mode and the API transport split. | CI green; coverage gates met; README complete. | `docs: README, ADRs and demo seed` |
| 24 | **Enumeration-safe registration (F9)** | `register` answers `202` "Check your inbox" for a new and a taken email alike (argon2 hash in both, same timing) and no longer signs in: the verification link or a login does. A taken email gets an "you already have an account" email with a reset link instead. Web: register lands on a "check your inbox" screen; the step 6 E2E changes with it. | Integration: identical responses and only the matching email for new and taken addresses; E2E: register → Mailpit link → verified → signed in. | `feat: enumeration-safe registration` |

**Dependencies:**
- 1→2→3 come first.
- 4 is needed by everything else.
- F5 and F8 (§9.1) must be resolved in step 6, before any auth form ships.
- 5 (design system) must come before every step with web UI: 6–12, 15, 18, 19 and 21–23, so screens are built from its components and tokens.
- 6 (auth frontend) must come before every later frontend step.
- 7 (GraphQL foundation) must come before every GraphQL step: 8, 11, 12, 14, 16, 20, 22.
- 9 must come before 10, because the gate relies on the `ev` claim being settable through verification.
- 10 must come before every social step (11–22), so the coverage test guards each new operation as it is added.
- 12 must come before 13, 14, 17 and 20, because they use `RelationshipPolicy` and reports.
- 15 must come before 16–21, because they need the socket infrastructure.
- 13 blocks nothing, so it can move later if time is short.

### 9.1 Review follow-ups

Findings from code reviews that were deferred to a later step. Each one is resolved in its step's commit, and its row is then marked ✅.

| ID | Found in | Resolve in | Problem | Done when |
|---|---|---|---|---|
| F1 | Step 2 review | Step 17 | Log redaction of `lat`, `lng`, `latitude` and `longitude` (`LOG_REDACT_PATHS`) covers only the top level and one level of nesting, because pino's `*.key` wildcard matches a single level. Query strings are not redacted at all (`req.url` is logged as is). This breaks PLAN §1.2 as soon as coordinates reach a log. | Coordinate keys are redacted at any depth, and coordinate parameters are stripped from logged URLs. The step's log-capture test also logs coordinates nested three levels deep and sends `?lat=…&lng=…`, and asserts that neither value appears in the output. |
| F2 ✅ | Step 2 review | Step 3 | `ci.yml` sets `cancel-in-progress: true` for every ref. Once `deploy.yml` runs after CI on `main`, a quick second merge would cancel the first run, and with it that commit's deploy gate. | Cancellation applies to non-`main` refs only (`cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}`), and runs on `main` queue instead. |
| F3 ✅ | Step 2 review | Step 4 | If `beforeAll` fails in `migrations.int-spec.ts`, `afterAll` calls `destroy()` on an undefined `DataSource` and throws a `TypeError` that hides the real error. | `afterAll` only cleans up what was created (the data source if initialised, the database if created), so the original failure is the one reported. Applied to any new integration spec with the same pattern. |
| F4 ✅ | Step 2 review | Step 3 | The request-log filter is a prefix match on `/api/v1/health`, so it also silences any future route that starts with that prefix (`/api/v1/healthz`, `/api/v1/health-tips`). | The filter matches exactly `/api/v1/health` and `/api/v1/health/ready` (ignoring a query string), with unit tests for both matches and for a lookalike path that is still logged. |
| F5 ✅ | Step 4 | **Step 6 (blocker)** | Per-IP limits key on `Fly-Client-IP`, else `req.ip` (no `trust proxy`). Auth calls reach the API through the web app's rewrite over Flycast, so the API most likely sees the web machine's address. Then every user shares one bucket as soon as step 6 ships forms: 5 registrations per hour for the whole service (demo logins included), and one stranger's failed logins would block the owner again. | The web app forwards the browser's address (`Fly-Client-IP` → `X-Forwarded-For`) on the rewrite. The API sets `trust proxy` for Fly's private network only (`fdaa::/16`) and takes the client address from there; a direct public request cannot spoof it. An integration test shows two clients behind the proxy get separate buckets, and one checked in production confirms it. **As built (step 6):** `next.config.ts` rewrites cannot set per-request headers, so `src/proxy.ts` (Next 16's request hook, matched to `/api/v1/*` and `/graphql`) sets `X-Forwarded-For` from `Fly-Client-IP` and drops anything the browser sent. **Observed in production** (after #7): every request's TCP peer is Fly's proxy at `::ffff:172.16.x.x`, never `fdaa::/16`, so Express `trust proxy` cannot work and was removed. Over Flycast, Fly's proxy sets `Fly-Client-IP` to the calling web machine (`fdaa:…`) and appends it and its own 6PN address to the web's `X-Forwarded-For` (`<browser>, <web>, <proxy>`); on public requests the edge sets `Fly-Client-IP` to the browser. So the API's `clientIp` uses a **public** `Fly-Client-IP` as is; if `Fly-Client-IP` is in `fdaa::/16` (only our machines, a value the edge never lets a public client set), it takes the **first** `X-Forwarded-For` entry, which our web app wrote, if that is a public address; anything else falls back to the peer. The integration test replays the production header shapes. **Checked in production** (read-only, unauthenticated `POST /auth/refresh` calls compared through `X-RateLimit-Remaining`, no test users): through the web app, IPv4 and IPv6 from one machine land in separate buckets, web and direct calls from one address share a bucket, and spoofed `X-Forwarded-For` / `Fly-Client-IP` are ignored. A warning is logged when the address falls back to the peer on `/api/v1` or `/graphql` behind Fly (`FLY_APP_NAME` set), so a silent regression is visible. |
| F6 | Step 4 | Step 23 | Rotated, revoked and expired rows stay in `refresh_tokens` forever (one per refresh, so about 100 a day for an active user). | A periodic cleanup (BullMQ repeatable job or the API's lock-guarded sweeper) deletes rows that expired more than a few days ago, with an integration test. |
| F7 ✅ | Step 4 review | Step 4 | The `email` login throttler counted every attempt, successful ones included, and five bad logins from anywhere locked the owner out for 15 minutes. | Login counts failed attempts only, per address and account (5 / 15 min) with a per-account ceiling (50 / hour); success clears the address's count; login skips the `email` throttler. Integration tests cover successful logins not counting, the owner logging in while an attacker's address is blocked, and the ceiling. The 50 / hour per-account ceiling is a deliberate trade-off: an attacker spreading failed logins over many addresses can still lock the owner out for up to an hour (a distributed lockout). That is accepted, because without the ceiling the same attacker could guess passwords at an unbounded rate. |
| F8 ✅ | Step 4 review | Step 6 | Reuse detection has no grace window. The access token lives in memory, so every new tab refreshes on load; two tabs at once (or a refresh whose response was lost on a flaky mobile network) present the same token twice, and the whole family is revoked. Single-flight refresh helps only within one tab. | Both sides: (1) **web**, the refresh runs under a cross-tab Web Lock (`navigator.locks.request('pawmap-refresh', …)`), so a second tab waits and then uses the new cookie; (2) **API**, a token rotated less than about 20 s ago is not treated as reuse. Only hashes are stored, so the original successor cannot be returned again; instead a new sibling token is issued in the same family, and the reuse rule applies after the grace window. The grace window allows **only one** reuse per token: the first re-presentation inside the window gets a sibling, and any further one counts as reuse and revokes the family, so a stolen token cannot be replayed freely for 20 s. **Web:** `src/shared/auth/refresh-coordinator.ts` shares one in-flight refresh per tab and runs it under `navigator.locks.request('pawmap-refresh', …)`; a Playwright test with two pages in one context reloads both at once and asserts both stay signed in and that the second refresh request starts after the first finished. Tests: two concurrent refreshes both succeed within the window; a third presentation of the same token inside the window revokes the family; reuse after the window still revokes the family. **As built (step 6, PR A, server side):** `REFRESH_REUSE_GRACE_MS = 20 000`; migration 0002 adds `refresh_tokens.grace_used_at`. Rotation, grace and logout first take a transaction-scoped advisory lock on the **family** (`pg_advisory_xact_lock`), because row locks alone do not serialise a grace (which locks the old token) with a logout (which locks the live one). Under it, a token that was *rotated* (has `replaced_by_id`), less than 20 s ago, with no grace used yet, in a family that still has a live token (so a logout or a detected reuse is never undone), gets a sibling and `grace_used_at` is set; anything else is reuse. Three concurrent presentations give 200, 200, 401 with the family revoked. **Sibling revocation (step 6, PR B; migration 0003 adds `refresh_tokens.parent_id`):** a graced token has two live children, its successor and the grace sibling. Rotating either one revokes the other, so the family is back to one live chain at the next refresh. In a browser both tabs share one cookie, so the revoked twin is one nobody holds any more. A thief who presented a stolen token inside the window holds the other twin: if the owner refreshes first, the thief's next refresh is reuse and revokes the family; if the thief refreshes first, the owner's next refresh is reuse and revokes it. Either way the theft ends the session instead of leaving a silent parallel chain. **Remaining trade-off:** until the first of the two children is rotated (at most one access-token lifetime, 15 min, for an active client), both are live. |
| F9 | Step 4 review | Step 24 (deferred in step 9: it needs register to stop signing in) | `register` answers `CONFLICT` for a taken email, so it reveals which accounts exist, unlike the enumeration-safe forgot-password. | Register answers the same either way, and a taken email instead receives an "you already have an account" message with a reset link. |
| F10 | Step 6 review | **Step 11** (before user-generated content is shown to other users) | The CSP's `script-src` allows `'unsafe-inline'` (for Next's inline hydration scripts and next-themes' pre-paint script), so an injected inline script would run once other users' content (profiles, dog names, notes) appears on the page. | `script-src` uses a per-request nonce set in `apps/web/src/proxy.ts` (Next 16 nonce support) instead of `'unsafe-inline'`, and the next-themes script carries the nonce too. An E2E test asserts the CSP has a nonce and no `'unsafe-inline'` in `script-src`, the dark first paint still works, and the console shows no CSP violations. **Map (step 6a):** MapLibre needs no inline script and no eval, and its worker is a same-origin file under `worker-src 'self'`, so the nonce switch does not touch the map; `e2e/map.spec.ts` checks `/map` for CSP violations and must stay green. |
| F11 | Step 7 review | Step 23 (rate limit review) | Per-IP throttling runs as a Nest guard, so it counts only GraphQL requests that reach a resolver. Requests rejected earlier (parse, validation, depth, complexity, token cap) and `{ __typename }` are not limited per IP. Each is cheap now (2 000-token cap, memoised depth rule, complexity node cap), but they are unbounded. | Every `/graphql` request counts against a per-IP bucket before parsing (Express middleware or an Apollo `requestDidStart` hook using the same `clientIp` and Redis storage), with an integration test that a flood of invalid documents is answered with `RATE_LIMITED`. |
| F12 | Step 7 (PR A) | **By 2027-03-01** (CI fails after that date) | The API runs Apollo Server 5 (deprecated, end of life 2027-06-10) because `@nestjs/apollo` 14 requires `^5`, and Apollo Server 5.5.4 caps `@graphql-tools/utils` below 12.0.2, so the audit accepts GHSA-c4qx-w738-7hr3 (high, not reachable here). The exception expires on 2027-03-01 (`.github/audit-exceptions.json`). | `@nestjs/apollo` with Apollo Server 6 support is installed (graphql 17 if it requires it), the advisory is gone from `pnpm audit --prod`, and the exception is removed from `pnpm-workspace.yaml` and `.github/audit-exceptions.json`. If no such release exists by then, the exception is renewed on purpose with a new date and reason. |

---

## 10. Testing & CI

### 10.1 Principles

- **TDD:** each step writes its tests first (red), then the code (green), then refactors.
- **Test shape:** Arrange-Act-Assert, with names that describe behaviour.
- **Real infrastructure in integration tests:** Testcontainers for PostGIS, Redis and MinIO. No mocked databases.
- **Coverage gates (lines and branches)**, enforced in CI per package:

  | Package | Gate |
  |---|---|
  | `apps/api` | 80% |
  | `apps/notifications` | 80% |
  | `packages/shared-types` | 80% |
  | `apps/web` | 70% (map rendering excluded and covered by E2E) |

### 10.2 Per app and layer

| App / layer | Tooling | What is tested |
|---|---|---|
| **shared-types** | Vitest | Zod schemas accept and reject edge cases, including job payloads. Constants stay consistent. Socket event types compile against both apps (type tests). |
| **api — unit** | Vitest + `unplugin-swc` | Services with mocked repositories (friend rules, walk lifecycle, token rotation, deletion orchestration). Pure domain code (`fuzzPosition` via `fast-check` property tests, distance buckets, `RelationshipPolicy`). Guards (`VerifiedEmailGuard` in each of the http, graphql and ws contexts; `RolesGuard`). Pipes and the error mapper. |
| **api — GraphQL resolvers (unit)** | Vitest, Nest `Test.createTestingModule` | Resolvers call the right service with the authenticated user and validated input; models are mapped from domain objects (no entity leakage); field resolvers use the DataLoader. |
| **api — GraphQL (integration)** | Vitest + Testcontainers + supertest `POST /graphql` | Real operations against the full app: auth required, `extensions.code` for every domain error, zod validation → `BAD_USER_INPUT`, depth and complexity limits reject, **DataLoader N+1 guard** (query count with TypeORM logging), cursor pagination, pushes emitted on mutations. |
| **api — REST (integration)** | supertest | Auth flows (cookie rotation, reuse detection), uploads to MinIO (EXIF stripped), export contents, admin endpoints, envelope shape, Swagger document builds. |
| **api — WebSocket (integration)** | `socket.io-client` | Handshake auth, `auth:expired`, `walk:position` ack filtering matrix, typing relay, Redis adapter fan-out across two app instances. |
| **api — persistence (integration)** | Testcontainers PostGIS | Migrations run on an empty DB and are reversible. Constraints hold (partial unique pending index, checks, cascades). Atomic token consumption under concurrency. |
| **api — privacy & security assertions** | Integration | True coordinates are never in Redis, logs or responses. Blocked and unverified users are invisible on every operation. Export is complete. Deletion leaves nothing behind. `/admin/*` returns 404 for non-admins. Tokens are stored only as hashes. Forgot-password responses are identical for existing and unknown emails. **Release-blocking.** |
| **notifications — unit** | Vitest | `EmailProcessor` validates the payload, renders the right template and calls `MailerPort`. Templates render both HTML and text. Adapters map errors to retryable or permanent. |
| **notifications — integration** | Testcontainers Redis + real BullMQ | The producer (API module) enqueues → the worker consumes → the in-memory mailer receives the message. Retries with backoff on transient failure. Idempotent `jobId` (no duplicate sends). Invalid payloads fail permanently without retries. No payload in logs. Graceful shutdown finishes the in-flight job. |
| **web — unit/component** | Vitest + React Testing Library + MSW (REST **and** GraphQL handlers) | Forms and validation messages; Apollo `errorLink` single-flight refresh; REST client refresh; socket event → Apollo cache updates; `VerifyEmailGate`; walk countdown; user sheet states. Client components only; MapLibre is mocked (jsdom has no WebGL). |
| **web — server components & routing** | Playwright | Public pages render, the `(app)` redirect when signed out, rewrites reach the API, headers and CSP are present, the service worker registers. |
| **E2E** | Playwright (Chromium + mobile WebKit viewport) against the compose `full` profile (web + api + notifications + infra) | Register → verify gate → add a dog while unverified → verify through the **Mailpit API** (which proves the API → BullMQ → worker → SMTP path) → map unlocks. Forgot → reset. Demo login without email. **Two browser contexts with `setGeolocation`** walk nearby, see each other, send and accept a friend request. Real-time DM. Block hides the user from the map. Delete account. |
| **Smoke (prod)** | `deploy.yml` | `/api/v1/health/ready` through the web rewrite, a GraphQL `{ __typename }` query, the worker health check. |

### 10.3 Verified-email coverage test

`apps/api/test/security/verified-email-coverage.int-spec.ts` boots the full `AppModule` and uses `DiscoveryService`, `MetadataScanner` and `Reflector` to list:

- every **REST** route (method + path),
- every **GraphQL** root operation (`Query.*`, `Mutation.*`) from resolver metadata, **cross-checked against the generated schema's root fields**, so no operation can escape discovery,
- every **`@ResolveField`** on the own-data types `Me` and `Dog`, so that an exempt root operation cannot expose another person's data through a field,
- every **Socket.IO** `@SubscribeMessage` handler.

**Pass condition:** each item has `REQUIRE_VERIFIED_EMAIL` metadata (on the handler or its class), or is listed in `verification-exempt.ts` using ids like `http:GET /api/v1/health`, `gql:Query.me` or `ws:walk:position`.

The test **also fails** if:
- the allowlist contains a social operation (`user`, friends, friend requests, walk, conversations, messages, blocks, reports, `/admin`),
- the allowlist has stale entries.

**Behaviour check:** an unverified user calls one operation from each gated group and gets `EMAIL_NOT_VERIFIED` (403 on REST, `extensions.code` on GraphQL, an ack error on WS). They also call every exempt own-profile and dog operation, and those succeed.

**Failure output** names the exact operation that is missing the decorator. New operations are gated unless someone deliberately allowlists them.

The admin route-table test works the same way for `@Roles('admin')` on `/admin/*`.

### 10.4 Contract and drift checks

| Check | Fails when |
|---|---|
| `schema.gql` drift | The schema the full `AppModule` builds differs from the committed `apps/api/src/schema.gql` (forgotten commit, or an accidental breaking change in a PR diff). An integration test (`test/graphql/schema-drift.int-spec.ts`), so it runs in the integration job; `pnpm --filter @pawmap/api schema:generate` rewrites the file. |
| Codegen drift | `pnpm turbo codegen` changes `apps/web/src/graphql/generated`. |
| Migration drift | `typeorm migration:generate --check` finds entity changes without a migration. |
| Shared contracts | `typecheck` fails across the workspace if `shared-types` changes break a consumer (socket events, queue payloads, zod schemas). |
| Breaking GraphQL changes (optional) | `graphql-inspector diff` against `main` reports a breaking change without a `breaking-change` label. |

### 10.5 CI pipeline (`.github/workflows/ci.yml`, on every push to any branch, so PR branches are covered)

1. **setup**: pnpm install with the store cache. Turborepo remote cache if `TURBO_TOKEN` is set, otherwise the local `.turbo` cache restored with `actions/cache`.
2. **static**: `turbo run lint typecheck` (affected packages on PRs via `--filter=...[origin/main]`).
3. **unit**: `turbo run test -- --coverage` with per-package gates.
4. **integration**: `turbo run test:int` (Testcontainers on the runner) for `api` and `notifications`.
5. **contracts**: schema, codegen and migration drift checks (§10.4).
6. **build**: `turbo run build`, plus a Docker build of all three images from `turbo prune` output (no push), so Dockerfile breakage is caught on the PR.
7. **e2e**: `docker compose --profile full up -d` → Playwright. Traces, screenshots and the Mailpit log are uploaded on failure. The `full` profile runs the production image with `NODE_ENV=test`, because the API refuses the public dev key under `production` (the only other difference is that Swagger is served).
8. **security**: `pnpm audit --prod` (high and critical fail), plus a secret scan (gitleaks). The secret scan is in (job `secrets`): a pinned, checksum-verified gitleaks binary scans the full git history (`fetch-depth: 0`, `--log-opts=--all`). `.gitleaksignore` allowlists only the public dev JWT key, one fingerprint per commit that touched it. The audit is in too (job `audit`, `scripts/audit-prod.mjs`, also `pnpm audit:prod`): it runs `pnpm audit --prod --json` with no pnpm-level ignores and fails on every high or critical advisory unless `.github/audit-exceptions.json` accepts it with a reason, a follow-up and an expiry date at most 120 days ahead; pnpm's own ignore settings (`auditConfig`, `ignoreGhsas`, `ignoreCves` in any spelling) are refused, an entry whose advisory is gone fails as stale, and anything unreadable fails closed. The first entry is GHSA-c4qx-w738-7hr3 (`@graphql-tools/utils` < 12.0.2, capped by Apollo Server 5, not reachable here), which expires on 2027-03-01 (F12).

### 10.6 CD (`deploy.yml`, push to `main` after CI passes)

- Concurrency is set to one deploy at a time.
- It deploys only a successful CI run of a **push** to `main` of **this repository** (`workflow_run.head_branch == 'main'` and `head_repository.full_name == github.repository`), or a manual run on `main`; the trigger's `branches` filter alone matches a branch name from any repository.
- Order: **api** (the `release_command` runs migrations, so a failure aborts the deploy) → **notifications** → **web**.
- Each deploy is followed by its smoke test:
  - api: `/api/v1/health/ready` on its public URL.
  - notifications: Fly's health checks pass (it has no public address).
  - web: `/` renders, and `/api/v1/health/ready` succeeds through the rewrite.
  - The GraphQL `{ __typename }` check joins in step 7.
  - Smoke tests retry for about a minute, because stopped machines and a suspended Neon compute start on the first request.
- What a failure does:
  - If the `release_command` or a machine's health check fails, Fly keeps the previous release.
  - A failed smoke test fails the workflow and stops the later apps from deploying. The failed app is rolled back by hand with `fly deploy --image <previous image>`.
- Migrations must be backward-compatible with the previous app version (expand → migrate → contract) because the apps deploy one after another.
- `demo-reset.yml` runs nightly and re-seeds the demo accounts (step 23).
- Each app has its own deploy token, scoped to that app, as a repo secret: `FLY_DEPLOY_TOKEN_API`, `FLY_DEPLOY_TOKEN_NOTIFICATIONS` and `FLY_DEPLOY_TOKEN_WEB` (`fly tokens create deploy -a <app> -x 8760h`, rotated yearly).
- `pawmap-redis` is deployed by hand (`fly deploy --config fly/redis.toml`), because it changes rarely and holds state.

---

## 11. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| Location de-anonymisation (trilateration, averaging) | HIGH | Session-stable fuzz offset, distance buckets, a 15 s throttle, reciprocity, and dedicated privacy tests. A home address could still be inferred if a user always starts walks at their door, so the consent screen says this plainly and suggests starting the walk once you are out of the house. |
| Harassment via location features | HIGH | Friends-only DMs, block, report, friend request limits and decline cooldown, `friends` visibility option, verified-email gate on all social features. |
| Scope and learning curve (Turborepo, Next.js, TypeORM, GraphQL, BullMQ all new at once) | HIGH | Phase A builds one new technology per step on real infrastructure before any feature work. Steps stay small, each with its own tests. The plan is updated when reality differs. |
| GraphQL abuse (deep or expensive queries, N+1) | MEDIUM | Depth and complexity limits, DataLoaders with an N+1 test, throttling, introspection off in production. Persisted queries are possible later. |
| TypeORM typing gaps and migration drift | MEDIUM | Entities kept separate from GraphQL models and DTOs. Repositories return typed domain objects; raw query results are mapped explicitly. `migration:generate --check` in CI. Every generated migration is reviewed by hand. |
| Next.js rendering vs in-memory tokens | MEDIUM | The authenticated area renders on the client by design; public pages are Server Components. No SSR auth layer in the MVP. |
| WebSocket cross-origin connection | MEDIUM | Token auth in the handshake (no cookies), CORS allowlist with only the web origin, `connect-src` CSP. |
| Redis as a single point for queue, GEO and pub/sub | MEDIUM | AOF persistence and `noeviction`. The worker retries with backoff. The walk state is ephemeral by design. A managed fixed-price Redis is the documented upgrade. |
| iOS PWA geolocation stops in background | MEDIUM | The staleness filter hides the marker, and the UI explains that sharing pauses while the app is closed. |
| Socket token expiry on long sessions | MEDIUM | `auth:expired` event, then REST refresh, then reconnect, tested in `SocketProvider`. |
| Hosting cost / free tier changes (Fly, Neon) | MEDIUM | Check pricing at step 3. The design needs only standard Postgres, Redis and S3. Machines auto-stop when idle (except Redis). |
| Email deliverability | MEDIUM | Resend with a verified domain, SPF and DKIM, plain-text bodies. Login does not require verification, and resend is available. Recruiters can use the demo accounts. |
| Shared demo accounts abused or hijacked | MEDIUM | `is_demo` blocks password reset, password change and deletion. Nightly reset. Rate limits. Block and report. |
| Account enumeration | MEDIUM | Generic responses, the queue keeps forgot-password response time constant, throttling. |
| Privilege escalation to admin | MEDIUM | No API that grants roles. Role read from the DB. 404 for non-admins. Route-table test. |
| Secrets in queue payloads (email links) | LOW | Private Redis, `removeOnComplete`, short token TTLs, payload redaction in logs. |
| Vitest + Nest decorator metadata | LOW | `unplugin-swc` configured in step 1 and checked with a DI test (`src/decorator-metadata.spec.ts` in both Nest apps). Vite 8's oxc transformer can also emit metadata, so the plugin could be dropped later; the DI test guards either way. |
| Tile provider limits | LOW | OpenFreeMap allows production use; the style URL is configurable through env. |

**Estimated complexity: HIGH overall (~24 sessions).**

| Area | Share |
|---|---|
| Phase A (foundations: monorepo, infra, deploy, JWT, design system, Next.js auth, GraphQL, worker, gate) | 43% |
| Social graph and safety | 14% |
| Walk mode | 21% |
| Messaging | 12% |
| GDPR and polish | 10% |

---

## 12. Roadmap after the MVP (short)

- **Web Push notifications (first item after the MVP).**
  - **Scope:** friend requests (new and accepted) and new messages.
  - **Data:** a `PushSubscription` entity (user_id, endpoint, p256dh, auth, created_at), cascaded on account deletion. The VAPID key pair lives in secrets.
  - **Flow:** the API's `Notifier` checks Redis presence. When the user has no live socket, it enqueues a `push.*` job, and `apps/notifications` sends it with `web-push`. Expired subscriptions (404/410) are pruned.
  - **Client:** the Serwist service worker gets `push` and `notificationclick` handlers that deep-link into the app. Settings get per-type toggles.
  - **Privacy:** message pushes show only "New message from {name}", never the body.
  - **iOS:** the PWA must be installed to the Home Screen (16.4+), and the UI says so.
- **Phase 2 — Q&A forum.**
  - Data: `Question`, `Answer`, `Vote` (unique per user and target, ±1), `Tag` (food, toys, health, training, …).
  - GraphQL queries and mutations.
  - Postgres full-text search (`tsvector`).
  - Accepted answer; sort by votes or newest.
  - Moderation reuses reports.
- **Phase 3 — Vet clinics.**
  - Import from OSM through the Overpass API (`amenity=veterinary`) as a **repeatable BullMQ job** in `apps/notifications` (or a dedicated jobs worker), with an idempotent upsert keyed by `osm_id`.
  - `Clinic` entity with `@Column({ type: 'geography', spatialFeatureType: 'Point', srid: 4326 })` and `@Index({ spatial: true })`, queried with `ST_DWithin` and `ST_Distance`.
  - Reviews (1–5 stars plus text, one per user per clinic) and a materialised average rating.
  - A clinic layer on the existing map.
- **Phase 4 (optional) — Dog-sitting listings.**
  - Listings (offer or request, dates, price range, area as a coarse geohash rather than an address).
  - Applications, DM handoff, and reviews after completion.
