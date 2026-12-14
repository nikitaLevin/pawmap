import { Field, Int, ObjectType, Query, Resolver } from '@nestjs/graphql';

const NODE_LEVELS = 12;

@ObjectType('TestNode')
export class TestNode {
  @Field(() => Int)
  readonly level!: number;

  @Field(() => TestNode, { nullable: true })
  readonly child!: TestNode | null;
}

function chain(level: number): TestNode {
  return { level, child: level < NODE_LEVELS ? chain(level + 1) : null };
}

/**
 * Test-only: `testNode` nests deeper than the depth limit, which the real schema (only `Me`
 * so far) cannot. Mounted with `createTestApp({ providers: [DeepTestResolver] })`.
 */
@Resolver()
export class DeepTestResolver {
  @Query(() => TestNode)
  testNode(): TestNode {
    return chain(1);
  }
}

/** `{ testNode { child { … level } } }` with `depth` levels of selection in total. */
export function deepQuery(depth: number): string {
  let selection = 'level';
  for (let level = 2; level < depth; level += 1) {
    selection = `child { ${selection} }`;
  }
  return `{ testNode { ${selection} } }`;
}
