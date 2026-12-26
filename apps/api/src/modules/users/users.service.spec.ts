import { describe, expect, it, vi } from 'vitest';

import { NotFoundError } from '../../common/errors/domain-error.js';
import { type User } from './user.js';
import { type UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

const USER: User = {
  id: '0192f5a0-0000-7000-8000-000000000001',
  email: 'alex@example.com',
  displayName: 'Alex',
  bio: null,
  interests: [],
  emailVerifiedAt: null,
  role: 'user',
  isDemo: false,
};

function repository(overrides: Partial<UsersRepository> = {}): UsersRepository {
  return {
    create: vi.fn(),
    findById: vi.fn(() => Promise.resolve(USER)),
    findCredentialsByEmail: vi.fn(),
    updateProfile: vi.fn(() => Promise.resolve({ ...USER, bio: 'Hi' })),
    findPasswordHash: vi.fn(),
    markEmailVerified: vi.fn(),
    updatePasswordHash: vi.fn(),
    ...overrides,
  };
}

describe('UsersService.getMe', () => {
  it('returns the caller’s account', async () => {
    await expect(new UsersService(repository()).getMe(USER.id)).resolves.toEqual(USER);
  });

  it('throws NOT_FOUND when the account behind a valid token is gone', async () => {
    const service = new UsersService(repository({ findById: vi.fn(() => Promise.resolve(null)) }));

    await expect(service.getMe(USER.id)).rejects.toThrow(NotFoundError);
  });
});

describe('UsersService.updateMe', () => {
  it('applies the validated patch to the caller’s own account only', async () => {
    const updateProfile = vi.fn(() => Promise.resolve({ ...USER, bio: 'Hi' }));

    const updated = await new UsersService(repository({ updateProfile })).updateMe(USER.id, {
      bio: 'Hi',
    });

    expect(updateProfile).toHaveBeenCalledWith(USER.id, { bio: 'Hi' });
    expect(updated.bio).toBe('Hi');
  });

  it('throws NOT_FOUND when the account is gone', async () => {
    const service = new UsersService(
      repository({ updateProfile: vi.fn(() => Promise.resolve(null)) }),
    );

    await expect(service.updateMe(USER.id, { bio: 'Hi' })).rejects.toThrow(NotFoundError);
  });
});
