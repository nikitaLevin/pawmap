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
/**
 * How long a just-rotated token may be presented once more (F8): two tabs loading at once, or
 * a refresh whose response was lost on a flaky network, must not log the user out.
 */
export const REFRESH_REUSE_GRACE_MS = 20_000;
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

/** Who a new token belongs to and where it comes from. */
interface TokenLineage {
  readonly userId: string;
  readonly familyId: string;
  readonly parentId: string | null;
}

function childOf(parent: RefreshToken): TokenLineage {
  return { userId: parent.userId, familyId: parent.familyId, parentId: parent.id };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Opaque refresh tokens with rotation and reuse detection (PLAN §5.2). Every refresh replaces
 * the presented token with a new one in the same family. Presenting a token that was already
 * replaced means two parties hold it (one of them a thief), so the whole family is revoked and
 * everyone using it has to log in again.
 *
 * Grace window (F8): a token rotated less than {@link REFRESH_REUSE_GRACE_MS} ago may be
 * presented once more and gets a new sibling in the same family (only hashes are stored, so the
 * original successor cannot be handed out again). Any further presentation is reuse.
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
    return (await this.store({ userId, familyId: uuidv7(), parentId: null }, manager)).issued;
  }

  /**
   * Takes the per-user sessions lock inside `manager`'s transaction. Login holds it while it
   * re-checks the password and starts a family; a password reset holds it while it revokes
   * every family, so neither can slip past the other.
   */
  async lockUserSessions(userId: string, manager: EntityManager): Promise<void> {
    await this.tokens.lockUserSessions(userId, manager);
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
   * family lock as {@link rotate}: a rotation or grace in flight finishes first, and the
   * revocation then also catches the token it created.
   */
  async revokeFamilyOf(token: string): Promise<void> {
    await this.transactions.run(async (manager) => {
      const stored = await this.findLocked(hashRefreshToken(token), manager);
      if (stored !== null) {
        await this.tokens.revokeFamily(stored.familyId, new Date(), manager);
      }
    });
  }

  /**
   * Logout everywhere (password reset): revokes every family of the user inside `manager`'s
   * transaction. Each family is locked first, in a stable order, so a rotation or grace in
   * flight finishes before the revocation and cannot leave its new token alive.
   */
  async revokeAllForUser(userId: string, manager: EntityManager): Promise<void> {
    await this.tokens.lockUserSessions(userId, manager);
    for (const familyId of await this.tokens.findLiveFamilyIds(userId, manager)) {
      await this.tokens.lockFamily(familyId, manager);
    }
    await this.tokens.revokeAllForUser(userId, new Date(), manager);
  }

  /**
   * Locks the token's family, then reads the token. Every change to a family runs behind this,
   * so a concurrent rotation, grace or logout waits and then sees the committed result.
   */
  private async findLocked(
    tokenHash: string,
    manager: EntityManager,
  ): Promise<RefreshToken | null> {
    const familyId = await this.tokens.findFamilyIdByHash(tokenHash, manager);
    if (familyId === null) {
      return null;
    }
    await this.tokens.lockFamily(familyId, manager);
    return this.tokens.findByHashForUpdate(tokenHash, manager);
  }

  private async rotateLocked(tokenHash: string, manager: EntityManager): Promise<RotationOutcome> {
    const stored = await this.findLocked(tokenHash, manager);
    if (stored === null) {
      return { kind: 'invalid' };
    }
    const now = new Date();
    if (stored.revokedAt !== null) {
      return this.handleRevoked(stored, now, manager);
    }
    if (stored.expiresAt <= now) {
      return { kind: 'invalid' };
    }
    const next = await this.store(childOf(stored), manager);
    await this.tokens.markReplaced(stored.id, next.id, now, manager);
    if (stored.parentId !== null) {
      // The parent was graced: its other child is no longer needed by the client that rotated
      // this one, and a thief holding it is caught as soon as they present it (F8).
      await this.tokens.revokeSiblings(stored.parentId, stored.id, now, manager);
    }
    return { kind: 'rotated', result: { userId: stored.userId, token: next.issued } };
  }

  /** A revoked token is either inside its one grace or reused; reuse revokes the family. */
  private async handleRevoked(
    stored: RefreshToken,
    now: Date,
    manager: EntityManager,
  ): Promise<RotationOutcome> {
    if (await this.isGraceEligible(stored, now, manager)) {
      const sibling = await this.store(childOf(stored), manager);
      await this.tokens.markGraceUsed(stored.id, now, manager);
      return { kind: 'rotated', result: { userId: stored.userId, token: sibling.issued } };
    }
    await this.tokens.revokeFamily(stored.familyId, now, manager);
    return { kind: 'reused', stored };
  }

  /**
   * Rotated (not revoked with its family), recently, not graced before, and the family is
   * still alive: a logout or a detected reuse since then must not be undone.
   */
  private async isGraceEligible(
    stored: RefreshToken,
    now: Date,
    manager: EntityManager,
  ): Promise<boolean> {
    const rotatedAt = stored.revokedAt;
    if (stored.replacedById === null || stored.graceUsedAt !== null || rotatedAt === null) {
      return false;
    }
    if (now.getTime() - rotatedAt.getTime() >= REFRESH_REUSE_GRACE_MS || stored.expiresAt <= now) {
      return false;
    }
    return this.tokens.hasLiveToken(stored.familyId, manager);
  }

  private async store(lineage: TokenLineage, manager?: EntityManager): Promise<StoredToken> {
    const token = randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
    const id = uuidv7();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    await this.tokens.insert(
      { ...lineage, id, tokenHash: hashRefreshToken(token), expiresAt },
      manager,
    );
    return { id, issued: { token, familyId: lineage.familyId, expiresAt } };
  }
}
