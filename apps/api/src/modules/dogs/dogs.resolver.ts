import { UseGuards } from '@nestjs/common';
import { Args, Context, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { minutes } from '@nestjs/throttler';
import {
  type CreateDogInput as CreateDogValues,
  createDogInputSchema,
  dogIdSchema,
  type DogPageArgs as DogPageValues,
  dogPageArgsSchema,
  DOGS_PER_OWNER_MAX,
  type UpdateDogInput as UpdateDogValues,
  updateDogInputSchema,
} from '@pawmap/shared-types';

import { type AuthPrincipal } from '../../common/auth/auth-principal.js';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import { GqlAuthGuard } from '../../common/auth/gql-auth.guard.js';
import {
  connectionComplexity,
  DB_FIELD_COMPLEXITY,
} from '../../common/graphql/complexity.plugin.js';
import { paginate } from '../../common/graphql/connection.js';
import { type RequestLoaders } from '../../common/graphql/request-loaders.js';
import { RateLimitPerUser } from '../../common/throttling/user-rate-limit.guard.js';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe.js';
import { CreateDogInput, DogPageArgs, UpdateDogInput } from './dog.inputs.js';
import { DogConnection, DogModel, toDogConnection, toDogModel } from './dog.model.js';
import { DogsService } from './dogs.service.js';

/** Dog edits per account and minute, on top of the per-IP limit (one bucket per mutation). */
const DOG_WRITE_LIMIT = { limit: 20, ttl: minutes(1) } as const;

/**
 * `myDogs`, `createDog`, `updateDog`, `deleteDog` (PLAN §5.1): the caller's own dogs only.
 * There is deliberately no query by owner or dog id yet (public profiles are step 11).
 */
@Resolver(() => DogModel)
@UseGuards(GqlAuthGuard)
export class DogsResolver {
  constructor(private readonly dogs: DogsService) {}

  @Query(() => DogConnection, {
    description: 'The signed-in owner’s dogs, oldest first.',
    complexity: connectionComplexity(DOGS_PER_OWNER_MAX),
  })
  async myDogs(
    @CurrentUser() principal: AuthPrincipal,
    @Args({ type: () => DogPageArgs }, new ZodValidationPipe(dogPageArgsSchema))
    page: DogPageValues,
    @Context('loaders') loaders: RequestLoaders,
  ): Promise<DogConnection> {
    const dogs = await loaders.dogsByOwnerId.load(principal.userId);
    return toDogConnection(paginate(dogs, page));
  }

  @Mutation(() => DogModel, { complexity: DB_FIELD_COMPLEXITY })
  @RateLimitPerUser({ name: 'create-dog', ...DOG_WRITE_LIMIT })
  async createDog(
    @CurrentUser() principal: AuthPrincipal,
    @Args('input', { type: () => CreateDogInput }, new ZodValidationPipe(createDogInputSchema))
    input: CreateDogValues,
  ): Promise<DogModel> {
    return toDogModel(await this.dogs.createDog(principal.userId, input));
  }

  @Mutation(() => DogModel, {
    description: 'Owner only; another owner’s dog is NOT_FOUND.',
    complexity: DB_FIELD_COMPLEXITY,
  })
  @RateLimitPerUser({ name: 'update-dog', ...DOG_WRITE_LIMIT })
  async updateDog(
    @CurrentUser() principal: AuthPrincipal,
    @Args('id', { type: () => ID }, new ZodValidationPipe(dogIdSchema)) id: string,
    @Args('input', { type: () => UpdateDogInput }, new ZodValidationPipe(updateDogInputSchema))
    input: UpdateDogValues,
  ): Promise<DogModel> {
    return toDogModel(await this.dogs.updateDog(principal.userId, id, input));
  }

  @Mutation(() => Boolean, {
    description: 'Owner only; another owner’s dog is NOT_FOUND.',
    complexity: DB_FIELD_COMPLEXITY,
  })
  @RateLimitPerUser({ name: 'delete-dog', ...DOG_WRITE_LIMIT })
  async deleteDog(
    @CurrentUser() principal: AuthPrincipal,
    @Args('id', { type: () => ID }, new ZodValidationPipe(dogIdSchema)) id: string,
  ): Promise<boolean> {
    await this.dogs.deleteDog(principal.userId, id);
    return true;
  }
}
