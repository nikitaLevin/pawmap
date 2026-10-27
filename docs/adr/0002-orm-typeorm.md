# ADR 0002: TypeORM supersedes ADR 0001 (Drizzle)

- **Status:** Accepted
- **Date:** 2026-10-27
- **Deciders:** Nikita
- **Supersedes:** [ADR 0001: Use Drizzle ORM for PostgreSQL + PostGIS](0001-orm-drizzle.md)
- **Context link:** [docs/PLAN.md §2](../PLAN.md#2-technology-decisions)

## Context

ADR 0001 chose Drizzle, mainly for end-to-end type inference and readable migrations. Plan rev. 4 changes the project's priorities and stack:

- **Learning goals.** Weeks 1–2 of the project are explicitly about **TypeORM, JWT and GraphQL**. The project exists to show skills that full-stack job postings in the NestJS ecosystem ask for, and TypeORM is the most common data layer there.
- **GraphQL code-first.** The API now uses `@nestjs/graphql` code-first, which is decorator-driven. TypeORM's decorator entities fit the same style and Nest's DI model (`@nestjs/typeorm`, `@InjectRepository`, `TypeOrmModule.forFeature`).
- **First-party Nest integration.** `@nestjs/typeorm` is an official package with documented patterns for testing, transactions and async configuration. With Drizzle we would hand-roll that module.
- **PostGIS for Phase 3.** TypeORM supports `geometry`/`geography` columns natively (`spatialFeatureType`, `srid`) and spatial indexes (`@Index({ spatial: true })`). No custom column type is needed.
- **Migration tooling.** TypeORM 0.3 can generate migrations from entity diffs and **verify there is no drift** (`migration:generate --check`), which CI can enforce.

The constraints listed in ADR 0001 still hold: reviewable SQL migrations, Testcontainers-friendly testing, explicit data access and portfolio-grade readability.

## Decision

Use **TypeORM 0.3.x** through `@nestjs/typeorm` with the `pg` driver.

- **DataSource:** one `DataSource` definition in `apps/api/src/infra/db/data-source.ts`, shared by Nest (`TypeOrmModule.forRootAsync`) and the TypeORM CLI.
- **Schema changes only through migrations:** `synchronize: false` and `migrationsRun: false` everywhere. Migrations run as the Fly `release_command` and in the Testcontainers harness.
- **Naming:** `SnakeNamingStrategy` (`typeorm-naming-strategies`), so columns are `snake_case` and properties `camelCase`.
- **Entities ≠ API types.** Entities (`*.entity.ts`) never leave the persistence layer. GraphQL models (`*.model.ts`) and REST DTOs are separate and mapped in services. Sensitive columns therefore can never reach the schema.
- **Repository pattern.** Only our repository classes inject `Repository<T>` or `DataSource`. Services depend on repository interfaces. Transactions use `dataSource.transaction(manager => …)`, and the `EntityManager` is passed down explicitly. There is no `@Transaction` decorator magic and no active-record style.
- **Handwritten SQL where decorators fall short.** Expression or partial indexes (for example `LEAST/GREATEST … WHERE status = 'pending'`), extensions (`postgis`, `citext`), and anything else entities cannot express go into migrations as raw SQL, with a comment.
- **Typed queries.**
  - Prefer `find*` and the query builder with `getMany()` / `getOne()`.
  - When `getRawMany()` is unavoidable (aggregates, spatial functions), the repository maps rows to an explicit readonly type. Raw results are never returned as `any`.
- **Phase 3 spatial:** `@Column({ type: 'geography', spatialFeatureType: 'Point', srid: 4326 })` plus `@Index({ spatial: true })`. Spatial predicates live in repository methods that use parameterised query-builder SQL.

## Consequences

**Positive**
- It matches the learning goals and the most common NestJS hiring stack.
- Official Nest integration covers DI, async config, `getRepositoryToken` for test overrides and module scoping.
- Decorator style matches the code-first GraphQL models, so the whole backend reads consistently.
- Native PostGIS column types for Phase 3.
- CI can block entity changes that have no migration (`migration:generate --check`).

**Negative / costs (and mitigations)**
- **Weaker result typing than Drizzle**, especially for relations, partial selects and raw queries. *Mitigation:* separate models and DTOs, explicit mapping in repositories, no `any` from raw queries, strict TS lint rules.
- **Generated migrations can be noisy or wrong.** *Mitigation:* every generated migration is reviewed by hand before commit, a CI drift check runs, and persistence integration tests run all migrations on an empty PostGIS database.
- **Decorators cannot express some constraints** (expression and partial indexes), so they are handwritten in migrations and covered by constraint tests.
- **More runtime machinery** (reflection metadata, entity hydration). This is acceptable at this scale; hot paths (the nearby-walkers enrichment) use a single query-builder query.
- **Maintenance pace.** TypeORM releases less often than Drizzle. *Mitigation:* pin minor versions and keep the data layer behind repository interfaces, so it could be swapped later.

**What changes from ADR 0001**
- The Drizzle provider, `DRIZZLE` token, `drizzle-kit` and the `geography` `customType` are dropped.
- The migrations directory moves to `apps/api/src/infra/db/migrations/` (TypeORM format).
- These stay the same: PostgreSQL 17 + PostGIS, the target schema (PLAN §4), repositories as the only data-access layer, explicit transactions and the Testcontainers testing approach.

**Revisit if**
- typing gaps cause recurring bugs that the mapping layer does not catch, or
- TypeORM's PostGIS or migration support blocks Phase 3.
