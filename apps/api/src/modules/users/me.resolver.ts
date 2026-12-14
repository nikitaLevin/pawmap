import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { minutes } from '@nestjs/throttler';
import { type UpdateMeInput as UpdateMePatch, updateMeInputSchema } from '@pawmap/shared-types';

import { type AuthPrincipal } from '../../common/auth/auth-principal.js';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import { GqlAuthGuard } from '../../common/auth/gql-auth.guard.js';
import { DB_FIELD_COMPLEXITY } from '../../common/graphql/complexity.plugin.js';
import { RateLimitPerUser } from '../../common/throttling/user-rate-limit.guard.js';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe.js';
import { MeModel, toMeModel } from './me.model.js';
import { UpdateMeInput } from './update-me.input.js';
import { UsersService } from './users.service.js';

/** Profile edits per account, on top of the per-IP limit. */
const UPDATE_ME_RATE_LIMIT = { name: 'update-me', limit: 20, ttl: minutes(1) };

/** `me` and `updateMe` (PLAN §5.1). Every operation needs a valid access token. */
@Resolver(() => MeModel)
@UseGuards(GqlAuthGuard)
export class MeResolver {
  constructor(private readonly users: UsersService) {}

  @Query(() => MeModel, { description: 'The signed-in owner.', complexity: DB_FIELD_COMPLEXITY })
  async me(@CurrentUser() principal: AuthPrincipal): Promise<MeModel> {
    return toMeModel(await this.users.getMe(principal.userId));
  }

  @Mutation(() => MeModel, {
    description: 'Changes the display name, bio or interests of the signed-in owner.',
    complexity: DB_FIELD_COMPLEXITY,
  })
  @RateLimitPerUser(UPDATE_ME_RATE_LIMIT)
  async updateMe(
    @CurrentUser() principal: AuthPrincipal,
    @Args('input', { type: () => UpdateMeInput }, new ZodValidationPipe(updateMeInputSchema))
    input: UpdateMePatch,
  ): Promise<MeModel> {
    return toMeModel(await this.users.updateMe(principal.userId, input));
  }
}
