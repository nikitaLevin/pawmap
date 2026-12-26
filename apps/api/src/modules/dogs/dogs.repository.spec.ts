import { type EntityManager, QueryFailedError, type Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';

import { NotFoundError } from '../../common/errors/domain-error.js';

import { type DogEntity } from './dog.entity.js';
import { TypeOrmDogsRepository } from './dogs.repository.js';

const OWNER = '0190a5e8-0000-7000-8000-00000000000a';
const DOG_ID = '0190a5e8-0000-7000-8000-000000000001';

function entity(overrides: Partial<DogEntity> = {}): DogEntity {
  return {
    id: DOG_ID,
    ownerId: OWNER,
    owner: undefined as never,
    name: 'Biscuit',
    breed: 'beagle',
    birthDate: null,
    size: 'small',
    temperament: ['calm'],
    sociability: 'friendly',
    photoKey: 'uploads/biscuit.webp',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function repositoryWith(fake: Partial<Record<keyof Repository<DogEntity>, unknown>>) {
  return new TypeOrmDogsRepository(fake as unknown as Repository<DogEntity>);
}

describe('TypeOrmDogsRepository', () => {
  it('does not query for an empty batch', async () => {
    const find = vi.fn();

    await expect(repositoryWith({ find }).findByOwnerIds([])).resolves.toEqual([]);
    expect(find).not.toHaveBeenCalled();
  });

  it('maps rows to the domain type without the photo key or owner relation', async () => {
    const find = vi.fn(() => Promise.resolve([entity()]));

    const [dog] = await repositoryWith({ find }).findByOwnerIds([OWNER]);

    expect(dog).not.toHaveProperty('photoKey');
    expect(dog).not.toHaveProperty('owner');
    expect(dog).toMatchObject({ id: DOG_ID, ownerId: OWNER, breed: 'beagle' });
  });

  it('falls back for values retired from the shared lists', async () => {
    const find = vi.fn(() =>
      Promise.resolve([entity({ breed: 'retired_breed', temperament: ['calm', 'retired'] })]),
    );

    const [dog] = await repositoryWith({ find }).findByOwnerIds([OWNER]);

    expect(dog).toMatchObject({ breed: 'other', temperament: ['calm'] });
  });

  it('scopes an update to the owner and writes only the patched columns, by name', async () => {
    const update = vi.fn(() => Promise.resolve({ affected: 1 }));
    const findOneBy = vi.fn(() => Promise.resolve(entity({ size: 'large' })));
    const patch = { size: 'large', ownerId: 'someone-else', photoKey: 'x' } as never;

    await repositoryWith({ update, findOneBy }).updateOwned(DOG_ID, OWNER, patch);

    expect(update).toHaveBeenCalledWith({ id: DOG_ID, ownerId: OWNER }, { size: 'large' });
    expect(findOneBy).toHaveBeenCalledWith({ id: DOG_ID, ownerId: OWNER });
  });

  it('returns null when no dog of that owner was updated', async () => {
    const update = vi.fn(() => Promise.resolve({ affected: 0 }));

    await expect(
      repositoryWith({ update }).updateOwned(DOG_ID, OWNER, { name: 'X' }),
    ).resolves.toBeNull();
  });

  it('scopes a delete to the owner and reports whether a row went', async () => {
    const remove = vi
      .fn()
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 0 });
    const repository = repositoryWith({ delete: remove });

    await expect(repository.deleteOwned(DOG_ID, OWNER)).resolves.toBe(true);
    await expect(repository.deleteOwned(DOG_ID, OWNER)).resolves.toBe(false);
    expect(remove).toHaveBeenCalledWith({ id: DOG_ID, ownerId: OWNER });
  });

  it('answers NOT_FOUND when the owner’s account is gone (foreign key), never a 500', async () => {
    const missingOwner = new QueryFailedError(
      'INSERT',
      [],
      Object.assign(new Error('fk'), { code: '23503' }),
    );
    const manager = {
      create: vi.fn((_entity: unknown, values: object) => values),
      save: vi.fn(() => Promise.reject(missingOwner)),
    } as unknown as EntityManager;
    const input = {
      name: 'Biscuit',
      breed: 'beagle',
      birthDate: null,
      size: 'small',
      temperament: [],
      sociability: 'friendly',
    } as const;

    await expect(
      repositoryWith({}).create(OWNER, { ...input, temperament: [] }, manager),
    ).rejects.toThrow(NotFoundError);
  });
});
