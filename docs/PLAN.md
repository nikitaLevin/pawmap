# pawmap — MVP Implementation Plan

> A social network for dog owners. Turn on walk mode and you can find other owners nearby, so the dogs can play and the owners can make friends.
> This is a portfolio project, so it is built to production standards: clean architecture, tests at every layer, Docker, CI/CD, and a live deployment from early on.

Status: **approved (rev. 3)** · Last updated: 2026-10-24
Rev. 2 adds email verification, password reset, an admin role for report moderation, and Web Push on the roadmap.
Rev. 3 makes every social feature require a verified email, enforced by a single `@RequireVerifiedEmail()` guard with a coverage test, and adds pre-verified demo accounts.

---

## 1. Requirements

### 1.1 MVP scope

| Area | Requirement |
|---|---|
| Auth | Email + password. Short-lived access JWT plus a rotating refresh token in an httpOnly cookie. **Email verification** with a link that expires after 24 h. **Password reset** with a 30-minute, single-use emailed token. A successful reset revokes every session. **Unverified accounts can only manage their own profile and dogs.** Every social feature requires a verified email (see §1.5). |
| Email | `MailerPort` interface with two adapters: SMTP to **Mailpit** locally (Docker Compose, web inbox on :8025) and **Resend** in production. |
| Admin | Minimal `admin` role. Protected API-only endpoints to list reports and change their status. There is no admin UI and no API that grants roles. One admin is seeded from env. |
| Demo accounts | Seeded, **pre-verified** demo owners with dogs, friendships and a conversation, so recruiters can try the live app without receiving any email. Their credentials are listed in the README. Shared accounts are protected from takeover and reset nightly (§5, step 20). |
| Owner profile | Display name, avatar, bio, interests chosen from a fixed list. |
| Dog profiles | Several per owner. Fields: name, photo, breed, birth date (shown as age), size, temperament tags, how well the dog gets on with other dogs. |
| Friends | Send, accept, decline and cancel requests; unfriend. Requests can be sent **straight from a map marker**, with an optional intro note of up to 140 characters ("My corgi wants to play, we're at the park entrance"). |
| Walk mode | Manual opt-in. Lasts 30, 60 or 120 minutes (default 60) and then expires. Search radius is 2 km. Visibility is `everyone` or `friends`. A live map shows nearby walkers. |
| Direct messages | 1:1 text between **friends only**. Real time, with read receipts and history pagination. No attachments. |
| Safety | Block a user (hides both people from each other everywhere and removes the friendship). Report a user. |
| Photos | Avatar and dog photos, re-encoded on the server with all metadata stripped. |
| GDPR | Export all of my data as JSON. Delete my account, which hard-deletes everything that refers to it. |
| Delivery | Docker Compose for local dev. GitHub Actions CI. **CD to Fly.io, starting from step 3**, so every feature goes to production as soon as it is done. |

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

