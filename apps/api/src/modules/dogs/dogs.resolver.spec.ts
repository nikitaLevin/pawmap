import { DOGS_PER_OWNER_MAX } from '@pawmap/shared-types';
import DataLoader from 'dataloader';
import { describe, expect, it, vi } from 'vitest';

import { type AuthPrincipal } from '../../common/auth/auth-principal.js';
import { encodeCursor } from '../../common/graphql/connection.js';
import { type RequestLoaders } from '../../common/graphql/request-loaders.js';
import { type Dog } from './dog.js';
import { DogsResolver } from './dogs.resolver.js';
import { type DogsService } from './dogs.service.js';

const PRINCIPAL: AuthPrincipal = {
  userId: '0190a5e8-0000-7000-8000-00000000000a',
  emailVerified: false,
};

function dog(n: number): Dog {
  return {
    id: `0190a5e8-0000-7000-8000-00000000000${String(n)}`,
    ownerId: PRINCIPAL.userId,
    name: `Dog ${String(n)}`,
    breed: 'beagle',
    birthDate: '2021-04-02',
    size: 'medium',
    temperament: ['calm'],
    sociability: 'friendly',
    createdAt: new Date(),
  };
}

const DOGS = [dog(1), dog(2), dog(3)];

function setup() {
  const batch = vi.fn((ownerIds: readonly string[]) =>
    Promise.resolve(ownerIds.map(() => DOGS as readonly Dog[])),
  );
  const loaders = { dogsByOwnerId: new DataLoader(batch) } as unknown as RequestLoaders;
  const service = {
    createDog: vi.fn(() => Promise.resolve(DOGS[0])),
    updateDog: vi.fn(() => Promise.resolve(DOGS[0])),
    deleteDog: vi.fn(() => Promise.resolve()),
  };
  return {
    batch,
    loaders,
    service,
    resolver: new DogsResolver(service as unknown as DogsService),
  };
}

describe('DogsResolver', () => {
  it('loads only the caller’s dogs through the request’s loader', async () => {
    const { batch, loaders, resolver } = setup();

    await resolver.myDogs(PRINCIPAL, { first: DOGS_PER_OWNER_MAX }, loaders);

    expect(batch).toHaveBeenCalledWith([PRINCIPAL.userId]);
  });

  it('pages with an opaque cursor', async () => {
    const { loaders, resolver } = setup();

    const page = await resolver.myDogs(PRINCIPAL, { first: 2 }, loaders);

    expect(page.items.map((entry) => entry.name)).toEqual(['Dog 1', 'Dog 2']);
    expect(page.nextCursor).toBe(encodeCursor(DOGS[1]?.id ?? ''));
  });

  it('maps dogs to the model without the owner or internal fields', async () => {
    const { resolver } = setup();

    const model = await resolver.createDog(PRINCIPAL, {
      name: 'Dog 1',
      breed: 'beagle',
      birthDate: null,
      size: 'medium',
      temperament: [],
      sociability: 'friendly',
    });

    expect(Object.keys(model).sort()).toEqual(
      ['birthDate', 'breed', 'id', 'name', 'size', 'sociability', 'temperament'].sort(),
    );
  });

  it('scopes update and delete to the caller', async () => {
    const { resolver, service } = setup();
    const id = DOGS[0]?.id ?? '';

    await resolver.updateDog(PRINCIPAL, id, { size: 'large' });
    const deleted = await resolver.deleteDog(PRINCIPAL, id);

    expect(service.updateDog).toHaveBeenCalledWith(PRINCIPAL.userId, id, { size: 'large' });
    expect(service.deleteDog).toHaveBeenCalledWith(PRINCIPAL.userId, id);
    expect(deleted).toBe(true);
  });
});
