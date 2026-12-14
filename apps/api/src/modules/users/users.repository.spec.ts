import { QueryFailedError, type EntityManager, type Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';

import { ConflictError } from '../../common/errors/domain-error.js';
import { type UserEntity } from './user.entity.js';
import { TypeOrmUsersRepository } from './users.repository.js';

const NEW_USER = { email: 'alex@example.com', displayName: 'Alex', passwordHash: '$argon2id$…' };

const create = vi.fn((_entity: unknown, values: object) => ({ ...values }));

function managerSaving(save: () => Promise<unknown>): EntityManager {
  return { create, save: vi.fn(save) } as unknown as EntityManager;
}

function repository(manager: EntityManager): TypeOrmUsersRepository {
  return new TypeOrmUsersRepository({ manager } as unknown as Repository<UserEntity>);
}

describe('TypeOrmUsersRepository.create', () => {
  it('assigns a UUIDv7 id and returns the domain user without the hash', async () => {
    const manager = managerSaving(() =>
      Promise.resolve({
        ...NEW_USER,
        id: '0192f5a0-0000-7000-8000-000000000001',
        bio: null,
        interests: [],
        emailVerifiedAt: null,
        role: 'user',
        isDemo: false,
      }),
    );

    const user = await repository(manager).create(NEW_USER);

    expect(user).not.toHaveProperty('passwordHash');
    const [, values] = create.mock.calls.at(-1) as unknown as [unknown, { id: string }];
    expect(values.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
  });

  it('turns a unique violation on email into a ConflictError', async () => {
    const duplicate = new QueryFailedError(
      'INSERT',
      [],
      Object.assign(new Error('dup'), { code: '23505' }),
    );
    const manager = managerSaving(() => Promise.reject(duplicate));

    await expect(repository(manager).create(NEW_USER)).rejects.toThrow(ConflictError);
  });

  it('passes other database errors on unchanged', async () => {
    const failure = new Error('connection reset');
    const manager = managerSaving(() => Promise.reject(failure));

    await expect(repository(manager).create(NEW_USER)).rejects.toBe(failure);
  });
});

const STORED = {
  id: '0192f5a0-0000-7000-8000-000000000001',
  email: 'alex@example.com',
  displayName: 'Alex',
  bio: null,
  interests: [],
  emailVerifiedAt: null,
  passwordHash: '$argon2id$…',
  role: 'user',
  isDemo: false,
};

describe('TypeOrmUsersRepository.updateProfile', () => {
  function usersRepository(affected: number, stored: object | null) {
    const users = {
      update: vi.fn(() => Promise.resolve({ affected })),
      findOneBy: vi.fn(() => Promise.resolve(stored)),
    };
    return { users, repo: new TypeOrmUsersRepository(users as unknown as Repository<UserEntity>) };
  }

  it('writes only the patched profile columns and returns the updated domain user', async () => {
    const { users, repo } = usersRepository(1, { ...STORED, bio: 'Hi', interests: ['hiking'] });

    const user = await repo.updateProfile(STORED.id, { bio: 'Hi', interests: ['hiking'] });

    expect(users.update).toHaveBeenCalledWith(
      { id: STORED.id },
      { bio: 'Hi', interests: ['hiking'] },
    );
    expect(user).toMatchObject({ bio: 'Hi', interests: ['hiking'] });
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('never writes a column outside the profile, even if the patch carries one at runtime', async () => {
    const { users, repo } = usersRepository(1, STORED);
    const smuggled = {
      displayName: 'Sam',
      role: 'admin',
      email: 'x@y.z',
      emailVerifiedAt: new Date(),
    };

    await repo.updateProfile(STORED.id, smuggled);

    expect(users.update).toHaveBeenCalledWith({ id: STORED.id }, { displayName: 'Sam' });
  });

  it('drops a stored interest that is no longer on the shared list', async () => {
    const { repo } = usersRepository(1, { ...STORED, interests: ['hiking', 'retired_value'] });

    const user = await repo.updateProfile(STORED.id, { bio: 'Hi' });

    expect(user?.interests).toEqual(['hiking']);
  });

  it('returns null when no account has that id', async () => {
    const { repo } = usersRepository(0, null);

    await expect(repo.updateProfile(STORED.id, { bio: 'Hi' })).resolves.toBeNull();
  });
});
