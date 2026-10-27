# ADR 0001: Use Drizzle ORM for PostgreSQL + PostGIS

- **Status:** Superseded by [ADR 0002](0002-orm-typeorm.md) (2026-10-27)
- **Date:** 2026-10-24
- **Deciders:** Nikita
- **Context link:** [docs/PLAN.md §2](../PLAN.md#2-orm-decision-drizzle-vs-typeorm)

## Context

The `apps/api` backend (NestJS) persists data in PostgreSQL 17 with the PostGIS extension enabled. We have to choose a data-access layer. The two realistic candidates in the NestJS ecosystem are **TypeORM** and **Drizzle ORM**.

Constraints that shape the decision:

- **Spatial data.** PostGIS is enabled from the first migration. The MVP deliberately stores *no* spatial data in Postgres: live walk positions live only in Redis GEO with a TTL, for privacy (PLAN §1.2). Phase 3 (vet clinics) adds a `geography(Point, 4326)` column with a GiST index and queries it with `ST_DWithin` and `ST_Distance`. The ORM must handle this cleanly when we get there.
- **Type safety end to end.** The DTOs are zod schemas in `packages/shared`. Query results should be precisely typed, so that mapping them to DTOs is checked by the compiler.
- **Migrations.** We need reviewable SQL migrations that run as a Fly.io `release_command`. Generated diffs must not fight with PostGIS system objects.
- **Testability.** Integration tests run against real Postgres + PostGIS in Testcontainers. The client must be trivial to point at a throwaway database.
- **Portfolio quality.** Reviewers read this code. Idiomatic, explicit and readable data access matters more than framework magic.

## Options considered

| Criterion | TypeORM | Drizzle |
|---|---|---|
| PostGIS column types | `geometry` / `geography` with GeoJSON mapping; `spatial: true` indexes | Built-in `geometry()` (`point`, `xy` or tuple mode, SRID). `geography` needs a small `customType` |
| Spatial queries | Raw strings in the QueryBuilder; results loosely typed | Typed `sql<T>` template literals that compose with the query builder; parameters bound safely |
| Result typing | Decorator entities; partial selects and relations weakly typed | Inferred from a plain-TS schema, including partial selects and joins |
| Migrations | Auto-generation known for noisy or incorrect diffs, especially around extensions | `drizzle-kit generate` emits readable SQL; `extensionsFilters: ['postgis']` keeps PostGIS objects out of diffs |
| NestJS integration | Official `@nestjs/typeorm` | No official module; a ~20-line provider behind a `DRIZZLE` injection token |
| Testing | DataSource bootstrapping and metadata quirks | Plain client; easy to construct per test worker |
| Runtime model | Entity hydration, reflection metadata | Thin SQL builder, no hydration layer |

## Decision

Use **Drizzle ORM** (`drizzle-orm` + `drizzle-kit`) with the `node-postgres` driver.

- The schema lives in `apps/api/src/infra/db/schema/*.ts`. Migrations are generated into `apps/api/src/infra/db/migrations/` and committed as SQL.
- A `DrizzleModule` exposes the client under a `DRIZZLE` token. **Only repositories inject it**; services depend on repository interfaces (PLAN §3.4).
- `geography` columns (Phase 3) use a shared `customType` in `infra/db/columns.ts`. Spatial predicates are written with `sql<T>` and wrapped in repository methods, never scattered through services.
- Migration `0000` enables the `postgis` and `citext` extensions. `drizzle.config.ts` sets `extensionsFilters: ['postgis']`.

## Consequences

**Positive**
- Query results are typed from the schema, so DTO mapping errors are caught at compile time.
- Migrations are plain SQL that is easy to review in PRs, and they run unchanged in CI, Testcontainers and the Fly release command.
- Spatial SQL stays explicit and greppable, which makes the privacy-sensitive data paths easier to audit.
- A lighter runtime with no entity hydration.

**Negative / costs**
- No official Nest module, so we maintain a small provider and our own transaction-passing convention (`db.transaction()` passed explicitly to repositories).
- A `geography` type has to be written by hand.
- Fewer "batteries" than TypeORM (no lazy relations, no entity listeners). That is intentional: side effects belong in services.
- Drizzle is younger and moves quickly, so we pin versions and read changelogs on upgrade.

**Revisit if**
- Drizzle's PostGIS or migration tooling regresses in a way that blocks Phase 3, or
- the project moves to a stack where another data layer is the clear default.
