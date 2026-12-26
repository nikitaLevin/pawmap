import { type GraphQLRequestContextDidResolveOperation } from '@apollo/server';
import { buildSchema, GraphQLError, parse } from 'graphql';
import { describe, expect, it } from 'vitest';

import {
  connectionComplexity,
  createComplexityPlugin,
  DB_FIELD_COMPLEXITY,
} from './complexity.plugin.js';

const ROOT_COST = 10;

const schema = buildSchema(`
  type Me { id: ID!, displayName: String! }
  type Query { me: Me!, ping(times: Int!): String }
`);
// Code-first sets this through `@Query(() => MeModel, { complexity })`.
const meField = schema.getQueryType()?.getFields().me;
if (meField !== undefined) {
  meField.extensions = { complexity: ROOT_COST };
}

type Context = GraphQLRequestContextDidResolveOperation<Record<string, never>>;

function contextFor(query: string, variables: Record<string, unknown> = {}): Context {
  return {
    schema,
    document: parse(query),
    request: { query, variables },
    operationName: null,
  } as unknown as Context;
}

async function check(maxComplexity: number, query: string, variables?: Record<string, unknown>) {
  const plugin = createComplexityPlugin({ maxComplexity });
  const listener = await plugin.requestDidStart?.({} as never);
  await listener?.didResolveOperation?.(contextFor(query, variables));
}

function aliasedMe(count: number): string {
  const fields = Array.from({ length: count }, (_, index) => `m${String(index)}: me { id }`);
  return `{ ${fields.join(' ')} }`;
}

describe('createComplexityPlugin', () => {
  it('accepts a query within the budget', async () => {
    // me (10) + id (1)
    await expect(check(11, '{ me { id } }')).resolves.toBeUndefined();
  });

  it('rejects a query over the budget with BAD_USER_INPUT and both numbers', async () => {
    const rejection = check(10, '{ me { id } }');

    await expect(rejection).rejects.toThrow(GraphQLError);
    await expect(rejection).rejects.toMatchObject({
      message: 'Query complexity 11 exceeds the maximum of 10.',
      extensions: { code: 'BAD_USER_INPUT' },
    });
  });

  it('counts every alias of a field, so aliases cannot multiply work for free', async () => {
    // 100 × (10 + 1) = 1 100
    await expect(check(500, aliasedMe(100))).rejects.toMatchObject({
      message: 'Query complexity 1100 exceeds the maximum of 500.',
    });
  });

  it('counts fields inside fragments', async () => {
    const query = '{ me { ...F } } fragment F on Me { id displayName }';

    await expect(check(11, query)).rejects.toMatchObject({
      message: 'Query complexity 12 exceeds the maximum of 11.',
    });
  });

  it('refuses a fragment fan-out quickly instead of walking 2^n paths', async () => {
    const levels = 40;
    const fragments = Array.from({ length: levels }, (_, index) =>
      index === levels - 1
        ? `fragment F${String(index)} on Me { id }`
        : `fragment F${String(index)} on Me { ...F${String(index + 1)} ...F${String(index + 1)} }`,
    );
    const started = performance.now();

    await expect(check(500, `{ me { ...F0 } } ${fragments.join(' ')}`)).rejects.toMatchObject({
      extensions: { code: 'BAD_USER_INPUT' },
    });
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('reports invalid variables as BAD_USER_INPUT instead of an internal error', async () => {
    const query = 'query P($n: Int!) { ping(times: $n) }';

    await expect(check(500, query, { n: 'many' })).rejects.toMatchObject({
      extensions: { code: 'BAD_USER_INPUT' },
    });
  });
});

describe('connectionComplexity', () => {
  it('charges the DB cost plus the selection once per item the page can hold', () => {
    const estimate = connectionComplexity(10);

    expect(
      estimate({
        args: { first: 4 },
        childComplexity: 3,
        field: {} as never,

        type: {} as never,
      }),
    ).toBe(DB_FIELD_COMPLEXITY + 4 * 3);
  });

  it('uses the default page size when `first` is not given', () => {
    const estimate = connectionComplexity(10);

    expect(
      estimate({
        args: {},
        childComplexity: 3,
        field: {} as never,

        type: {} as never,
      }),
    ).toBe(DB_FIELD_COMPLEXITY + 10 * 3);
  });

  it.each([
    ['a negative first, which would lower the cost of the whole operation', -100_000, 1],
    ['zero', 0, 1],
    ['more than a page can hold', 1_000, 10],
  ])('prices %s as the nearest allowed page size', (_case, first, priced) => {
    const estimate = connectionComplexity(10);

    expect(
      estimate({ args: { first }, childComplexity: 3, field: {} as never, type: {} as never }),
    ).toBe(DB_FIELD_COMPLEXITY + priced * 3);
  });
});
