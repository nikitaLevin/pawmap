import { Injectable } from '@nestjs/common';
import { type EntityManager, IsNull } from 'typeorm';

import {
  type EmailTokenPurpose,
  type NewEmailToken,
  type StoredEmailToken,
} from './email-token.js';
import { EmailTokenEntity } from './email-token.entity.js';

/** Injection token for {@link EmailTokensRepository}. */
export const EMAIL_TOKENS_REPOSITORY = Symbol('EMAIL_TOKENS_REPOSITORY');

/** Every method runs inside the caller's transaction (PLAN §3.5). */
export interface EmailTokensRepository {
  /**
   * Serialises issuing for one user and purpose until the transaction ends, so two concurrent
   * resends cannot both leave a live token behind.
   */
  lockUserPurpose(
    userId: string,
    purpose: EmailTokenPurpose,
    manager: EntityManager,
  ): Promise<void>;
  /** Marks every unused token of the purpose as used. */
  invalidateUnused(
    userId: string,
    purpose: EmailTokenPurpose,
    at: Date,
    manager: EntityManager,
  ): Promise<void>;
  insert(token: NewEmailToken, manager: EntityManager): Promise<void>;
  /** Locks the row (`SELECT … FOR UPDATE`), so two consumes of one token are serialised. */
  findByIdForUpdate(id: string, manager: EntityManager): Promise<StoredEmailToken | null>;
  markUsed(id: string, at: Date, manager: EntityManager): Promise<void>;
}

function toStoredEmailToken(entity: EmailTokenEntity): StoredEmailToken {
  return {
    id: entity.id,
    userId: entity.userId,
    purpose: entity.purpose,
    tokenHash: entity.tokenHash,
    expiresAt: entity.expiresAt,
    usedAt: entity.usedAt,
  };
}

@Injectable()
export class TypeOrmEmailTokensRepository implements EmailTokensRepository {
  async lockUserPurpose(
    userId: string,
    purpose: EmailTokenPurpose,
    manager: EntityManager,
  ): Promise<void> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `email-tokens:${userId}:${purpose}`,
    ]);
  }

  async invalidateUnused(
    userId: string,
    purpose: EmailTokenPurpose,
    at: Date,
    manager: EntityManager,
  ): Promise<void> {
    await manager.update(EmailTokenEntity, { userId, purpose, usedAt: IsNull() }, { usedAt: at });
  }

  async insert(token: NewEmailToken, manager: EntityManager): Promise<void> {
    await manager.insert(EmailTokenEntity, token);
  }

  async findByIdForUpdate(id: string, manager: EntityManager): Promise<StoredEmailToken | null> {
    const entity = await manager.findOne(EmailTokenEntity, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    return entity === null ? null : toStoredEmailToken(entity);
  }

  async markUsed(id: string, at: Date, manager: EntityManager): Promise<void> {
    await manager.update(EmailTokenEntity, { id }, { usedAt: at });
  }
}
