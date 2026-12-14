import { describe, expect, it, vi } from 'vitest';

import { type AuthPrincipal } from '../../common/auth/auth-principal.js';
import { type User } from './user.js';
import { MeResolver } from './me.resolver.js';
import { type UsersService } from './users.service.js';

const PRINCIPAL: AuthPrincipal = {
  userId: '0192f5a0-0000-7000-8000-000000000001',
  emailVerified: false,
};

const USER: User = {
  id: PRINCIPAL.userId,
  email: 'alex@example.com',
  displayName: 'Alex',
  bio: 'Two dogs',
  interests: ['hiking'],
  emailVerifiedAt: new Date('2026-12-01T10:00:00Z'),
  role: 'user',
  isDemo: true,
};

function service(user: User = USER) {
  const getMe = vi.fn(() => Promise.resolve(user));
  const updateMe = vi.fn(() => Promise.resolve({ ...user, displayName: 'Sam' }));
  return { getMe, updateMe, users: { getMe, updateMe } as unknown as UsersService };
}

describe('MeResolver', () => {
  it('loads the authenticated user and maps it to the Me model', async () => {
    const { users, getMe } = service();

    const me = await new MeResolver(users).me(PRINCIPAL);

    expect(getMe).toHaveBeenCalledWith(PRINCIPAL.userId);
    expect(me).toEqual({
      id: USER.id,
      email: USER.email,
      displayName: 'Alex',
      bio: 'Two dogs',
      interests: ['hiking'],
      emailVerified: true,
      role: 'user',
    });
  });

  it('exposes no persistence-only or internal fields (no entity leakage)', async () => {
    const me = await new MeResolver(service().users).me(PRINCIPAL);

    expect(Object.keys(me).sort()).toEqual(
      ['bio', 'displayName', 'email', 'emailVerified', 'id', 'interests', 'role'].sort(),
    );
  });

  it('reports emailVerified from the account, not from the token claim', async () => {
    const { users } = service({ ...USER, emailVerifiedAt: null });

    const me = await new MeResolver(users).me({ ...PRINCIPAL, emailVerified: true });

    expect(me.emailVerified).toBe(false);
  });

  it('updates the authenticated user with the validated input and returns the new Me', async () => {
    const { users, updateMe } = service();

    const me = await new MeResolver(users).updateMe(PRINCIPAL, { displayName: 'Sam' });

    expect(updateMe).toHaveBeenCalledWith(PRINCIPAL.userId, { displayName: 'Sam' });
    expect(me.displayName).toBe('Sam');
  });
});
