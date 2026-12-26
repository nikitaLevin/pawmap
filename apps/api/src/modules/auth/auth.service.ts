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
import { EMAIL_SENDER, type EmailSender } from './email/email-sender.js';
import { EmailVerificationService } from './email/email-verification.service.js';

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
    private readonly verification: EmailVerificationService,
    @Inject(EMAIL_SENDER) private readonly emails: EmailSender,
  ) {}

  /**
   * Creates the account, its first session and its verification token atomically. The email is
   * queued after the commit; if that fails the account still exists and the user can resend.
   */
  async register(input: RegisterInput): Promise<AuthResult> {
    const passwordHash = await this.hasher.hash(input.password);
    const { user, refreshToken, verifyEmail } = await this.transactions.run(async (manager) => {
      const created = await this.users.create(
        { email: input.email, displayName: input.displayName, passwordHash },
        manager,
      );
      return {
        user: created,
        refreshToken: await this.refreshTokens.issue(created.id, manager),
        verifyEmail: await this.verification.prepare(created, manager),
      };
    });
    await this.emails.enqueue(verifyEmail);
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
    const refreshToken = await this.startSession(credentials.user.id, credentials.passwordHash);
    return { session: await this.sessionFor(credentials.user), refreshToken };
  }

  /**
   * Starts a refresh family under the per-user sessions lock, after checking that the password
   * verified above is still the account's. A password reset takes the same lock, so a login
   * racing it either finishes first (and its family is revoked by the reset) or fails here.
   */
  private startSession(userId: string, verifiedHash: string): Promise<IssuedRefreshToken> {
    return this.transactions.run(async (manager) => {
      await this.refreshTokens.lockUserSessions(userId, manager);
      if ((await this.users.findPasswordHash(userId, manager)) !== verifiedHash) {
        throw new UnauthenticatedError(INVALID_CREDENTIALS);
      }
      return this.refreshTokens.issue(userId, manager);
    });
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
