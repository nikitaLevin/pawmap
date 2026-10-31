# ADR 0004: Own Redis throttler storage and zod → OpenAPI until Nest 12 support

- **Status:** Accepted (interim)
- **Date:** 2026-10-31
- **Deciders:** Nikita
- **Context link:** [docs/PLAN.md §3.1 and §9 step 4](../PLAN.md#9-implementation-order)

## Context

The plan named two community packages for step 4:

- `@nest-lab/throttler-storage-redis` for `@nestjs/throttler`'s Redis storage.
- `nestjs-zod` to validate REST DTOs and feed Swagger from the shared zod schemas.

At step 4 (October 2026), neither declares support for NestJS 12, which the project is on:
the throttler storage's peer range ends at Nest 11, and `nestjs-zod` 5.5 at Nest 11 and
`@nestjs/swagger` 11. Installing them anyway would mean peer-dependency warnings on the auth
path and no upstream testing against our versions.

## Decision

Until those packages support Nest 12, use two small in-repo replacements:

- **`RedisThrottlerStorage`** (`apps/api/src/infra/redis/redis-throttler.storage.ts`): one Lua
  script per request, a fixed-window counter plus a block key, both with a TTL. Integration
  tests run it against real Redis.
- **`ZodValidationPipe` + `z.toJSONSchema`** (`common/validation/zod-validation.pipe.ts`,
  `common/http/openapi.ts`): bodies are validated by the shared schema, and Swagger's
  `@ApiBody` and `@ApiResponse` schemas are generated from the same schema (OpenAPI 3.0 target).

## Consequences

- About 150 lines of our own code instead of two dependencies. Both pieces are covered by unit
  and integration tests, and their interfaces match what the packages would provide
  (`ThrottlerStorage`; a pipe plus schema objects), so swapping back touches only a few files.
- Swagger shows zod's JSON Schema output, which is accurate but less polished than generated DTO
  classes (no named component schemas).

## Revisit

Replace either piece with its package once a release supports Nest 12 and is older than pnpm's
minimum release age. Check at step 23 (hardening) at the latest. When replaced, mark this ADR
superseded and update PLAN §3.1.
