import {
  type Breed,
  type DogSize,
  type DogSociability,
  type Temperament,
} from '@pawmap/shared-types';

/** A dog as the rest of the app sees it (PLAN §4 `dogs`). */
export interface Dog {
  readonly id: string;
  readonly ownerId: string;
  readonly name: string;
  readonly breed: Breed;
  /** `YYYY-MM-DD`, or `null` when the owner does not know it. */
  readonly birthDate: string | null;
  readonly size: DogSize;
  readonly temperament: readonly Temperament[];
  readonly sociability: DogSociability;
  readonly createdAt: Date;
}