### 1.3 Shared constants (`packages/shared/src/constants.ts`)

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
```

### 1.4 Codebase patterns

The repository is empty: no commits and no code yet. There are no existing patterns to follow. This plan sets the conventions, listed in §3.4.

### 1.5 What unverified accounts can do

An unverified user can log in, but can only work on their own account. Everything that involves another person requires a verified email.

| Allowed while unverified | Requires a verified email (`403 EMAIL_NOT_VERIFIED`) |
|---|---|
| `/auth/*` (including verify and resend), `/health*` | Walk mode in any visibility: `/walk*`, `/me/location-consent`, socket `walk:position` |
| Own profile: `GET/PATCH /me`, `PUT/DELETE /me/avatar` | Friends: `/friends*`, `/friend-requests*` |
| Own dogs: `/me/dogs`, `/dogs*` | Messages: `/conversations*`, socket `typing` |
| GDPR rights: `GET /me/export`, `DELETE /me` (legal rights, never gated) | Other people's profiles: `GET /users/:id` |
| | Safety: `/blocks*`, `/reports` |
| | Admin: `/admin/*` (the seeded admin is verified) |

The rule works in both directions: **unverified users are invisible to others.** `GET /users/:id` returns 404 for an unverified target, and friend requests to an unverified user return 404. An unverified user never appears on the map, because they cannot walk.

**Enforcement.** One decorator, `@RequireVerifiedEmail()`, is applied to HTTP controllers (usually at class level) and to individual `@SubscribeMessage` handlers. It is **checked by a test that fails** when a route that is not on the allowlist lacks it (§10).

---

## 2. ORM decision: Drizzle vs TypeORM

| Criterion | TypeORM | Drizzle |
|---|---|---|
| PostGIS column types | `geometry` / `geography` column types with GeoJSON mapping and `spatial: true` indexes. | Built-in `geometry()` column (`point`, `xy` or tuple mode, SRID). `geography` needs a ~10-line `customType`. |
| Spatial queries | `ST_*` functions go through the QueryBuilder as raw strings, and the results are typed `any`. | Typed `sql<T>` template literals mix freely with the query builder, and parameters are safe by construction. |
| Type safety | Decorator entities. Relations and `select` results are only loosely typed. | Schema is plain TS and result types are inferred end to end, including partial selects and joins. |
| Migrations | Auto-generation is known for noisy or incorrect diffs, especially with extensions. | `drizzle-kit generate` produces readable SQL. `extensionsFilters: ['postgis']` keeps PostGIS system tables out of the diff. |
| NestJS fit | Official `@nestjs/typeorm` module. | No official module, but it is a single provider (`DRIZZLE` token) of about 20 lines. |
| Testing | Needs DataSource bootstrapping and has metadata quirks. | It is just a client, which is easy to point at a Testcontainers DB. |
| Runtime overhead | Heavier, with reflection metadata and entity hydration. | Thin SQL builder. |

**Recommendation: Drizzle.** It gives better type inference, migrations you can trust with PostGIS, and spatial queries that stay typed. Those are the qualities a reviewer looks for in a portfolio repo. The cost is a small custom Nest provider and one `customType` for `geography`. The decision is recorded as an ADR in `docs/adr/0001-orm-drizzle.md`.

> Honest note: **the MVP stores no spatial data in Postgres, on purpose**. Live positions live only in Redis GEO, with a TTL (§1.2-7). PostGIS is enabled in migration `0000` and is first used in Phase 3 for vet clinics. Drizzle's PostGIS support is chosen with that phase in mind.

---

## 3. Architecture

### 3.1 Overview

```mermaid
flowchart LR
  subgraph Client["PWA (React + Vite)"]
    UI[Feature screens] --> RQ[TanStack Query]
    UI --> SIO_C[socket.io-client]
    UI --> MAP[MapLibre GL]
  end

  subgraph Fly["Fly.io"]
    WEB["pawmap-web<br/>nginx: static + reverse proxy"]
    API["pawmap-api<br/>NestJS (REST + Socket.IO)"]
  end

  PG[("PostgreSQL 17 + PostGIS")]
  RD[("Redis<br/>GEO · TTL keys · pub/sub")]
  S3[("S3-compatible storage<br/>MinIO local / Tigris prod")]
  TILES["OpenFreeMap vector tiles<br/>(OSM data)"]
  MAIL["Email<br/>Mailpit local / Resend prod"]

  RQ -- "HTTPS /api/v1" --> WEB
  SIO_C -- "WSS /socket.io" --> WEB
  WEB -- "private network" --> API
  MAP --> TILES
  API --> PG
  API --> RD
  API --> S3
  API --> MAIL
```

**Key decisions**

- **Same origin.** nginx in `pawmap-web` serves the static PWA and proxies `/api` and `/socket.io` to `pawmap-api` over Fly's private network. As a result there is no CORS, and the refresh cookie can be `SameSite=Strict; HttpOnly; Secure; Path=/api/v1/auth`.
- **Writes over HTTP, pushes over WebSocket.** Every state change (friend request, message, walk start/stop) is a REST call, so it goes through the same validation, auth, rate limiting and error envelope. The socket only carries server pushes, plus one high-frequency client event: `walk:position`.
- **Pull-on-heartbeat for the map.** Each `walk:position` heartbeat (every 15 s, or sooner after a large move) gets back the caller's filtered nearby list as its ack. The visibility, block and friendship filters depend on who is looking, so a per-viewer query is simpler and leaks nothing, unlike broadcasting to geo rooms. Geohash-cell rooms are a possible later optimisation, and the plan does not need them.
- **Horizontal scaling ready.** The Socket.IO Redis adapter fans out `user:{id}` room emits across instances. Clients use `transports: ['websocket']` only, so no sticky sessions are needed.
- **Modular monolith.** NestJS modules follow domain boundaries. Each module has controller → service → repository layers. Only repositories touch Drizzle, and services depend on repository interfaces (repository pattern), so unit tests can mock them.
- **Contract-first DTOs.** Zod schemas in `packages/shared` are the single source of truth. The API validates with them through `nestjs-zod`, the web app reuses them in forms (`react-hook-form` + `zodResolver`), and the OpenAPI docs are generated from them.
- **Response envelope.** Every REST response looks like `{ success, data, error, meta }`. A global interceptor and exception filter apply it; `meta` holds cursor pagination info.
- **Email behind a port.** Services depend on `MailerPort.send(template, to, vars)`. `MAIL_DRIVER=smtp|resend` chooses the adapter at boot. Tests use an in-memory adapter that records sent mail. Templates are plain TS functions that return `{ subject, html, text }`.
- **Verified-email gate.** `@RequireVerifiedEmail()` lives in `common/auth/require-verified-email.decorator.ts`. It is `applyDecorators(SetMetadata(REQUIRE_VERIFIED_EMAIL, true), UseGuards(VerifiedEmailGuard))`. The guard works for both HTTP and WS contexts (`context.getType()`): HTTP calls get a 403 envelope with code `EMAIL_NOT_VERIFIED`, and socket calls get the ack `{ error: { code: 'EMAIL_NOT_VERIFIED' } }`. The guard reads an `ev` (email verified) claim from the access JWT instead of hitting the DB. That is safe because a claim can only be stale in one direction: an account never goes from verified to unverified in the MVP. `POST /auth/verify-email` returns a fresh access token, so the new state applies at once. The routes that unverified users may use are listed in one file, `common/auth/verification-exempt.ts`, which the coverage test reads.
- **Authorization.** Plain `JwtAuthGuard` for users. `@Roles('admin')` + `RolesGuard` for `/admin/*`; the guard **reads the role from the DB** on every admin request rather than trusting a JWT claim, so removing someone's admin role takes effect at once.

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

Nearby query: `GEOSEARCH walk:geo FROMMEMBER {me} BYRADIUS 2000 m WITHDIST ASC COUNT 100`. Then a single Postgres query loads the profile and dog cards, plus the friendship and block state for the candidate IDs. The service drops blocked users, `friends`-only walkers who are not friends, and stale entries, and maps distances to buckets.

Fuzzing is a pure function, `fuzzPosition(point, offset) → point`, in `apps/api/src/modules/walk/domain/fuzz.ts`. The offset is drawn once per session with `crypto.randomInt`. The output is rounded to 5 decimal places. Unit tests cover the distance bounds, uniform bearing, stability within a session and edge cases at the poles and the antimeridian.

### 3.3 Monorepo layout

```
pawmap/
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── config/                 # zod-validated env (fail fast at boot)
│   │   │   ├── common/                 # envelope interceptor, exception filter, guards, decorators, logger
│   │   │   │   └── auth/               # JwtAuthGuard, @RequireVerifiedEmail + guard, verification-exempt.ts, RolesGuard
│   │   │   ├── infra/
│   │   │   │   ├── db/                 # drizzle provider, schema/*.ts, migrations/
│   │   │   │   ├── redis/              # ioredis provider, lock helper
│   │   │   │   ├── storage/            # S3 client, image pipeline (sharp)
│   │   │   │   └── mail/               # MailerPort, smtp + resend adapters, templates
│   │   │   └── modules/
│   │   │       ├── health/
│   │   │       ├── auth/               # register, login, refresh rotation, JWT strategy,
│   │   │       │                       # email verification, password reset
│   │   │       ├── admin/              # RolesGuard, report moderation endpoints
│   │   │       ├── users/              # owner profile, avatar
│   │   │       ├── dogs/
│   │   │       ├── safety/             # blocks, reports, RelationshipPolicy
│   │   │       ├── friends/
│   │   │       ├── realtime/           # Socket.IO gateway, socket auth, Redis adapter, notifier
│   │   │       ├── walk/               # domain/ (fuzz, buckets), session store, sweeper, gateway handlers
│   │   │       ├── messaging/
│   │   │       └── privacy/            # GDPR export + account deletion
│   │   ├── scripts/                    # migrate.ts, seed-admin.ts, seed-demo.ts
│   │   ├── test/                       # integration tests (Testcontainers), factories
│   │   ├── drizzle.config.ts
│   │   └── Dockerfile
│   └── web/
│       ├── src/
│       │   ├── app/                    # router, providers, layout, error boundary
│       │   ├── features/
│       │   │   ├── auth/  profile/  dogs/  friends/
│       │   │   ├── walk/               # map, walker markers, user sheet, start-walk sheet
│       │   │   ├── messages/  settings/
│       │   ├── shared/                 # api client, socket client, ui kit, hooks
│       │   └── main.tsx
│       ├── e2e/                        # Playwright specs
│       ├── nginx.conf
│       └── Dockerfile
├── packages/
│   └── shared/
│       └── src/
│           ├── schemas/                # zod: auth, user, dog, friend, walk, message, common
│           ├── events.ts               # typed Socket.IO ServerToClient / ClientToServer maps
│           ├── constants.ts            # §1.3
│           └── enums.ts                # interests, temperaments, sizes, report reasons
├── docker/
│   └── compose.yml                     # postgis, redis, minio, mailpit (+ api/web profiles)
├── .github/workflows/
│   ├── ci.yml
│   └── deploy.yml
├── docs/
│   ├── PLAN.md
│   └── adr/
├── fly.api.toml
├── fly.web.toml
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── package.json
```

### 3.4 Conventions (set by this plan)

| Category | Convention |
|---|---|
| Naming | Files are `kebab-case.ts`, with a Nest role suffix (`friends.service.ts`, `friends.repository.ts`). Types and classes are `PascalCase`; constants are `SCREAMING_SNAKE`. DB columns are `snake_case` and map to `camelCase` in Drizzle. |
| Errors | Domain errors (`NotFoundError`, `ForbiddenError`, `ConflictError`, `RateLimitedError`) are thrown from services. The global filter maps them to HTTP status codes and envelope `error: { code, message }`. Messages never leak internals. |
| Logging | `nestjs-pino` with JSON output and a request ID. Redacted fields: `password`, `authorization`, `cookie`, `*.lat`, `*.lng`, `*.latitude`, `*.longitude`. |
| Data access | Repositories only. Transactions use `db.transaction()`, passed down explicitly. Business logic never imports Drizzle. |
| Immutability | DTOs and domain objects are `readonly`. Updates return new objects. |
| Tests | `*.spec.ts` sits next to the code (unit). `apps/api/test/**/*.int-spec.ts` holds integration tests. `apps/web/e2e/*.spec.ts` holds Playwright tests. Tests follow Arrange-Act-Assert with behaviour-describing names. |
| Commits | Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`, `docs:`, `ci:`). |

---

## 4. Database schema (PostgreSQL 17 + PostGIS)

IDs are UUIDv7, generated in the app, which makes them time-sortable for cursor pagination. All timestamps are `timestamptz`. Enum-like arrays are `text[]`, validated against the shared enums. That keeps migrations simple when lists grow.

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
  replaced_by  uuid REFERENCES refresh_tokens(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON refresh_tokens (user_id);
CREATE INDEX ON refresh_tokens (family_id);

CREATE TYPE email_token_purpose AS ENUM ('verify_email', 'reset_password');

-- Single-use, short-lived tokens. Only the sha256 hash is stored; the raw token
-- exists only in the emailed link. Issuing a new token marks older unused
-- tokens of the same purpose as used.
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
-- at most one pending request per unordered pair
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

Token consumption is a single atomic statement, which rules out double-use races: `UPDATE email_tokens SET used_at = now() WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now() RETURNING user_id`.

Account deletion uses `ON DELETE CASCADE` everywhere except `reports.reporter_id` and `reports.reviewed_by`, so moderation history survives with those people anonymised. Messages in shared conversations are deleted along with the account. That is the simplest GDPR-correct choice for 1:1 chats.

---

## 5. REST API (`/api/v1`)

Auth is `Authorization: Bearer <access JWT>` (15 min), except for `/auth/*` (other than `/auth/verify-email/resend`) and `/health*`. Sections marked **🔒 verified** have `@RequireVerifiedEmail()` on the whole controller (§1.5). `/admin/*` additionally requires `role = admin`. Every response uses the envelope from §3.1.

### Health
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | Liveness check. |
| GET | `/health/ready` | Pings the DB and Redis. Used by the Fly health check. |

### Auth
| Method | Path | Body / Notes |
|---|---|---|
| POST | `/auth/register` | `{ email, password, displayName }` → access token and refresh cookie. Sends a verification email. Throttled. |
| POST | `/auth/login` | `{ email, password }`. Throttled per IP and per email. Errors are generic. |
| POST | `/auth/refresh` | Cookie only. Rotates the token; if an old token is reused, the whole family is revoked. |
| POST | `/auth/logout` | Revokes the current family and clears the cookie. |
| POST | `/auth/verify-email` | `{ token }`. Consumes the token and sets `email_verified_at`. Returns a fresh access token with `ev: true`. Idempotent for users who are already verified. |
| POST | `/auth/verify-email/resend` | Authenticated. Issues a new token and invalidates the previous one. 60 s cooldown, max 5 per day. |
| POST | `/auth/password/forgot` | `{ email }`. **Always returns 202**, whether or not the account exists (no account enumeration). Throttled per IP and per email. Demo accounts never get a reset email. |
| POST | `/auth/password/reset` | `{ token, newPassword }`. Consumes the token, sets the new hash, **revokes every refresh token family** and disconnects the user's sockets. Sends a "your password was changed" email. |

### Profile
| Method | Path | Notes |
|---|---|---|
| GET | `/me` | Own full profile, including `emailVerified` and `role`. |
| PATCH | `/me` | `{ displayName?, bio?, interests? }` |
| PUT | `/me/avatar` | multipart `file` (≤ 5 MB, jpeg/png/webp/heic). Re-encoded to WebP, EXIF stripped. |
| DELETE | `/me/avatar` | |
| POST | `/me/location-consent` | 🔒 verified. Records walk-mode consent. |
| GET | `/users/:id` | 🔒 verified. Public profile plus dogs plus relationship state (`none / pending_out / pending_in / friends`). Returns **404** if either user has blocked the other, or if the target is unverified. |

### Dogs
| Method | Path | Notes |
|---|---|---|
| GET | `/me/dogs` | |
| POST | `/dogs` | `{ name, breed, birthDate?, size, temperament[], sociability }` |
| PATCH | `/dogs/:id` | Owner only. |
| DELETE | `/dogs/:id` | Owner only. Also deletes the photo object. |
| PUT | `/dogs/:id/photo` | multipart, same pipeline as the avatar. |

### Friends — 🔒 verified
| Method | Path | Notes |
|---|---|---|
| GET | `/friends` | Cursor-paginated. |
| DELETE | `/friends/:userId` | Unfriend. |
| GET | `/friend-requests?direction=incoming\|outgoing` | Pending only. |
| POST | `/friend-requests` | `{ receiverId, note? }`. Rejected if blocked or the receiver is unverified (both 404), already friends, already pending (409), past the daily limit (429), or within 7 days of a decline (429). Pushes `friend-request:new`. |
| POST | `/friend-requests/:id/accept` | Receiver only. In one transaction it creates the friendship and updates the request. Pushes `friend-request:accepted`. |
| POST | `/friend-requests/:id/decline` | Receiver only. The sender is **not** told about the decline. |
| DELETE | `/friend-requests/:id` | Sender cancels. |

### Safety — 🔒 verified
| Method | Path | Notes |
|---|---|---|
| GET | `/blocks` | |
| POST | `/blocks` | `{ userId }`. In one transaction: removes the friendship and pending requests, and hides the conversation. Also drops each user from the other's walk results. |
| DELETE | `/blocks/:userId` | |
| POST | `/reports` | `{ userId, reason, details? }`. Throttled. |

### Walk — 🔒 verified
| Method | Path | Notes |
|---|---|---|
| GET | `/walk` | Current session or `null`. |
| POST | `/walk` | `{ durationMin: 30\|60\|120, visibility: 'everyone'\|'friends' }`. Requires consent. Creates the session and draws the fuzz offset. |
| PATCH | `/walk` | `{ visibility?, extendByMin? }`. The total session length is capped at 180 min. |
| DELETE | `/walk` | Stops the walk and removes all Redis state immediately. |

### Messaging — 🔒 verified
| Method | Path | Notes |
|---|---|---|
| GET | `/conversations` | Sorted by `last_message_at`, with the last message and unread count. |
| POST | `/conversations` | `{ userId }`, get or create. Friends only, else 403. |
| GET | `/conversations/:id/messages?before=<msgId>&limit=30` | Cursor pagination, participant only. |
| POST | `/conversations/:id/messages` | `{ body, clientId }`. Requires the users to still be friends and not blocked. `clientId` lets the client match its optimistic message. Pushes `message:new`. |
| POST | `/conversations/:id/read` | `{ lastReadMessageId }`. Pushes `message:read` to the other user. |

### Privacy (GDPR) — allowed while unverified
| Method | Path | Notes |
|---|---|---|
| GET | `/me/export` | JSON download: profile, dogs, friends, requests, blocks, reports filed, conversations and messages, plus signed photo URLs. Throttled to 1 per hour. |
| DELETE | `/me` | `{ password }` re-auth. Steps: stop the walk and purge Redis, revoke tokens, delete storage objects, delete the user row (cascade), disconnect sockets. Demo accounts get `403 DEMO_ACCOUNT`. |

**Demo account protection** (`is_demo = true`): password reset, password change and account deletion are refused. Everything else works normally, including editing profiles and dogs and chatting. All demo data is restored every night (step 20).

### Admin — 🔒 verified + role `admin`, API only
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/reports?status=open\|reviewed\|dismissed&cursor=` | Cursor-paginated, newest first. Includes reporter and reported user summaries (id, display name, email), plus how many open reports the reported user has. |
| GET | `/admin/reports/:id` | One report with full details. |
| PATCH | `/admin/reports/:id` | `{ status: 'reviewed'\|'dismissed'\|'open' }`. Sets `reviewed_by` and `reviewed_at`. Every change is written to the structured log as an audit event. |

Non-admins get **404** (not 403) on `/admin/*`, so they cannot tell the admin area exists. There is deliberately no endpoint for assigning roles. The admin is seeded by `scripts/seed-admin.ts` from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The script is idempotent: it creates the user or promotes an existing one, and marks the email verified. In production it runs once with `fly ssh console -C "node dist/scripts/seed-admin.js"`.

OpenAPI is generated from the zod schemas (`@nestjs/swagger` + `nestjs-zod`) and served at `/api/docs` outside production.

---

## 6. WebSocket events (Socket.IO)

Clients connect to `/socket.io` with `transports: ['websocket']`, `auth: { token: <access JWT> }`. The server checks the JWT during the handshake and joins the socket to room `user:{id}`. When the token expires, the server emits `auth:expired` and disconnects. The client refreshes the token over REST and reconnects. Event names and payloads are typed in `packages/shared/src/events.ts` and shared by both sides.

Every client → server handler has `@RequireVerifiedEmail()`, and the coverage test checks gateways as well as controllers. The web client only opens the socket once the user is verified, because an unverified account has no social events to receive.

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
| `friend-request:new` | `FriendRequestDto` | Someone sent me a request. |
| `friend-request:accepted` | `{ requestId, friend: UserSummary }` | My request was accepted. |
| `friendship:removed` | `{ userId }` | Unfriended, or blocked (the payload does not say which). |
| `message:new` | `MessageDto` (with `clientId` for the sender's own tabs) | New message in one of my conversations. |
| `message:read` | `{ conversationId, userId, lastReadMessageId }` | The other participant read up to a message. |
| `typing` | `{ conversationId, userId }` | |
| `auth:expired` | — | The access token expired, so the client should refresh and reconnect. |

```ts
// NearbyWalker (packages/shared)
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

## 7. Frontend (PWA)

- **Stack:** React 19, Vite, TypeScript (strict), React Router, TanStack Query, react-hook-form + zod, Tailwind CSS, `vite-plugin-pwa` (installable, offline app shell; API responses are not cached), `react-map-gl/maplibre` + `maplibre-gl`.
- **Tiles:** [OpenFreeMap](https://openfreemap.org) vector tiles of OSM data. No API key is needed, and it allows production use. The public `tile.openstreetmap.org` usage policy forbids heavy app traffic, so it is only a dev fallback. OSM attribution is always shown.
- **Mobile-first screens:** Map (home), Friends, Messages, Profile/Dogs, Settings (privacy, export, delete account). Auth also includes Forgot password, Reset password (`/reset-password?token=`) and Verify email (`/verify-email?token=`). Until the email is verified, the Map, Friends and Messages tabs show a `VerifyEmailGate` screen ("Verify your email to meet other owners") with a resend button and a hint to check the inbox. Profile, Dogs and Settings work fully. The gate is a UI convenience; the API enforces the rule. Routing reads `me.emailVerified`, and the verify screen refreshes `/me` and the access token, then sends the user to the map.
- **Walk UX:** a "Start walk" bottom sheet (duration, visibility, short privacy explainer), a countdown chip showing time left with Extend and Stop buttons, `navigator.geolocation.watchPosition` with a 15 s heartbeat, and a stale indicator when no fix has arrived. Tapping a marker opens a user sheet with owner and dog cards and a **"Say hi"** button, which sends a friend request with an optional note.
- **API client:** typed fetch wrapper. On a 401 it refreshes once, sharing a single in-flight refresh, then retries. The access token is held **in memory only**.
- **Socket client:** a single `SocketProvider`. Incoming events update the TanStack Query cache (`setQueryData`) instead of keeping a separate store.

---

## 8. Deployment (Fly.io)

| Component | Production | Local (Docker Compose) |
|---|---|---|
| API | Fly app `pawmap-api`, Docker, 1+ machines, `release_command = "node dist/migrate.js"` | `api` service (profile `full`) or `pnpm dev` |
| Web | Fly app `pawmap-web`, nginx serving static files and proxying to `pawmap-api.flycast` | Vite dev server with proxy |
| Postgres + PostGIS | **Neon** free tier (supports PostGIS) in the same region as Fly. Fly Managed Postgres is the alternative if budget allows. | `postgis/postgis:17-3.5` |
| Redis | Upstash Redis via `fly redis create` (supports GEO commands and pub/sub) | `redis:7-alpine` |
| Object storage | Tigris via `fly storage create` (S3 API) | `minio/minio` |
| Email | **Resend** (HTTP API) sending from a verified domain (SPF + DKIM records) | `axllent/mailpit` (SMTP :1025, web UI :8025) |
| Secrets | `fly secrets set` (JWT keys, DB URL, Redis URL, S3 creds, `RESEND_API_KEY`, `MAIL_FROM`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`) | `.env` (git-ignored) + `.env.example` |

Render would also work. Fly is the pick because it has first-class private networking between web and API (needed for the same-origin proxy), built-in Upstash and Tigris provisioning, and WebSocket support without extra configuration.

**CI/CD**

- `ci.yml` runs on every PR and push. Steps: install with the pnpm cache, then `lint`, `typecheck`, `test:unit` (with coverage gate ≥ 80%), `test:int` (Testcontainers on the GitHub runner), `build`, and then `e2e` (Playwright against `docker compose --profile full`).
- `deploy.yml` runs on push to `main` after CI passes. It runs `flyctl deploy` for the API (the migrations run as the release command), then for the web app, then a smoke test (`curl /api/v1/health/ready`). Concurrency is set to one deploy at a time. `FLY_API_TOKEN` is stored as a repo secret.

---

## 9. Implementation order

Each step fits in one focused session and ends with a green CI run and a single conventional commit. From step 3 onward, every merge to `main` deploys to production.

| # | Step | Scope | Done when | Commit |
|---|---|---|---|---|
| 0 | **Plan** | This document plus ADR 0001 (Drizzle). | Plan approved. | `docs: add MVP plan and ORM ADR` |
| 1 | **Monorepo scaffold** | pnpm workspaces, `tsconfig.base.json`, ESLint (typescript-eslint, strict) and Prettier, `packages/shared` with zod and constants, Nest skeleton with `/health`, Vite React skeleton, Vitest in every package (API uses `unplugin-swc` for decorator metadata), root scripts. | `pnpm lint typecheck test build` passes. | `chore: scaffold pnpm monorepo with api, web and shared` |
| 2 | **Local infra + CI** | `docker/compose.yml` (postgis, redis, minio, mailpit). Zod env config (fail fast). Drizzle provider, `drizzle.config.ts`, migration `0000` (postgis, citext). Redis provider. `/health/ready`. pino logger with redaction. Envelope interceptor and exception filter. Testcontainers harness. `ci.yml`. | `/health/ready` is green locally; CI is green with one integration test. | `chore: add docker compose, db/redis infra and CI pipeline` |
| 3 | **First production deploy** | Multi-stage Dockerfiles (API, web with nginx). `fly.api.toml`, `fly.web.toml`. Provision Neon, Upstash and Tigris. Migrate script as release command. `deploy.yml` with smoke test. Security headers (helmet) and a basic CSP. | A public URL serves the web shell and `/api/v1/health/ready` returns 200. | `ci: deploy api and web to Fly.io on main` |
| 4 | **Auth — backend** | `users` and `refresh_tokens` schema. Register and login with argon2id. Access JWT. Refresh rotation with reuse detection. Logout. `@nestjs/throttler` with Redis storage. `JwtAuthGuard` and `@CurrentUser()`. | Unit tests (token service, rotation logic) and integration tests (full auth flow, reuse ⇒ family revoked) pass. | `feat(api): email/password auth with rotating refresh tokens` |
| 5 | **Auth — frontend + E2E harness** | App shell, router, protected routes. API client with single-flight refresh. Login and register forms using shared zod schemas. PWA manifest and icons. Playwright setup and the first spec (register → land on home). | E2E passes in CI. | `feat(web): auth screens, api client and Playwright setup` |
| 6 | **Email verification & password reset** | `infra/mail`: `MailerPort` with SMTP (Mailpit), Resend and in-memory adapters, plus templates (verify, reset, password changed). `email_tokens` and `users.email_verified_at` migration. Endpoints from §5. `ev` claim in the access JWT. **`@RequireVerifiedEmail()` decorator and `VerifiedEmailGuard` (HTTP and WS), `verification-exempt.ts` allowlist, and the coverage test** (§10), which from this step on fails for every new route that is not on the allowlist and lacks the decorator. Registration sends a verification email. Reset revokes every session. Web: Forgot and Reset password screens, Verify email screen, `VerifyEmailGate`. Resend domain set up in production. | Unit tests: token issue, consume and expire; enumeration-safe responses; guard allows or denies for HTTP and WS contexts. Integration tests: double-use rejected, expired token rejected, reset revokes sessions, the coverage test passes. E2E: register, open the link from the **Mailpit API**, verified. Forgot, Mailpit, reset, log in with the new password. | `feat: email verification and password reset` |
| 7 | **Owner profile + photo pipeline** | Storage module (S3 client). Image pipeline: sharp re-encodes to WebP, max 1024 px, strips all metadata, verifies magic bytes. `/me`, `/users/:id` (🔒 verified, 404 for unverified targets), avatar endpoints. Profile view and edit screens. | A unit test shows EXIF GPS removed from a fixture photo; integration tests cover upload to MinIO, an unverified user editing their own profile (200) but viewing another user (403), and an unverified target returning 404. | `feat: owner profiles with privacy-safe avatar uploads` |
| 8 | **Dog profiles** | `dogs` schema and CRUD. Photo endpoint. Shared enums for breeds, temperaments and sizes. Dog list, form and card components. | Ownership checks are tested (403 on someone else's dog); E2E covers adding a dog. | `feat: dog profiles with photos` |
| 9 | **Blocks & reports** | `blocks` and `reports` schema. `RelationshipPolicy` service (`isBlockedEitherWay`, `areFriends`, `relationshipOf`), which every later module uses. Block and report endpoints. Block and report actions on the profile screen. | Policy unit tests and block side-effect integration tests pass. | `feat: user blocking and reporting` |
| 10 | **Admin role & report moderation** *(short session)* | `users.role` migration, plus `reviewed_by` and `reviewed_at` on `reports`. `@Roles()` decorator and `RolesGuard` (role read from DB, 404 for non-admins). `/admin/reports` endpoints. Audit log events. `scripts/seed-admin.ts`, run in Compose on startup and once in production. | Integration tests: a user gets 404 on every `/admin/*` route, an admin can list, filter and paginate, a status change records `reviewed_by`, a demoted admin is refused straight away, and the seed is idempotent. | `feat(api): admin role with report moderation endpoints` |
| 11 | **Friends — backend** | `friend_requests` and `friendships`. Every request rule from §5: one pending per pair, daily limit, decline cooldown, block checks. Accept runs in a transaction. Unfriend. | Integration tests cover every 409, 429 and 403 path, plus the concurrent-accept race (unique index). | `feat(api): friend requests with intro notes` |
| 12 | **Realtime foundation + friends UI** | Socket.IO gateway, handshake JWT auth, Redis adapter, `user:{id}` rooms, a `Notifier` service, typed event map. Web: `SocketProvider`, Friends screen (list, incoming and outgoing requests, accept, decline), notification badge. | Integration test: two socket clients, A sends a request and B gets `friend-request:new`. | `feat: realtime gateway and friends UI` |
| 13 | **Walk — sessions & fuzzing** | `walk` module domain code: `fuzzPosition`, distance buckets (pure and thoroughly unit-tested). Redis session store (§3.2). Consent endpoint. `GET/POST/PATCH/DELETE /walk` (🔒 verified). Expiry sweeper with Redis lock, which emits `walk:expired`. | Fuzz property tests pass; integration tests cover TTL expiry (shortened TTL in tests), confirm that stop leaves no keys behind, and check that an unverified user gets `403 EMAIL_NOT_VERIFIED` from `POST /walk`. | `feat(api): walk sessions with TTL and location fuzzing` |
| 14 | **Walk — nearby search** | `walk:position` handler: throttle, accuracy check, fuzz, `GEOADD`. Nearby query with lazy staleness filter, visibility, block and friends filters, reciprocity, and profile/dog enrichment in one SQL query. | Integration test matrix: everyone/friends × friend/stranger/blocked × fresh/stale/expired. A log-capture test asserts the true coordinates never appear. | `feat(api): nearby walkers with privacy filters` |
| 15 | **Walk — map UI** | MapLibre map with OpenFreeMap style and attribution. Consent screen. Start-walk sheet. Geolocation watch with heartbeat. Countdown chip with extend and stop. Walker markers with dog avatars. Handling for geolocation permission denied and errors. | Component tests (with a mocked map) pass; E2E covers starting and stopping a walk with mocked geolocation. | `feat(web): live walk map` |
| 16 | **Walk — say hi from the map** | User sheet on marker tap (owner, dogs, distance bucket, relationship state). "Say hi" sends a friend request with an optional note. Pending and friends states shown on markers. | Two-context E2E: A and B walk nearby, B sees A's marker and sends a request with a note, and A gets the notification. | `feat(web): send friend requests from map markers` |
| 17 | **Messaging — backend** | Conversations, participants and messages schema. Get-or-create (friends only). Send with `clientId`. Cursor pagination. Read receipts. `typing` relay. Socket pushes. | Integration tests: non-friend gets 403, unfriended mid-chat gets 403, blocked gets 404, pagination ordering, unread counts. | `feat(api): 1:1 direct messages between friends` |
| 18 | **Messaging — frontend** | Inbox, thread view with infinite scroll upward, optimistic send matched by `clientId`, read ticks, typing indicator. "Message" button on friend profiles. | Component tests pass; two-context E2E covers sending and receiving in real time. | `feat(web): inbox and chat` |
| 19 | **GDPR: export & delete** | `privacy` module. Export builder streams JSON. Account deletion orchestration: Redis purge, token revoke, storage cleanup, cascade delete, socket disconnect. Settings screen with confirmation dialog. Privacy notice page. | Integration test: after deletion no rows refer to the user, the walk and storage objects are gone, and the other user's conversation is gone. | `feat: GDPR data export and account deletion` |
| 20 | **Hardening & portfolio polish** | OpenAPI docs (admin routes tagged separately). Demo seed script `scripts/seed-demo.ts`, idempotent, with a `--reset` flag. It creates **pre-verified** (`email_verified_at = now()`), `is_demo` owners with dogs, friendships, a conversation and a few open reports for the admin. Demo-account protection from §5. A scheduled `demo-reset.yml` workflow re-seeds production every night through `fly ssh console`. The README gets demo credentials and a "try it with two browsers" walkthrough for walk mode. Lighthouse PWA and a11y pass (≥ 90). Rate limit review. Dependency audit in CI. README with architecture diagram, screenshots, live link and "privacy by design" section. ADRs for walk-mode design and same-origin deploy. | CI is green, coverage is ≥ 80%, and the README is complete. | `docs: README, ADRs and demo seed` |

**Dependencies:**
- 1→2→3 come first.
- 4 is needed by everything else, and 5 by every frontend step.
- 6 (verified email and `@RequireVerifiedEmail`) must come before every social step: 7 (`/users/:id`), 9, 10, 11, 12, 13–18. It comes straight after auth so that the coverage test is guarding routes before the first social route exists.
- 7 must come before 8, because 8 reuses the image pipeline.
- 9 must come before 10, because 10 moderates the reports from 9.
- 9 must also come before 11, 14 and 17, because they use the shared relationship rules.
- 12 must come before 13–18, because they need the socket infrastructure.
- 10 does not block anything, so it can move later if time is short.

---

## 10. Testing strategy

| Layer | Tooling | What is tested | Notes |
|---|---|---|---|
| Shared (`packages/shared`) | Vitest | Zod schemas accept and reject edge cases; constants stay consistent. | Fast and pure. |
| API — unit | Vitest + `unplugin-swc` | Services with mocked repositories (friend rules, walk lifecycle, token rotation). Pure domain code (`fuzzPosition` via `fast-check` property tests, distance buckets, relationship policy). Guards and pipes. | No I/O. Target ≥ 90% on `domain/` and services. |
| API — integration | Vitest + Testcontainers (`postgis/postgis`, `redis`, `minio`) + supertest + `socket.io-client` | Real HTTP through the Nest app: auth flows, DB constraints (unique pending index, cascades), Redis GEO queries and TTL expiry, socket handshake and event delivery, image pipeline to MinIO. Migrations run against a fresh DB. | One container set per test file worker. Tables are truncated between tests. Factories live in `test/factories`. |
| API — privacy assertions | Integration | True coordinates are never in Redis, logs or responses. Blocked users are invisible on every endpoint. Exported data is complete. Deletion leaves nothing behind. | Treated as release-blocking tests. |
| API — authz & email security | Integration (in-memory `MailerPort`) | Every `/admin/*` route returns 404 for non-admins (checked by a test that walks the route table). Tokens are single use, expire, and are stored only as hashes. Forgot-password responses are identical for existing and unknown emails. Reset revokes every session. | The route-table test fails if a new admin route forgets the guard. |
| API — verified-email coverage | Integration (`verified-email-coverage.int-spec.ts`) | Boots the full `AppModule` and uses `DiscoveryService`, `MetadataScanner` and `Reflector` to list **every** controller route (method + path) and every gateway `@SubscribeMessage` handler. It asserts that each one either has the `REQUIRE_VERIFIED_EMAIL` metadata (on the handler or its class) or appears in `verification-exempt.ts`. It also asserts that the allowlist contains no social path (`/users/:id`, `/friends`, `/friend-requests`, `/walk`, `/conversations`, `/blocks`, `/reports`, `/admin`) and no stale entries. A behaviour check follows: an unverified user calls one route from each gated group and gets `403 EMAIL_NOT_VERIFIED`, and calls each exempt own-profile/dog route and succeeds. | It fails with the exact route that is missing the decorator. New routes are gated unless someone deliberately allowlists them. |
| Web — unit/component | Vitest + React Testing Library + MSW + `@testing-library/user-event` | Forms (validation messages), API client refresh single-flight, socket event → query cache updates, walk countdown, user sheet states. | MapLibre is mocked (jsdom has no WebGL). Marker and data logic is tested separately from rendering. |
| E2E | Playwright (Chromium + mobile WebKit viewport) | Critical flows: register → the map shows the verify gate → add a dog while unverified → verify email (link read from the Mailpit HTTP API) → the map unlocks; forgot → reset password; demo login works without any email; **two browser contexts with `setGeolocation`** walk nearby, see each other, and send and accept a friend request; real-time DM; block hides the user from the map; delete account. | Runs against the Docker Compose `full` profile in CI. Social flows start from pre-verified factory users to stay fast; only the signup spec goes through Mailpit. Traces are uploaded on failure. |
| Smoke (prod) | `curl` in `deploy.yml` | `/health/ready` after each deploy. | Fails the workflow and leaves the previous Fly release running. |

Coverage gate: **80% lines/branches** for `apps/api` and `packages/shared`, and **70%** for `apps/web` (map rendering is excluded and covered by E2E). Coverage is enforced in `ci.yml`.

Following TDD, each step writes its tests first (red), then the code (green), then refactors.

---

## 11. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| Location de-anonymisation (trilateration, averaging) | HIGH | Session-stable fuzz offset, distance buckets, a 15 s throttle, reciprocity, and dedicated privacy tests. A home address could still be inferred if a user always starts walks at their door, so the consent screen says this plainly and suggests starting the walk once you are out of the house. |
| Harassment via location features | HIGH | Friends-only DMs, block in the MVP, report, friend request limits and decline cooldown, `friends` visibility option. |
| iOS PWA geolocation stops in background | MEDIUM | The staleness filter hides the marker. The UI explains that location sharing pauses while the app is closed. Native background tracking is out of scope, and that is also the more private behaviour. |
| Socket token expiry on long sessions | MEDIUM | `auth:expired` event, then REST refresh, then reconnect, handled in `SocketProvider` and tested. |
| Hosting cost / free tier changes (Fly, Neon, Upstash) | MEDIUM | Check pricing and PostGIS availability at step 3. The design only needs standard Postgres, Redis and S3, so providers can be swapped. Machines auto-stop when idle. |
| Upstash pub/sub and GEO behaviour differing from OSS Redis | LOW | Verify in step 3 with a smoke script. Fly's own Redis or Redis Cloud is the fallback. |
| Vitest + Nest decorator metadata | LOW | `unplugin-swc` is configured in step 1 and checked with a DI test. |
| Tile provider limits | LOW | OpenFreeMap allows production use; the style URL is configurable through env. |
| Email deliverability (verification and reset mail landing in spam) | MEDIUM | Resend with a verified sending domain, SPF and DKIM set up in step 6, plain-text alternative bodies. Verification is not needed to log in, so a lost email never locks anyone out of their account, and resend is available. A lost email does block social features, so the gate screen explains this and offers resend. Recruiters can use the pre-verified demo accounts instead. |
| Shared demo accounts abused or hijacked | MEDIUM | `is_demo` blocks password reset, password change and deletion. Nightly reset. Normal rate limits apply. Block and report work as usual. |
| Account enumeration through the auth endpoints | MEDIUM | Generic responses for forgot-password and login, constant-time comparisons, per-IP and per-email throttling. |
| Privilege escalation to admin | MEDIUM | No API that grants roles. Role is read from the DB on every admin request. 404 for non-admins. A route-table test enforces the guard. Admin credentials live only in Fly secrets. |

**Estimated complexity: HIGH overall (~21 sessions; step 10 is a short one).** Rough split: infra/CI/deploy 14%, auth with email flows and profiles 25%, friends, safety and admin 16%, walk mode 22%, messaging 13%, GDPR and polish 10%.

---

## 12. Roadmap after the MVP (short)

- **Web Push notifications (first item after the MVP).** Covers friend requests (new and accepted) and new messages. The VAPID key pair lives in secrets. `push_subscriptions` table (user_id, endpoint, p256dh, auth, created_at), cascaded on account deletion. The `web-push` library sends from a `PushNotifier` that sits next to the socket `Notifier`. A push goes out **only when the user has no live socket**, which is checked through Redis presence. Expired subscriptions (HTTP 404/410) are pruned. The service worker switches to `vite-plugin-pwa` `injectManifest` mode with `push` and `notificationclick` handlers that deep-link into the app. Settings get per-type toggles. Message pushes show only "New message from {name}", never the message body. iOS requires the PWA to be installed to the Home Screen (16.4+), and the UI says so.
- **Phase 2 — Q&A forum.** `questions`, `answers`, `votes` (unique per user and target, ±1), `tags` (food, toys, health, training, …). Postgres full-text search (`tsvector`). Accepted answer. Sort by votes or newest. Moderation reuses `reports`.
- **Phase 3 — Vet clinics.** Import from OSM through the Overpass API (`amenity=veterinary`) as a scheduled job, idempotent upsert keyed by `osm_id`. A `clinics` table with `geography(Point,4326)` and a GiST index, queried with `ST_DWithin` and `ST_Distance`. This is where Drizzle's PostGIS support is used. Reviews (1–5 stars plus text, one per user per clinic) and a materialised average rating. Clinic layer on the existing map.
- **Phase 4 (optional) — Dog-sitting listings.** Listings (offer or request, dates, price range, area as a coarse geohash rather than an address), applications, DM handoff, and reviews after completion.
