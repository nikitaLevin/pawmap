import { Inject, Injectable, Logger } from '@nestjs/common';
import { type EmailTokenParts } from '@pawmap/shared-types';

import { DemoAccountError, InvalidTokenError } from '../../../common/errors/domain-error.js';
import { ENV } from '../../../config/env.module.js';
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from '../../../infra/db/transaction-runner.js';
import { type User } from '../../users/user.js';
import { USERS_REPOSITORY, type UsersRepository } from '../../users/users.repository.js';
import { PASSWORD_HASHER, type PasswordHasher } from '../password-hasher.js';
import { RefreshTokenService } from '../refresh-token.service.js';
import { emailLink } from './email-link.js';
import { EMAIL_SENDER, type EmailSender, type WebOriginConfig } from './email-sender.js';
import { EmailTokenService } from './email-token.service.js';
import { PASSWORD_RESET_REQUESTS, type PasswordResetRequests } from './password-reset-requests.js';

interface CompletedReset {
  readonly user: User;
  readonly tokenId: string;
}

/** Forgot and reset password (PLAN §5.2), enumeration-safe and logging out everywhere. */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepository,
    private readonly tokens: EmailTokenService,
    @Inject(TRANSACTION_RUNNER) private readonly transactions: TransactionRunner,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    private readonly refreshTokens: RefreshTokenService,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
    @Inject(PASSWORD_RESET_REQUESTS) private readonly requests: PasswordResetRequests,
    @Inject(ENV) private readonly config: WebOriginConfig,
  ) {}

  /**
   * "Forgot password": only queues the request. It never looks the account up, so the HTTP
   * answer is the same, in content and timing, whether or not the address is registered.
   */
  async request(email: string): Promise<void> {
    await this.requests.enqueue(email);
  }

  /** The queued half of {@link request}: unknown addresses and demo accounts get nothing. */
  async issueFor(email: string): Promise<void> {
    const credentials = await this.users.findCredentialsByEmail(email);
    if (credentials === null || credentials.user.isDemo) {
      return;
    }
    const { user } = credentials;
    const issued = await this.transactions.run((manager) =>
      this.tokens.issue(user.id, 'reset_password', manager),
    );
    const queued = await this.sender.enqueue({
      sourceId: issued.id,
      job: {
        name: 'email.password-reset',
        data: {
          emailTokenId: issued.id,
          to: user.email,
          url: emailLink(this.config.WEB_ORIGIN, '/reset-password', issued.token),
        },
      },
    });
    if (!queued) {
      // Runs in the request job, not the HTTP request: throwing makes BullMQ retry it, and the
      // retry issues a fresh token (this one is then invalidated, never emailed).
      throw new Error('Password reset email could not be queued');
    }
  }

  /**
   * Consumes the token and, in the same transaction, sets the new password, invalidates every
   * other reset link and revokes every refresh-token family (logout everywhere). Access tokens
   * already issued stay valid until they expire (at most 15 minutes, PLAN §5.2).
   */
  async reset(parts: EmailTokenParts, newPassword: string): Promise<void> {
    const { user, tokenId } = await this.transactions.run(
      async (manager): Promise<CompletedReset> => {
        const consumed = await this.tokens.consume(parts, 'reset_password', manager);
        const owner = await this.users.findById(consumed.userId, manager);
        if (owner === null) {
          throw new InvalidTokenError();
        }
        if (owner.isDemo) {
          throw new DemoAccountError();
        }
        const passwordHash = await this.hasher.hash(newPassword);
        await this.users.updatePasswordHash(owner.id, passwordHash, manager);
        // Following the link proved the mailbox, just like a verification link.
        await this.users.markEmailVerified(owner.id, new Date(), manager);
        await this.tokens.invalidateAll(owner.id, 'reset_password', manager);
        await this.refreshTokens.revokeAllForUser(owner.id, manager);
        return { user: owner, tokenId: consumed.tokenId };
      },
    );
    this.logger.log({ msg: 'Password reset; every session revoked', userId: user.id });
    await this.sender.enqueue({
      sourceId: tokenId,
      job: { name: 'email.password-changed', data: { userId: user.id, to: user.email } },
    });
  }
}
