import { type EntityManager } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ConflictError,
  RateLimitedError,
  UnauthenticatedError,
} from '../../common/errors/domain-error.js';
import { type TransactionRunner } from '../../infra/db/transaction-runner.js';
import { type NewUser, type User, type UserCredentials } from '../users/user.js';
import { type UsersRepository } from '../users/users.repository.js';
import { type AccessTokenService } from './access-token.js';
import { AuthService } from './auth.service.js';
import { type LoginAttemptLimiter } from './login-attempt-limiter.js';
import { type PasswordHasher } from './password-hasher.js';
import { type IssuedRefreshToken, type RefreshTokenService } from './refresh-token.service.js';
import { type PendingEmail } from '../../infra/queue/notifications.queue.js';
import { type EmailSender } from './email/email-sender.js';
import { type EmailVerificationService } from './email/email-verification.service.js';

const MANAGER = { tag: 'transaction' } as unknown as EntityManager;
const USER_ID = '0192f5a0-0000-7000-8000-000000000001';
const EXPIRES_AT = new Date('2026-11-30T12:00:00.000Z');

const CLIENT_IP = '203.0.113.7';

const REGISTER = { email: 'alex@example.com', password: 'correct horse', displayName: 'Alex' };

function user(overrides: Partial<User> = {}): User {
  return {
    id: USER_ID,
    email: REGISTER.email,
    displayName: REGISTER.displayName,
    bio: null,
    interests: [],
    emailVerifiedAt: null,
    role: 'user',
    isDemo: false,
    ...overrides,
  };
}

class FakeUsersRepository implements UsersRepository {
  users: readonly UserCredentials[] = [];
  readonly createManagers: (EntityManager | undefined)[] = [];

  create(newUser: NewUser, manager?: EntityManager): Promise<User> {
    this.createManagers.push(manager);
    if (this.users.some((entry) => entry.user.email === newUser.email)) {
      return Promise.reject(new ConflictError('Email is already registered'));
    }
    const created = user({ email: newUser.email, displayName: newUser.displayName });
    this.users = [...this.users, { user: created, passwordHash: newUser.passwordHash }];
    return Promise.resolve(created);
  }

  findById(id: string): Promise<User | null> {
    return Promise.resolve(this.users.find((entry) => entry.user.id === id)?.user ?? null);
  }

  findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    return Promise.resolve(this.users.find((entry) => entry.user.email === email) ?? null);
  }

  updateProfile(): Promise<User | null> {
    return Promise.reject(new Error('Not used by AuthService'));
  }

  findPasswordHash(id: string): Promise<string | null> {
    return Promise.resolve(this.users.find((entry) => entry.user.id === id)?.passwordHash ?? null);
  }

  markEmailVerified(): Promise<void> {
    return Promise.reject(new Error('Not used by AuthService'));
  }

  updatePasswordHash(): Promise<void> {
    return Promise.reject(new Error('Not used by AuthService'));
  }
}

const VERIFY_EMAIL: PendingEmail = {
  sourceId: '00000000-0000-7000-8000-000000000e01',
  job: {
    name: 'email.verify',
    data: {
      emailTokenId: '00000000-0000-7000-8000-000000000e01',
      to: REGISTER.email,
      displayName: REGISTER.displayName,
      url: 'https://pawmap.example/verify-email#token=x',
    },
  },
};

const verifyPassword = vi.fn((hash: string | null, password: string) =>
  Promise.resolve(hash === `hashed:${password}`),
);
const hasher: PasswordHasher = {
  hash: (password) => Promise.resolve(`hashed:${password}`),
  verify: verifyPassword,
};

const accessTokens = {
  sign: vi.fn(({ userId, emailVerified }: { userId: string; emailVerified: boolean }) =>
    Promise.resolve({ token: `access:${userId}:${String(emailVerified)}`, expiresIn: 900 }),
  ),
} as unknown as AccessTokenService;

function issued(token: string): IssuedRefreshToken {
  return { token, familyId: 'family-1', expiresAt: EXPIRES_AT };
}

