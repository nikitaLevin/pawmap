import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  type Breed,
  BREEDS,
  type CreateDogInput,
  type Temperament,
  TEMPERAMENTS,
  type UpdateDogInput,
} from '@pawmap/shared-types';
import { type EntityManager, In, type QueryDeepPartialEntity, Repository } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';

import { NotFoundError } from '../../common/errors/domain-error.js';
import { isForeignKeyViolation } from '../../infra/db/postgres-errors.js';
import { type Dog } from './dog.js';
import { DogEntity } from './dog.entity.js';

/** Injection token for {@link DogsRepository}. */
export const DOGS_REPOSITORY = Symbol('DOGS_REPOSITORY');

export interface DogsRepository {
  /** Every dog of these owners, oldest first, in one query (the DataLoader batch). */
  findByOwnerIds(ownerIds: readonly string[]): Promise<readonly Dog[]>;
  /** Serialises dog creation per owner until the transaction ends (the per-owner cap). */
  lockOwner(ownerId: string, manager: EntityManager): Promise<void>;
  countByOwner(ownerId: string, manager: EntityManager): Promise<number>;
  /** Throws {@link NotFoundError} when the owner's account no longer exists. */
  create(ownerId: string, input: CreateDogInput, manager: EntityManager): Promise<Dog>;
  /** One statement scoped to the owner; `null` when no dog has that id *and* owner. */
  updateOwned(id: string, ownerId: string, patch: UpdateDogInput): Promise<Dog | null>;
  /** One statement scoped to the owner; `false` when no dog has that id *and* owner. */
  deleteOwned(id: string, ownerId: string): Promise<boolean>;
}

const KNOWN_BREEDS: ReadonlySet<string> = new Set(BREEDS);
const KNOWN_TEMPERAMENTS: ReadonlySet<string> = new Set(TEMPERAMENTS);

function isTemperament(value: string): value is Temperament {
  return KNOWN_TEMPERAMENTS.has(value);
}

function toDog(entity: DogEntity): Dog {
  return {
    id: entity.id,
    ownerId: entity.ownerId,
    name: entity.name,
    // Written only through the shared schema; a value retired from a list falls back.
    breed: KNOWN_BREEDS.has(entity.breed) ? (entity.breed as Breed) : 'other',
    birthDate: entity.birthDate,
    size: entity.size,
    temperament: entity.temperament.filter(isTemperament),
    sociability: entity.sociability,
    createdAt: entity.createdAt,
  };
}

/** The columns a patch may write, by name: `owner_id` or `photo_key` cannot be reached. */
function patchColumns(patch: UpdateDogInput): QueryDeepPartialEntity<DogEntity> {
  return {
    ...(patch.name === undefined ? {} : { name: patch.name }),
    ...(patch.breed === undefined ? {} : { breed: patch.breed }),
    ...(patch.birthDate === undefined ? {} : { birthDate: patch.birthDate }),
    ...(patch.size === undefined ? {} : { size: patch.size }),
    ...(patch.temperament === undefined ? {} : { temperament: [...patch.temperament] }),
    ...(patch.sociability === undefined ? {} : { sociability: patch.sociability }),
  };
}

@Injectable()
export class TypeOrmDogsRepository implements DogsRepository {
  constructor(@InjectRepository(DogEntity) private readonly dogs: Repository<DogEntity>) {}

  async findByOwnerIds(ownerIds: readonly string[]): Promise<readonly Dog[]> {
    if (ownerIds.length === 0) {
      return [];
    }
    const entities = await this.dogs.find({
      where: { ownerId: In([...ownerIds]) },
      order: { id: 'ASC' },
    });
    return entities.map(toDog);
  }

  async lockOwner(ownerId: string, manager: EntityManager): Promise<void> {
    // A namespace keeps this lock apart from the refresh-token family locks.
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `dogs:${ownerId}`,
    ]);
  }

  countByOwner(ownerId: string, manager: EntityManager): Promise<number> {
    return manager.countBy(DogEntity, { ownerId });
  }

  async create(ownerId: string, input: CreateDogInput, manager: EntityManager): Promise<Dog> {
    const entity = manager.create(DogEntity, {
      id: uuidv7(),
      ownerId,
      name: input.name,
      breed: input.breed,
      birthDate: input.birthDate,
      size: input.size,
      temperament: [...input.temperament],
      sociability: input.sociability,
    });
    try {
      return toDog(await manager.save(entity));
    } catch (error: unknown) {
      // The account was deleted while its access token was still valid (up to 15 min).
      if (isForeignKeyViolation(error)) {
        throw new NotFoundError('Account not found');
      }
      throw error;
    }
  }

  async updateOwned(id: string, ownerId: string, patch: UpdateDogInput): Promise<Dog | null> {
    const result = await this.dogs.update({ id, ownerId }, patchColumns(patch));
    if (result.affected === 0) {
      return null;
    }
    const entity = await this.dogs.findOneBy({ id, ownerId });
    return entity === null ? null : toDog(entity);
  }

  async deleteOwned(id: string, ownerId: string): Promise<boolean> {
    const result = await this.dogs.delete({ id, ownerId });
    return (result.affected ?? 0) > 0;
  }
}
