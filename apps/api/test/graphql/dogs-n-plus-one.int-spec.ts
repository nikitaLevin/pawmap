import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { registerUser } from '../support/auth-client.js';
import { graphql } from '../support/graphql-client.js';
import { OwnersTestResolver } from '../support/owners-test.resolver.js';
import { countQueries, dogReads, type QueryCounter } from '../support/query-counter.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

const OWNER_COUNTS = [1, 5, 20] as const;
const DOGS_EACH = 2;

const QUERY = `query Owners($ids: [ID!]!) { testOwners(ids: $ids) { id dogs { id name } } }`;

const responseSchema = z.object({
  testOwners: z.array(
    z.object({ id: z.string(), dogs: z.array(z.object({ id: z.string(), name: z.string() })) }),
  ),
});

/**
 * N+1 (PLAN §5.1): loading N owners' dogs through `dogsByOwnerId` costs one SQL query on
 * `dogs`, whatever N is. Queries are counted at TypeORM's logger, so every statement counts,
 * not just the repository calls.
 */
describe('dogsByOwnerId batches N owners into one query', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;
  let counter: QueryCounter | undefined;
  let ownerIds: readonly string[] = [];

  const http = (): HttpApp => started(app, 'app');

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    app = await createTestApp({
      databaseUrl: database.url,
      redisUrl: inject('redisUrl'),
      providers: [OwnersTestResolver],
    });
    const dataSource = http().get(DataSource);
    const ids: string[] = [];
    for (let index = 0; index < Math.max(...OWNER_COUNTS); index += 1) {
      const { session } = await registerUser(http());
      ids.push(session.user.id);
      for (let dog = 0; dog < DOGS_EACH; dog += 1) {
        await dataSource.query(
          `INSERT INTO dogs (id, owner_id, name, breed, size, sociability)
           VALUES (gen_random_uuid(), $1, $2, 'mixed', 'small', 'friendly')`,
          [session.user.id, `Dog ${String(index)}-${String(dog)}`],
        );
      }
    }
    ownerIds = ids;
    counter = countQueries(dataSource);
  });

  afterAll(async () => {
    counter?.stop();
    await app?.close();
    await database?.drop();
  });

  it.each(OWNER_COUNTS)('runs exactly one dogs query for %i owners', async (count) => {
    const queries = started(counter, 'counter');
    const ids = ownerIds.slice(0, count);
    queries.reset();

    const response = await graphql(http(), { query: QUERY, variables: { ids } });

    expect(response.errors).toBeUndefined();
    const { testOwners } = responseSchema.parse(response.data);
    expect(testOwners.map((owner) => owner.dogs.length)).toEqual(ids.map(() => DOGS_EACH));
    expect(dogReads(queries.queries())).toHaveLength(1);
    // Nothing else runs per owner either: the whole request is a fixed number of statements.
    expect(queries.queries()).toHaveLength(1);
  });

  it('gives each owner exactly their own dogs', async () => {
    const ids = ownerIds.slice(0, 5);
    const dataSource = http().get(DataSource);

    const response = await graphql(http(), { query: QUERY, variables: { ids } });

    const { testOwners } = responseSchema.parse(response.data);
    for (const owner of testOwners) {
      const rows = z
        .array(z.object({ id: z.string() }))
        .parse(
          await dataSource.query('SELECT id FROM dogs WHERE owner_id = $1 ORDER BY id', [owner.id]),
        );
      expect(owner.dogs.map((dog) => dog.id)).toEqual(rows.map((row) => row.id));
    }
  });

  it('the counter does see per-owner queries, so the assertion above can fail', async () => {
    const queries = started(counter, 'counter');
    const dataSource = http().get(DataSource);
    queries.reset();

    for (const ownerId of ownerIds.slice(0, 3)) {
      await dataSource.query('SELECT * FROM "dogs" WHERE owner_id = $1', [ownerId]);
    }

    expect(dogReads(queries.queries())).toHaveLength(3);
  });
});
