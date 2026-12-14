import { buildSchema, parse, validate } from 'graphql';
import { describe, expect, it } from 'vitest';

import { createDepthLimitRule, queryDepth } from './depth-limit.rule.js';

const schema = buildSchema(`
  type Node { id: ID!, child: Node }
  type Query { node: Node, ping: String }
`);

/** `node { child { … child { id } } }` with `depth` levels of selection in total. */
function nested(depth: number): string {
  let selection = 'id';
  for (let level = 2; level < depth; level += 1) {
    selection = `child { ${selection} }`;
  }
  return depth === 1 ? '{ ping }' : `{ node { ${selection} } }`;
}

function errorsFor(query: string, maxDepth: number): readonly string[] {
  return validate(schema, parse(query), [createDepthLimitRule(maxDepth)]).map(
    (error) => error.message,
  );
}

describe('queryDepth', () => {
  it('counts a root field as depth 1 and each nested selection set as one more', () => {
    expect(queryDepth(parse('{ ping }'))).toBe(1);
    expect(queryDepth(parse('{ node { id } }'))).toBe(2);
    expect(queryDepth(parse(nested(5)))).toBe(5);
  });

  it('follows named fragments, which cannot hide depth', () => {
    const query = `
      { node { ...Deep } }
      fragment Deep on Node { child { child { id } } }
    `;

    expect(queryDepth(parse(query))).toBe(4);
  });

  it('does not add depth for inline fragments', () => {
    expect(queryDepth(parse('{ node { ... on Node { child { id } } } }'))).toBe(3);
  });

  it('takes the deepest operation of a document', () => {
    expect(queryDepth(parse(`query A { ping } query B ${nested(4)}`))).toBe(4);
  });

  it('ignores introspection fields, so the Sandbox can load the schema outside production', () => {
    const query =
      '{ __schema { types { fields { type { ofType { ofType { ofType { name } } } } } } } }';

    expect(queryDepth(parse(query))).toBe(0);
  });

  it('terminates on a fragment cycle, which the spec rules reject on their own', () => {
    const query = `
      { node { ...A } }
      fragment A on Node { child { ...B } }
      fragment B on Node { child { ...A } }
    `;

    expect(queryDepth(parse(query))).toBeGreaterThan(0);
  });
});

describe('queryDepth on a fragment fan-out', () => {
  /** Each fragment spreads the next one twice: 2^levels paths without memoisation. */
  function fragmentBomb(levels: number): string {
    const fragments = Array.from({ length: levels }, (_, index) =>
      index === levels - 1
        ? `fragment F${String(index)} on Node { id }`
        : `fragment F${String(index)} on Node { ...F${String(index + 1)} ...F${String(index + 1)} }`,
    );
    return `{ node { ...F0 } } ${fragments.join(' ')}`;
  }

  it('measures each fragment once, so 40 levels of fan-out finish at once', () => {
    const document = parse(fragmentBomb(40));
    const started = performance.now();

    const depth = queryDepth(document);

    expect(depth).toBe(2);
    expect(performance.now() - started).toBeLessThan(50);
  });

  it('still counts the depth a shared fragment adds at every place it is spread', () => {
    const query = `
      { node { ...Deep child { ...Deep } } }
      fragment Deep on Node { child { child { id } } }
    `;

    expect(queryDepth(parse(query))).toBe(5);
  });
});

describe('createDepthLimitRule', () => {
  it('accepts a query at exactly the limit', () => {
    expect(errorsFor(nested(7), 7)).toEqual([]);
  });

  it('rejects a query one level over the limit and names both numbers', () => {
    expect(errorsFor(nested(8), 7)).toEqual(['Query depth 8 exceeds the maximum of 7.']);
  });
});