describe('AuthService', () => {
  let users: FakeUsersRepository;
  let refreshTokens: {
    issue: ReturnType<typeof vi.fn>;
    rotate: ReturnType<typeof vi.fn>;
    revokeFamilyOf: ReturnType<typeof vi.fn>;
    lockUserSessions: ReturnType<typeof vi.fn>;
  };
  let limiter: {
    assertAllowed: ReturnType<typeof vi.fn>;
    recordFailure: ReturnType<typeof vi.fn>;
    recordSuccess: ReturnType<typeof vi.fn>;
  };
  let service: AuthService;
  let verification: { prepare: ReturnType<typeof vi.fn> };
  let sender: { enqueue: ReturnType<typeof vi.fn> };
  let committed: boolean;

  beforeEach(() => {
    vi.clearAllMocks();
    users = new FakeUsersRepository();
    refreshTokens = {
      issue: vi.fn(() => Promise.resolve(issued('refresh-1'))),
      rotate: vi.fn(() => Promise.resolve({ userId: USER_ID, token: issued('refresh-2') })),
      revokeFamilyOf: vi.fn(() => Promise.resolve()),
      lockUserSessions: vi.fn(() => Promise.resolve()),
    };
    committed = false;
    const transactions: TransactionRunner = {
      run: async (work) => {
        const result = await work(MANAGER);
        committed = true;
        return result;
      },
    };
    verification = { prepare: vi.fn(() => Promise.resolve(VERIFY_EMAIL)) };
    sender = {
      enqueue: vi.fn(() => {
        expect(committed).toBe(true);
        return Promise.resolve(true);
      }),
    };
    limiter = {
      assertAllowed: vi.fn(() => Promise.resolve()),
      recordFailure: vi.fn(() => Promise.resolve()),
      recordSuccess: vi.fn(() => Promise.resolve()),
    };
    service = new AuthService(
      users,
      hasher,
      accessTokens,
      refreshTokens as unknown as RefreshTokenService,
      transactions,
      limiter as unknown as LoginAttemptLimiter,
      verification as unknown as EmailVerificationService,
      sender as EmailSender,
    );
  });

  describe('register', () => {
    it('issues the verification token in the registration transaction', async () => {
      await service.register(REGISTER);

      expect(verification.prepare).toHaveBeenCalledWith(
        expect.objectContaining({ email: REGISTER.email }),
        MANAGER,
      );
    });

    it('enqueues the verification email only after the transaction committed', async () => {
      await service.register(REGISTER);

      expect(sender.enqueue).toHaveBeenCalledWith(VERIFY_EMAIL);
    });

    it('still registers when the email could not be queued', async () => {
      sender.enqueue.mockResolvedValue(false);

      await expect(service.register(REGISTER)).resolves.toMatchObject({
        session: { user: { email: REGISTER.email } },
      });
    });

    it('stores the password only as a hash', async () => {
      await service.register(REGISTER);

      expect(users.users[0]?.passwordHash).toBe('hashed:correct horse');
    });

    it('returns an unverified user session and a refresh token', async () => {
      const result = await service.register(REGISTER);

      expect(result.session).toEqual({
        accessToken: `access:${USER_ID}:false`,
        tokenType: 'Bearer',
        expiresIn: 900,
        user: {
          id: USER_ID,
          email: REGISTER.email,
          displayName: REGISTER.displayName,
          emailVerified: false,
          role: 'user',
        },
      });
      expect(result.refreshToken.token).toBe('refresh-1');
    });

    it('creates the user and the refresh token in the same transaction', async () => {
      await service.register(REGISTER);

      expect(users.createManagers).toEqual([MANAGER]);
      expect(refreshTokens.issue).toHaveBeenCalledWith(USER_ID, MANAGER);
    });

    it('passes on the conflict for an email that is already registered', async () => {
      await service.register(REGISTER);

      await expect(service.register(REGISTER)).rejects.toThrow(ConflictError);
    });
  });

  describe('login', () => {
    beforeEach(async () => {
      await service.register(REGISTER);
      vi.clearAllMocks();
    });

    it('returns a session for the right password', async () => {
      const result = await service.login(
        { email: REGISTER.email, password: REGISTER.password },
        CLIENT_IP,
      );

      expect(result.session.user.id).toBe(USER_ID);
      expect(result.refreshToken.token).toBe('refresh-1');
    });

    it('rejects a wrong password with a generic message', async () => {
      await expect(
        service.login({ email: REGISTER.email, password: 'wrong password' }, CLIENT_IP),
      ).rejects.toThrow(new UnauthenticatedError('Invalid email or password'));
    });

    it('rejects an unknown email with the same message, after hashing anyway', async () => {
      await expect(
        service.login({ email: 'nobody@example.com', password: REGISTER.password }, CLIENT_IP),
      ).rejects.toThrow(new UnauthenticatedError('Invalid email or password'));
      expect(verifyPassword).toHaveBeenCalledWith(null, REGISTER.password);
    });

    it('counts a wrong password as a failed attempt for this client and account', async () => {
      await expect(
        service.login({ email: REGISTER.email, password: 'wrong password' }, CLIENT_IP),
      ).rejects.toThrow(UnauthenticatedError);

      expect(limiter.recordFailure).toHaveBeenCalledWith(REGISTER.email, CLIENT_IP);
      expect(limiter.recordSuccess).not.toHaveBeenCalled();
    });

    it('counts an unknown email as a failure too, so limits do not reveal which accounts exist', async () => {
      await expect(
        service.login({ email: 'nobody@example.com', password: 'x' }, CLIENT_IP),
      ).rejects.toThrow(UnauthenticatedError);

      expect(limiter.recordFailure).toHaveBeenCalledWith('nobody@example.com', CLIENT_IP);
    });

    it('resets the client’s failure count after a successful login', async () => {
      await service.login({ email: REGISTER.email, password: REGISTER.password }, CLIENT_IP);

      expect(limiter.recordSuccess).toHaveBeenCalledWith(REGISTER.email, CLIENT_IP);
      expect(limiter.recordFailure).not.toHaveBeenCalled();
    });

    it('starts the session under the per-user lock that a password reset also takes', async () => {
      await service.login(REGISTER, CLIENT_IP);

      expect(refreshTokens.lockUserSessions).toHaveBeenCalledWith(USER_ID, MANAGER);
      expect(refreshTokens.issue).toHaveBeenLastCalledWith(USER_ID, MANAGER);
    });

    it('refuses the session when a reset changed the password after it was checked', async () => {
      const resetMeanwhile = (): Promise<void> => {
        users.users = users.users.map((entry) => ({ ...entry, passwordHash: 'hashed:reset' }));
        return Promise.resolve();
      };
      refreshTokens.lockUserSessions = vi.fn(resetMeanwhile);
      refreshTokens.issue.mockClear();

      await expect(service.login(REGISTER, CLIENT_IP)).rejects.toThrow(UnauthenticatedError);
      expect(refreshTokens.issue).not.toHaveBeenCalled();
    });

    it('refuses a blocked client with RATE_LIMITED before checking the password', async () => {
      limiter.assertAllowed.mockRejectedValueOnce(new RateLimitedError());

      await expect(
        service.login({ email: REGISTER.email, password: REGISTER.password }, CLIENT_IP),
      ).rejects.toThrow(RateLimitedError);
      expect(verifyPassword).not.toHaveBeenCalled();
      expect(refreshTokens.issue).not.toHaveBeenCalled();
    });

    it('issues no refresh token when the password is wrong', async () => {
      await expect(
        service.login({ email: REGISTER.email, password: 'wrong password' }, CLIENT_IP),
      ).rejects.toThrow(UnauthenticatedError);
      expect(refreshTokens.issue).not.toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('rejects a request without a refresh token', async () => {
      await expect(service.refresh(undefined)).rejects.toThrow(UnauthenticatedError);
      expect(refreshTokens.rotate).not.toHaveBeenCalled();
    });

    it('rotates the token and signs the verified flag as stored now', async () => {
      await service.register(REGISTER);
      users.users = users.users.map((entry) => ({
        ...entry,
        user: { ...entry.user, emailVerifiedAt: new Date() },
      }));

      const result = await service.refresh('refresh-1');

      expect(refreshTokens.rotate).toHaveBeenCalledWith('refresh-1');
      expect(result.refreshToken.token).toBe('refresh-2');
      expect(result.session.accessToken).toBe(`access:${USER_ID}:true`);
      expect(result.session.user.emailVerified).toBe(true);
    });

    it('rejects the refresh when the user no longer exists', async () => {
      await expect(service.refresh('refresh-1')).rejects.toThrow(UnauthenticatedError);
    });

    it('passes on a rotation failure (unknown, expired or reused token)', async () => {
      refreshTokens.rotate.mockRejectedValueOnce(new UnauthenticatedError());

      await expect(service.refresh('refresh-1')).rejects.toThrow(UnauthenticatedError);
    });
  });

  describe('logout', () => {
    it('revokes the family of the presented token', async () => {
      await service.logout('refresh-1');

      expect(refreshTokens.revokeFamilyOf).toHaveBeenCalledWith('refresh-1');
    });

    it('does nothing without a token', async () => {
      await service.logout(undefined);

      expect(refreshTokens.revokeFamilyOf).not.toHaveBeenCalled();
    });
  });
});
