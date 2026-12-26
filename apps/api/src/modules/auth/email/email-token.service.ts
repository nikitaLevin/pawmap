import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import {
  EMAIL_VERIFICATION_TTL_H,
  type EmailTokenParts,
  PASSWORD_RESET_TTL_MIN,
} from '@pawmap/shared-types';
import { type EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';

import { InvalidTokenError } from '../../../common/errors/domain-error.js';
import { type EmailTokenPurpose } from './email-token.js';
import { EMAIL_TOKENS_REPOSITORY, type EmailTokensRepository } from './email-tokens.repository.js';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** 256 bits: unguessable, so a fast hash (SHA-256) is enough to store it. */
const SECRET_BYTES = 32;

export const EMAIL_TOKEN_TTL_MS: Readonly<Record<EmailTokenPurpose, number>> = {
  verify_email: EMAIL_VERIFICATION_TTL_H * HOUR_MS,
  reset_password: PASSWORD_RESET_TTL_MIN * MINUTE_MS,
};

export interface IssuedEmailToken {
  readonly id: string;
  /** `<id>.<secret>` for the link. Exists only in memory and in the email. */
  readonly token: string;
  readonly expiresAt: Date;
}

export interface ConsumedEmailToken {
  readonly tokenId: string;
  readonly userId: string;
}

function hashSecret(secret: string): Buffer {
  return createHash('sha256').update(secret).digest();
}

/** Compared when no row exists, so an unknown id costs the same as a wrong secret. */
const NO_HASH = Buffer.alloc(hashSecret('').length);

function storedHash(tokenHash: string | undefined): Buffer {
  const hash = tokenHash === undefined ? NO_HASH : Buffer.from(tokenHash, 'hex');
  return hash.length === NO_HASH.length ? hash : NO_HASH;
}

/**
 * Single-use, short-lived email tokens (PLAN §4). The link names the row by id; the secret's
 * hash is compared in constant time. Every reason a token cannot be used gives the same
 * {@link InvalidTokenError}.
 */
@Injectable()
export class EmailTokenService {
  constructor(@Inject(EMAIL_TOKENS_REPOSITORY) private readonly tokens: EmailTokensRepository) {}

  /** Issues a token and invalidates the older unused ones of the same purpose. */
  async issue(
    userId: string,
    purpose: EmailTokenPurpose,
    manager: EntityManager,
  ): Promise<IssuedEmailToken> {
    const now = new Date();
    await this.tokens.lockUserPurpose(userId, purpose, manager);
    await this.tokens.invalidateUnused(userId, purpose, now, manager);
    const id = uuidv7();
    const secret = randomBytes(SECRET_BYTES).toString('base64url');
    const expiresAt = new Date(now.getTime() + EMAIL_TOKEN_TTL_MS[purpose]);
    await this.tokens.insert(
      { id, userId, purpose, tokenHash: hashSecret(secret).toString('hex'), expiresAt },
      manager,
    );
    return { id, token: `${id}.${secret}`, expiresAt };
  }

  /** Marks the token used and returns its owner. Throws {@link InvalidTokenError}. */
  async consume(
    parts: EmailTokenParts,
    purpose: EmailTokenPurpose,
    manager: EntityManager,
  ): Promise<ConsumedEmailToken> {
    const stored = await this.tokens.findByIdForUpdate(parts.id, manager);
    const matches = timingSafeEqual(hashSecret(parts.secret), storedHash(stored?.tokenHash));
    const now = new Date();
    if (
      stored === null ||
      !matches ||
      stored.purpose !== purpose ||
      stored.usedAt !== null ||
      stored.expiresAt <= now
    ) {
      throw new InvalidTokenError();
    }
    await this.tokens.markUsed(stored.id, now, manager);
    return { tokenId: stored.id, userId: stored.userId };
  }

  /** Invalidates every outstanding token of the purpose (after a password reset). */
  async invalidateAll(
    userId: string,
    purpose: EmailTokenPurpose,
    manager: EntityManager,
  ): Promise<void> {
    await this.tokens.invalidateUnused(userId, purpose, new Date(), manager);
  }
}
