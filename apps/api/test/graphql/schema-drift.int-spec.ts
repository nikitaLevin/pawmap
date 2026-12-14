import { readFile, writeFile } from 'node:fs/promises';

import { GraphQLSchemaHost } from '@nestjs/graphql';
import { type GraphQLObjectType } from 'graphql';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { printSchemaFile, SCHEMA_FILE_PATH } from '../support/schema-file.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

/** Set by `pnpm --filter @pawmap/api schema:generate` to rewrite the committed file. */
const UPDATE = process.env.UPDATE_GRAPHQL_SCHEMA === '1';

/**
 * Schema drift (PLAN §10.4): the schema the full app builds from its resolvers must equal the
 * committed `src/schema.gql`, which the web app's codegen reads. Booting the real AppModule
 * means no resolver can be left out of the check.
 */
describe('committed GraphQL schema', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    app = await createTestApp({ databaseUrl: database.url, redisUrl: inject('redisUrl') });
  });

  afterAll(async () => {
    await app?.close();
    await database?.drop();
  });

  it('matches the schema built from the resolvers (run `pnpm --filter @pawmap/api schema:generate`)', async () => {
    const built = printSchemaFile(started(app, 'app').get(GraphQLSchemaHost).schema);
    if (UPDATE) {
      await writeFile(SCHEMA_FILE_PATH, built);
    }

    const committed = await readFile(SCHEMA_FILE_PATH, 'utf8').catch(() => '');

    expect(committed).toBe(built);
  });

  it('gives every root field an explicit complexity, so no new operation is priced at 1', () => {
    const { schema } = started(app, 'app').get(GraphQLSchemaHost);
    const roots = [schema.getQueryType(), schema.getMutationType()].filter(
      (type): type is GraphQLObjectType => type !== null && type !== undefined,
    );
    const unpriced = roots.flatMap((type) =>
      Object.values(type.getFields())
        .filter((field) => typeof field.extensions.complexity !== 'number')
        .map((field) => `${type.name}.${field.name}`),
    );

    expect(unpriced).toEqual([]);
  });
});
