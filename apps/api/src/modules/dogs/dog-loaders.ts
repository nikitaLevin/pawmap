import { Inject, Injectable } from '@nestjs/common';
import DataLoader from 'dataloader';

import { type Dog } from './dog.js';
import { DOGS_REPOSITORY, type DogsRepository } from './dogs.repository.js';

export interface DogLoaders {
  /** An owner's dogs, oldest first; `[]` for an owner without dogs. */
  readonly dogsByOwnerId: DataLoader<string, readonly Dog[]>;
}

/**
 * Builds fresh loaders. Called once per GraphQL request from the context factory
 * (graphql-options.ts), never kept at module level: a loader caches what it loaded, and a
 * cache shared between requests would hand one user's results to another and go stale.
 * Mutations do not clear it: no resolver writes dogs and then reads them through a loader in
 * the same request yet; one that does must call `clear(ownerId)` first.
 */
export function createDogLoaders(repository: DogsRepository): DogLoaders {
  return {
    dogsByOwnerId: new DataLoader<string, readonly Dog[]>(async (ownerIds) => {
      const dogs = await repository.findByOwnerIds(ownerIds);
      const byOwner = new Map<string, readonly Dog[]>();
      for (const dog of dogs) {
        byOwner.set(dog.ownerId, [...(byOwner.get(dog.ownerId) ?? []), dog]);
      }
      // DataLoader requires one result per key, in key order.
      return ownerIds.map((ownerId) => byOwner.get(ownerId) ?? []);
    }),
  };
}

/** Gives the GraphQL module a way to build {@link DogLoaders} without reaching into the module. */
@Injectable()
export class DogLoadersFactory {
  constructor(@Inject(DOGS_REPOSITORY) private readonly repository: DogsRepository) {}

  create(): DogLoaders {
    return createDogLoaders(this.repository);
  }
}
