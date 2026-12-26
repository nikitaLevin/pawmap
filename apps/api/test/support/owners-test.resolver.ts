import {
  Args,
  Context,
  Field,
  ID,
  ObjectType,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';

import { DB_FIELD_COMPLEXITY } from '../../src/common/graphql/complexity.plugin.js';
import { type RequestLoaders } from '../../src/common/graphql/request-loaders.js';
import { DogModel, toDogModel } from '../../src/modules/dogs/dog.model.js';

@ObjectType('TestOwner')
export class TestOwner {
  @Field(() => ID)
  readonly id!: string;
}

/**
 * Test-only: `testOwners(ids) { dogs { … } }` loads many owners' dogs in one operation through
 * the real `dogsByOwnerId` loader, which the real schema cannot do yet (`UserProfile.dogs`
 * arrives with step 11). Mounted with `createTestApp({ providers: [OwnersTestResolver] })`;
 * `schema-drift.int-spec.ts` asserts it never reaches the committed schema or AppModule.
 */
@Resolver(() => TestOwner)
export class OwnersTestResolver {
  @Query(() => [TestOwner], { complexity: DB_FIELD_COMPLEXITY })
  testOwners(@Args('ids', { type: () => [ID] }) ids: readonly string[]): readonly TestOwner[] {
    return ids.map((id) => ({ id }));
  }

  @ResolveField(() => [DogModel])
  async dogs(
    @Parent() owner: TestOwner,
    @Context('loaders') loaders: RequestLoaders,
  ): Promise<readonly DogModel[]> {
    return (await loaders.dogsByOwnerId.load(owner.id)).map(toDogModel);
  }
}
