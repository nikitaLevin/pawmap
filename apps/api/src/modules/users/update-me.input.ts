import { Field, InputType } from '@nestjs/graphql';
import { type Interest } from '@pawmap/shared-types';

import { InterestEnum } from './user-enums.js';

/**
 * The fields `updateMe` may change. Only their GraphQL types are declared here; the rules
 * (lengths, trimming, unique interests, at least one field) are `updateMeInputSchema` in
 * shared-types, applied by `ZodValidationPipe`. Anything else (`role`, `email`) is not part
 * of the input type, so GraphQL rejects it before the resolver runs.
 */
@InputType('UpdateMeInput', { description: 'A partial update of the own profile.' })
export class UpdateMeInput {
  @Field(() => String, { nullable: true })
  readonly displayName?: string;

  @Field(() => String, { nullable: true, description: 'Plain text; null or blank clears it.' })
  readonly bio?: string | null;

  @Field(() => [InterestEnum], { nullable: true })
  readonly interests?: readonly Interest[];
}
