import { createHash, randomBytes } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { type EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';

import { UnauthenticatedError } from '../../common/errors/domain-error.js';
import { TRANSACTION_RUNNER, type TransactionRunner } from '../../infra/db/transaction-runner.js';
import { type RefreshToken } from './refresh-token.js';
import {
  REFRESH_TOKENS_REPOSITORY,
  type RefreshTokensRepository,
} from './refresh-tokens.repository.js';

const DAY_MS = 86_400_000;
export const REFRESH_TOKEN_TTL_DAYS = 30;
export const REFRESH_TOKEN_TTL_MS = REFRESH_TOKEN_TTL_DAYS * DAY_MS;
/** 256 bits of entropy: unguessable, so a fast hash (SHA-256) is enough to store it. */
const REFRESH_TOKEN_BYTES = 32;

export interface IssuedRefreshToken {
  /** The opaque value for the cookie. Exists only in memory and in the client's cookie. */
  readonly token: string;
  readonly familyId: string;
  readonly expiresAt: Date;
}

export interface RotatedRefreshToken {
  readonly userId: string;
  readonly token: IssuedRefreshToken;
}

interface StoredToken {
  readonly id: string;
  readonly issued: IssuedRefreshToken;
}

type RotationOutcome =
  | { readonly kind: 'rotated'; readonly result: RotatedRefreshToken }
  | { readonly kind: 'reused'; readonly stored: RefreshToken }
  | { readonly kind: 'invalid' };

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Opaque refresh tokens with rotation and reuse detection (PLAN §5.2). Every refresh replaces
 * the presented token with a new one in the same family. Presenting a token that was already
 * replaced means two parties hold it (one of them a thief), so the whole family is revoked and
 * everyone using it has to log in again.
 */
@Injectable()
export class RefreshTokenService {
  private readonly logger = new Logger(RefreshTokenService.name);

  constructor(
    @Inject(REFRESH_TOKENS_REPOSITORY) private readonly tokens: RefreshTokensRepository,
    @Inject(TRANSACTION_RUNNER) private readonly transactions: TransactionRunner,
  ) {}

  /** Starts a new family (a login or registration), inside `manager`'s transaction if given. */
  async issue(userId: string, manager?: EntityManager): Promise<IssuedRefreshToken> {
    return (await this.store(userId, uuidv7(), manager)).issued;
  }

  /** Throws {@link UnauthenticatedError} for an unknown, expired, revoked or reused token. */
  async rotate(token: string): Promise<RotatedRefreshToken> {
    const outcome = await this.transactions.run((manager) =>
      this.rotateLocked(hashRefreshToken(token), manager),
    );
    // Thrown only after the transaction committed: an error inside it would roll back the
    // family revocation that reuse just wrote.
    if (outcome.kind === 'reused') {
      this.logger.warn({
        msg: 'Refresh token reuse detected; family revoked',
        userId: outcome.stored.userId,
        familyId: outcome.stored.familyId,
      });
    }
    if (outcome.kind !== 'rotated') {
      throw new UnauthenticatedError('Session expired, log in again');
    }
    return outcome.result;
  }

  /**
   * Logout: revokes the presented token's family. Unknown tokens are ignored. Takes the same
   * row lock as {@link rotate}: a rotation in flight finishes first, and the revocation then
   * also catches the token it created.
   */
  async revokeFamilyOf(token: string): Promise<void> {
    await this.transactions.run(async (manager) => {
      const stored = await this.tokens.findByHashForUpdate(hashRefreshToken(token), manager);
      if (stored !== null) {
        await this.tokens.revokeFamily(stored.familyId, new Date(), manager);
      }
    });
  }

  private async rotateLocked(tokenHash: string, manager: EntityManager): Promise<RotationOutcome> {
    // The row lock makes a concurrent rotation of the same token wait, then see it revoked.
    const stored = await this.tokens.findByHashForUpdate(tokenHash, manager);
    if (stored === null) {
      return { kind: 'invalid' };
    }
    const now = new Date();
    if (stored.revokedAt !== null) {
      await this.tokens.revokeFamily(stored.familyId, now, manager);
      return { kind: 'reused', stored };
    }
    if (stored.expiresAt <= now) {
      return { kind: 'invalid' };
    }
    const next = await this.store(stored.userId, stored.familyId, manager);
    await this.tokens.markReplaced(stored.id, next.id, now, manager);
    return { kind: 'rotated', result: { userId: stored.userId, token: next.issued } };
  }

  private async store(
    userId: string,
    familyId: string,
    manager?: EntityManager,
  ): Promise<StoredToken> {
    const token = randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
    const id = uuidv7();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    await this.tokens.insert(
      { id, userId, familyId, tokenHash: hashRefreshToken(token), expiresAt },
      manager,
    );
    return { id, issued: { token, familyId, expiresAt } };
  }
}
