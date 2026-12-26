import { Inject, Injectable } from '@nestjs/common';
import { type EmailTokenParts } from '@pawmap/shared-types';
import { type EntityManager } from 'typeorm';

import { UnauthenticatedError } from '../../../common/errors/domain-error.js';
import { ENV } from '../../../config/env.module.js';
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from '../../../infra/db/transaction-runner.js';
import { type PendingEmail } from '../../../infra/queue/notifications.queue.js';
import { type User } from '../../users/user.js';
import { USERS_REPOSITORY, type UsersRepository } from '../../users/users.repository.js';
import { emailLink } from './email-link.js';
import { EMAIL_SENDER, type EmailSender, type WebOriginConfig } from './email-sender.js';
import { EmailTokenService } from './email-token.service.js';

/** Email verification (PLAN §5.2): the link from registration or resend sets `email_verified_at`. */
@Injectable()
export class EmailVerificationService {
  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepository,
    private readonly tokens: EmailTokenService,
    @Inject(TRANSACTION_RUNNER) private readonly transactions: TransactionRunner,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
    @Inject(ENV) private readonly config: WebOriginConfig,
  ) {}

  /**
   * Issues a token inside the caller's transaction (registration) and returns the email to
   * enqueue once it commits, so no email ever names a token that was rolled back.
   */
  async prepare(user: User, manager: EntityManager): Promise<PendingEmail> {
    const issued = await this.tokens.issue(user.id, 'verify_email', manager);
    return {
      sourceId: issued.id,
      job: {
        name: 'email.verify',
        data: {
          emailTokenId: issued.id,
          to: user.email,
          displayName: user.displayName,
          url: emailLink(this.config.WEB_ORIGIN, '/verify-email', issued.token),
        },
      },
    };
  }

  /** A new link; the previous one stops working. A no-op once the address is verified. */
  async resend(userId: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (user === null) {
      throw new UnauthenticatedError();
    }
    if (user.emailVerifiedAt !== null) {
      return;
    }
    const pending = await this.transactions.run((manager) => this.prepare(user, manager));
    await this.sender.enqueue(pending);
  }

  /** Consumes the token. Throws `InvalidTokenError` for any unusable link. */
  async verify(parts: EmailTokenParts): Promise<void> {
    await this.transactions.run(async (manager) => {
      const { userId } = await this.tokens.consume(parts, 'verify_email', manager);
      await this.users.markEmailVerified(userId, new Date(), manager);
    });
  }
}
