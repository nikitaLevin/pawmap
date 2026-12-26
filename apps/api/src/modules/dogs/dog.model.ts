import { Field, ID, ObjectType } from '@nestjs/graphql';
import {
  type Breed,
  type DogSize,
  type DogSociability,
  type Temperament,
} from '@pawmap/shared-types';

import { type Connection } from '../../common/graphql/connection.js';
import { type Dog } from './dog.js';
import { BreedEnum, DogSizeEnum, DogSociabilityEnum, TemperamentEnum } from './dog-enums.js';

/**
 * `Dog`: one of the signed-in owner's dogs. A GraphQL class separate from `DogEntity`, so only
 * these fields reach the schema: no owner, owner id or photo key.
 */
@ObjectType('Dog', { description: 'A dog of the signed-in owner.' })
export class DogModel {
  @Field(() => ID)
  readonly id!: string;

  @Field(() => String)
  readonly name!: string;

  @Field(() => BreedEnum)
  readonly breed!: Breed;

  @Field(() => String, { nullable: true, description: '`YYYY-MM-DD`; null when unknown.' })
  readonly birthDate!: string | null;

  @Field(() => DogSizeEnum)
  readonly size!: DogSize;

  @Field(() => [TemperamentEnum])
  readonly temperament!: readonly Temperament[];

  @Field(() => DogSociabilityEnum)
  readonly sociability!: DogSociability;
}

@ObjectType('DogConnection', { description: 'A page of dogs, oldest first.' })
export class DogConnection {
  @Field(() => [DogModel])
  readonly items!: readonly DogModel[];

  @Field(() => String, { nullable: true, description: 'Pass as `after` for the next page.' })
  readonly nextCursor!: string | null;
}

export function toDogModel(dog: Dog): DogModel {
  return {
    id: dog.id,
    name: dog.name,
    breed: dog.breed,
    birthDate: dog.birthDate,
    size: dog.size,
    temperament: dog.temperament,
    sociability: dog.sociability,
  };
}

export function toDogConnection(page: Connection<Dog>): DogConnection {
  return { items: page.items.map(toDogModel), nextCursor: page.nextCursor };
}
