import { Inject, Injectable } from '@nestjs/common';
import { type AuthSession, type LoginInput, type RegisterInput } from '@pawmap/shared-types';

import { UnauthenticatedError } from '../../common/errors/domain-error.js';
import { TRANSACTION_RUNNER, type TransactionRunner } from '../../infra/db/transaction-runner.js';
import { type User } from '../users/user.js';
import { USERS_REPOSITORY, type UsersRepository } from '../users/users.repository.js';
import { AccessTokenService } from './access-token.js';
import { LOGIN_ATTEMPT_LIMITER, type LoginAttemptLimiter } from './login-attempt-limiter.js';
import { PASSWORD_HASHER, type PasswordHasher } from './password-hasher.js';
import { type IssuedRefreshToken, RefreshTokenService } from './refresh-token.service.js';

/** What the controller needs: the response body, and the refresh token for the cookie. */
export interface AuthResult {
  readonly session: AuthSession;
  readonly refreshToken: IssuedRefreshToken;
}

/** One message for a wrong password and an unknown email (no account enumeration). */
const INVALID_CREDENTIALS = 'Invalid email or password';

@Injectable()
export class AuthService {
  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    private readonly accessTokens: AccessTokenService,
    private readonly refreshTokens: RefreshTokenService,
    @Inject(TRANSACTION_RUNNER) private readonly transactions: TransactionRunner,
    @Inject(LOGIN_ATTEMPT_LIMITER) private readonly loginAttempts: LoginAttemptLimiter,
  ) {}

  /** Creates the account and its first session atomically: no user without a session. */
  async register(input: RegisterInput): Promise<AuthResult> {
    const passwordHash = await this.hasher.hash(input.password);
    const { user, refreshToken } = await this.transactions.run(async (manager) => {
      const created = await this.users.create(
        { email: input.email, displayName: input.displayName, passwordHash },
        manager,
      );
      return { user: created, refreshToken: await this.refreshTokens.issue(created.id, manager) };
    });
    return { session: await this.sessionFor(user), refreshToken };
  }

  async login(input: LoginInput, clientIp: string): Promise<AuthResult> {
    // Checked before the password, so a blocked client learns nothing from the answer.
    await this.loginAttempts.assertAllowed(input.email, clientIp);
    const credentials = await this.users.findCredentialsByEmail(input.email);
    const matches = await this.hasher.verify(credentials?.passwordHash ?? null, input.password);
    if (credentials === null || !matches) {
      await this.loginAttempts.recordFailure(input.email, clientIp);
      throw new UnauthenticatedError(INVALID_CREDENTIALS);
    }
    await this.loginAttempts.recordSuccess(input.email, clientIp);
    const refreshToken = await this.refreshTokens.issue(credentials.user.id);
    return { session: await this.sessionFor(credentials.user), refreshToken };
  }

  /** Rotates the refresh token; the new access token carries the current `ev` from the DB. */
  async refresh(token: string | undefined): Promise<AuthResult> {
    if (token === undefined) {
      throw new UnauthenticatedError();
    }
    const rotated = await this.refreshTokens.rotate(token);
    const user = await this.users.findById(rotated.userId);
    if (user === null) {
      throw new UnauthenticatedError();
    }
    return { session: await this.sessionFor(user), refreshToken: rotated.token };
  }

  async logout(token: string | undefined): Promise<void> {
    if (token !== undefined) {
      await this.refreshTokens.revokeFamilyOf(token);
    }
  }

  private async sessionFor(user: User): Promise<AuthSession> {
    const emailVerified = user.emailVerifiedAt !== null;
    const access = await this.accessTokens.sign({ userId: user.id, emailVerified });
    return {
      accessToken: access.token,
      tokenType: 'Bearer',
      expiresIn: access.expiresIn,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        emailVerified,
        role: user.role,
      },
    };
  }
}
