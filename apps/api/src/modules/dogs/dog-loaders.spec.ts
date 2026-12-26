import { describe, expect, it, vi } from 'vitest';

import { type Dog } from './dog.js';
import { createDogLoaders } from './dog-loaders.js';
import { type DogsRepository } from './dogs.repository.js';

const OWNER_A = '0190a5e8-0000-7000-8000-00000000000a';
const OWNER_B = '0190a5e8-0000-7000-8000-00000000000b';
const OWNER_C = '0190a5e8-0000-7000-8000-00000000000c';

function dog(id: string, ownerId: string): Dog {
  return {
    id,
    ownerId,
    name: `Dog ${id}`,
    breed: 'mixed',
    birthDate: null,
    size: 'small',
    temperament: [],
    sociability: 'friendly',
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };
}

function repositoryWith(dogs: readonly Dog[]) {
  const findByOwnerIds = vi.fn((ownerIds: readonly string[]) =>
    Promise.resolve(dogs.filter((entry) => ownerIds.includes(entry.ownerId))),
  );
  return { findByOwnerIds, repository: { findByOwnerIds } as unknown as DogsRepository };
}

describe('dogsByOwnerId', () => {
  it('loads many owners with one repository call and answers in key order', async () => {
    const { findByOwnerIds, repository } = repositoryWith([
      dog('1', OWNER_B),
      dog('2', OWNER_A),
      dog('3', OWNER_B),
    ]);
    const { dogsByOwnerId } = createDogLoaders(repository);

    const [a, b, c] = await Promise.all([
      dogsByOwnerId.load(OWNER_A),
      dogsByOwnerId.load(OWNER_B),
      dogsByOwnerId.load(OWNER_C),
    ]);

    expect(findByOwnerIds).toHaveBeenCalledTimes(1);
    expect(findByOwnerIds).toHaveBeenCalledWith([OWNER_A, OWNER_B, OWNER_C]);
    expect(a.map((entry) => entry.id)).toEqual(['2']);
    expect(b.map((entry) => entry.id)).toEqual(['1', '3']);
    expect(c).toEqual([]);
  });

  it('asks for a repeated owner once', async () => {
    const { findByOwnerIds, repository } = repositoryWith([dog('1', OWNER_A)]);
    const { dogsByOwnerId } = createDogLoaders(repository);

    await Promise.all([dogsByOwnerId.load(OWNER_A), dogsByOwnerId.load(OWNER_A)]);

    expect(findByOwnerIds).toHaveBeenCalledWith([OWNER_A]);
  });

  it('gives every call its own cache, so one request never sees another’s results', async () => {
    const { findByOwnerIds, repository } = repositoryWith([dog('1', OWNER_A)]);
    const first = createDogLoaders(repository);
    const second = createDogLoaders(repository);

    await first.dogsByOwnerId.load(OWNER_A);
    await second.dogsByOwnerId.load(OWNER_A);

    expect(first.dogsByOwnerId).not.toBe(second.dogsByOwnerId);
    expect(findByOwnerIds).toHaveBeenCalledTimes(2);
  });
});
