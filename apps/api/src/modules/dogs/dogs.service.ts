import { Inject, Injectable } from '@nestjs/common';
import { type CreateDogInput, DOGS_PER_OWNER_MAX, type UpdateDogInput } from '@pawmap/shared-types';

import { ConflictError, NotFoundError } from '../../common/errors/domain-error.js';
import { TRANSACTION_RUNNER, type TransactionRunner } from '../../infra/db/transaction-runner.js';
import { type Dog } from './dog.js';
import { DOGS_REPOSITORY, type DogsRepository } from './dogs.repository.js';

/** The same answer for "no such dog" and "not your dog", so ids of other dogs reveal nothing. */
const DOG_NOT_FOUND = 'Dog not found';

/** The caller's own dogs. Reading other owners' dogs arrives with public profiles (step 11). */
@Injectable()
export class DogsService {
  constructor(
    @Inject(DOGS_REPOSITORY) private readonly dogs: DogsRepository,
    @Inject(TRANSACTION_RUNNER) private readonly transactions: TransactionRunner,
  ) {}

  /**
   * At most {@link DOGS_PER_OWNER_MAX} per owner. The per-owner lock makes count-then-insert
   * atomic, so concurrent requests cannot both take the last place.
   */
  createDog(ownerId: string, input: CreateDogInput): Promise<Dog> {
    return this.transactions.run(async (manager) => {
      await this.dogs.lockOwner(ownerId, manager);
      if ((await this.dogs.countByOwner(ownerId, manager)) >= DOGS_PER_OWNER_MAX) {
        throw new ConflictError(`An owner can have at most ${String(DOGS_PER_OWNER_MAX)} dogs`);
      }
      return this.dogs.create(ownerId, input, manager);
    });
  }

  async updateDog(ownerId: string, dogId: string, patch: UpdateDogInput): Promise<Dog> {
    const dog = await this.dogs.updateOwned(dogId, ownerId, patch);
    if (dog === null) {
      throw new NotFoundError(DOG_NOT_FOUND);
    }
    return dog;
  }

  async deleteDog(ownerId: string, dogId: string): Promise<void> {
    if (!(await this.dogs.deleteOwned(dogId, ownerId))) {
      throw new NotFoundError(DOG_NOT_FOUND);
    }
  }
}
