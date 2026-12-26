import { ArgsType, Field, InputType, Int } from '@nestjs/graphql';
import {
  type Breed,
  type DogSize,
  type DogSociability,
  DOGS_PER_OWNER_MAX,
  type Temperament,
} from '@pawmap/shared-types';

import { BreedEnum, DogSizeEnum, DogSociabilityEnum, TemperamentEnum } from './dog-enums.js';

/*
 * Only the GraphQL types are declared here; the rules (lengths, trimming, dates, unique tags,
 * strict keys) are the shared zod schemas in shared-types/schemas/dog.ts, applied by
 * `ZodValidationPipe`. A field that is not declared (`ownerId`, `photoKey`) is refused by
 * GraphQL before the resolver runs.
 */

@InputType('CreateDogInput')
export class CreateDogInput {
  @Field(() => String)
  readonly name!: string;

  @Field(() => BreedEnum)
  readonly breed!: Breed;

  @Field(() => String, { nullable: true, description: '`YYYY-MM-DD`, not in the future.' })
  readonly birthDate?: string | null;

  @Field(() => DogSizeEnum)
  readonly size!: DogSize;

  @Field(() => [TemperamentEnum], { nullable: true })
  readonly temperament?: readonly Temperament[];

  @Field(() => DogSociabilityEnum)
  readonly sociability!: DogSociability;
}

@InputType('UpdateDogInput', { description: 'A partial update; only birthDate can be null.' })
export class UpdateDogInput {
  @Field(() => String, { nullable: true })
  readonly name?: string;

  @Field(() => BreedEnum, { nullable: true })
  readonly breed?: Breed;

  @Field(() => String, { nullable: true })
  readonly birthDate?: string | null;

  @Field(() => DogSizeEnum, { nullable: true })
  readonly size?: DogSize;

  @Field(() => [TemperamentEnum], { nullable: true })
  readonly temperament?: readonly Temperament[];

  @Field(() => DogSociabilityEnum, { nullable: true })
  readonly sociability?: DogSociability;
}

@ArgsType()
export class DogPageArgs {
  @Field(() => Int, { defaultValue: DOGS_PER_OWNER_MAX })
  readonly first!: number;

  @Field(() => String, { nullable: true, description: 'A `nextCursor` from the previous page.' })
  readonly after?: string | null;
}
