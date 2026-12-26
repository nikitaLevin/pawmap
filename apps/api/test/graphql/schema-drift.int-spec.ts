import { readFile, writeFile } from 'node:fs/promises';

import { GraphQLSchemaHost } from '@nestjs/graphql';
import { getNamedType, type GraphQLObjectType, isObjectType } from 'graphql';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { OwnersTestResolver } from '../support/owners-test.resolver.js';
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
        // A number, or an estimator such as `connectionComplexity` for paginated lists.
        .filter((field) => !['number', 'function'].includes(typeof field.extensions.complexity))
        .map((field) => `${type.name}.${field.name}`),
    );

    expect(unpriced).toEqual([]);
  });

  describe('dogs of other owners are not readable yet (public profiles are step 11)', () => {
    const DOG_TYPES = new Set(['Dog', 'DogConnection']);

    it('reaches Dog only through the caller’s own operations', () => {
      const { schema } = started(app, 'app').get(GraphQLSchemaHost);
      const paths = Object.values(schema.getTypeMap())
        .filter(isObjectType)
        .filter((type) => !type.name.startsWith('__'))
        .flatMap((type) =>
          Object.values(type.getFields())
            .filter((field) => DOG_TYPES.has(getNamedType(field.type).name))
            .map((field) => `${type.name}.${field.name}`),
        )
        .sort();

      expect(paths).toEqual([
        'DogConnection.items',
        'Mutation.createDog',
        'Mutation.updateDog',
        'Query.myDogs',
      ]);
    });

    it('has no argument that names an owner or a dog to read', () => {
      const { schema } = started(app, 'app').get(GraphQLSchemaHost);
      const myDogs = schema.getQueryType()?.getFields().myDogs;

      expect(myDogs?.args.map((arg) => arg.name).sort()).toEqual(['after', 'first']);
    });

    it('exposes no owner, owner id or photo key on Dog', () => {
      const { schema } = started(app, 'app').get(GraphQLSchemaHost);
      const dog = schema.getType('Dog');

      expect(isObjectType(dog) ? Object.keys(dog.getFields()).sort() : []).toEqual(
        ['birthDate', 'breed', 'id', 'name', 'size', 'sociability', 'temperament'].sort(),
      );
    });
  });

  describe('test-only resolvers never reach production', () => {
    it('keeps testOwners and TestOwner out of the committed schema', async () => {
      const committed = await readFile(SCHEMA_FILE_PATH, 'utf8');

      expect(committed).not.toMatch(/\btestOwners\b|\bTestOwner\b|\btestNode\b|\bTestNode\b/);
    });

    it('does not register OwnersTestResolver in AppModule', () => {
      const { schema } = started(app, 'app').get(GraphQLSchemaHost);

      expect(() => started(app, 'app').get(OwnersTestResolver, { strict: false })).toThrow();
      expect(schema.getQueryType()?.getFields().testOwners).toBeUndefined();
    });
  });
});
