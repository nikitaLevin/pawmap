import { registerEnumType } from '@nestjs/graphql';
import {
  type Breed,
  BREEDS,
  DOG_SIZES,
  DOG_SOCIABILITY,
  type DogSize,
  type DogSociability,
  type Temperament,
  TEMPERAMENTS,
} from '@pawmap/shared-types';

import { enumOf } from '../users/user-enums.js';

/** GraphQL enums from the shared lists, so GraphQL itself refuses a value not on them. */
export const BreedEnum: { readonly [K in Breed]: K } = enumOf(BREEDS);
export const DogSizeEnum: { readonly [K in DogSize]: K } = enumOf(DOG_SIZES);
export const DogSociabilityEnum: { readonly [K in DogSociability]: K } = enumOf(DOG_SOCIABILITY);
export const TemperamentEnum: { readonly [K in Temperament]: K } = enumOf(TEMPERAMENTS);

registerEnumType(BreedEnum, { name: 'Breed', description: 'BREEDS in shared-types.' });
registerEnumType(DogSizeEnum, { name: 'DogSize' });
registerEnumType(DogSociabilityEnum, {
  name: 'DogSociability',
  description: 'How well the dog gets on with other dogs.',
});
registerEnumType(TemperamentEnum, {
  name: 'Temperament',
  description: 'TEMPERAMENTS in shared-types.',
});
