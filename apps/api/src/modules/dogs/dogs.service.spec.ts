import { type CreateDogInput, DOGS_PER_OWNER_MAX } from '@pawmap/shared-types';
import { type EntityManager } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';

import { ConflictError, NotFoundError } from '../../common/errors/domain-error.js';
import { type TransactionRunner } from '../../infra/db/transaction-runner.js';
import { type Dog } from './dog.js';
import { type DogsRepository } from './dogs.repository.js';
import { DogsService } from './dogs.service.js';

const OWNER = '0190a5e8-0000-7000-8000-00000000000a';
const DOG_ID = '0190a5e8-0000-7000-8000-000000000001';
const INPUT: CreateDogInput = {
  name: 'Biscuit',
  breed: 'beagle',
  birthDate: null,
  size: 'medium',
  temperament: [],
  sociability: 'friendly',
};
const DOG: Dog = { ...INPUT, id: DOG_ID, ownerId: OWNER, createdAt: new Date() };
const MANAGER = {} as EntityManager;

function serviceWith(overrides: Partial<Record<keyof DogsRepository, unknown>>) {
  const repository = {
    lockOwner: vi.fn(() => Promise.resolve()),
    countByOwner: vi.fn(() => Promise.resolve(0)),
    create: vi.fn(() => Promise.resolve(DOG)),
    updateOwned: vi.fn(() => Promise.resolve(DOG)),
    deleteOwned: vi.fn(() => Promise.resolve(true)),
    findByOwnerIds: vi.fn(() => Promise.resolve([])),
    ...overrides,
  };
  const transactions: TransactionRunner = { run: (work) => work(MANAGER) };
  return {
    repository,
    service: new DogsService(repository as unknown as DogsRepository, transactions),
  };
}

describe('DogsService.createDog', () => {
  it('locks the owner, counts and creates in one transaction', async () => {
    const { repository, service } = serviceWith({});

    await expect(service.createDog(OWNER, INPUT)).resolves.toBe(DOG);

    expect(repository.lockOwner).toHaveBeenCalledWith(OWNER, MANAGER);
    expect(repository.countByOwner).toHaveBeenCalledWith(OWNER, MANAGER);
    expect(repository.create).toHaveBeenCalledWith(OWNER, INPUT, MANAGER);
  });

  it(`refuses dog number ${String(DOGS_PER_OWNER_MAX + 1)} with CONFLICT and creates nothing`, async () => {
    const { repository, service } = serviceWith({
      countByOwner: vi.fn(() => Promise.resolve(DOGS_PER_OWNER_MAX)),
    });

    await expect(service.createDog(OWNER, INPUT)).rejects.toThrow(ConflictError);
    expect(repository.create).not.toHaveBeenCalled();
  });
});

describe('DogsService.updateDog and deleteDog', () => {
  it('passes the caller as the owner, so the write is scoped to their dogs', async () => {
    const { repository, service } = serviceWith({});

    await service.updateDog(OWNER, DOG_ID, { size: 'large' });
    await service.deleteDog(OWNER, DOG_ID);

    expect(repository.updateOwned).toHaveBeenCalledWith(DOG_ID, OWNER, { size: 'large' });
    expect(repository.deleteOwned).toHaveBeenCalledWith(DOG_ID, OWNER);
  });

  it('answers NOT_FOUND for a dog that is missing or someone else’s, with one message', async () => {
    const { service } = serviceWith({
      updateOwned: vi.fn(() => Promise.resolve(null)),
      deleteOwned: vi.fn(() => Promise.resolve(false)),
    });

    const update = service.updateDog(OWNER, DOG_ID, { size: 'large' });
    const remove = service.deleteDog(OWNER, DOG_ID);

    await expect(update).rejects.toThrow(new NotFoundError('Dog not found'));
    await expect(remove).rejects.toThrow(new NotFoundError('Dog not found'));
  });
});
