import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, IsNull, Not, Repository } from 'typeorm';

import { type NewRefreshToken, type RefreshToken } from './refresh-token.js';
import { RefreshTokenEntity } from './refresh-token.entity.js';

/** Injection token for {@link RefreshTokensRepository}. */
export const REFRESH_TOKENS_REPOSITORY = Symbol('REFRESH_TOKENS_REPOSITORY');

/** Methods that take an `EntityManager` run inside the caller's transaction (PLAN §3.5). */
export interface RefreshTokensRepository {
  insert(token: NewRefreshToken, manager?: EntityManager): Promise<void>;
  findFamilyIdByHash(tokenHash: string, manager: EntityManager): Promise<string | null>;
  /**
   * Serialises every rotation, grace and revocation of one family until the transaction ends
   * (a transaction-scoped advisory lock). Row locks alone do not: a grace locks an old token
   * while a logout locks the live one.
   */
  lockFamily(familyId: string, manager: EntityManager): Promise<void>;
  /** Locks the row (`SELECT … FOR UPDATE`) until the transaction ends, serialising rotations. */
  findByHashForUpdate(tokenHash: string, manager: EntityManager): Promise<RefreshToken | null>;
  markReplaced(id: string, replacedById: string, at: Date, manager: EntityManager): Promise<void>;
  /** Records that a rotated token got its one grace-window sibling. */
  markGraceUsed(id: string, at: Date, manager: EntityManager): Promise<void>;
  /** Whether the family still has a live token, i.e. it was not revoked (logout, reuse). */
  hasLiveToken(familyId: string, manager: EntityManager): Promise<boolean>;
  /** Revokes the other live children of `parentId`: the grace sibling of `exceptId` (F8). */
  revokeSiblings(
    parentId: string,
    exceptId: string,
    at: Date,
    manager: EntityManager,
  ): Promise<void>;
  /** Revokes every still-live token in the family. */
  revokeFamily(familyId: string, at: Date, manager: EntityManager): Promise<void>;
  /**
   * Serialises starting a session (login) with revoking all of them (password reset) for one
   * user, until the transaction ends.
   */
  lockUserSessions(userId: string, manager: EntityManager): Promise<void>;
  /** The families of `userId` that still have a live token, sorted (a stable lock order). */
  findLiveFamilyIds(userId: string, manager: EntityManager): Promise<readonly string[]>;
  /** Revokes every still-live token of the user, in every family. */
  revokeAllForUser(userId: string, at: Date, manager: EntityManager): Promise<void>;
}

function toRefreshToken(entity: RefreshTokenEntity): RefreshToken {
  return {
    id: entity.id,
    userId: entity.userId,
    familyId: entity.familyId,
    expiresAt: entity.expiresAt,
    revokedAt: entity.revokedAt,
    replacedById: entity.replacedById,
    graceUsedAt: entity.graceUsedAt,
    parentId: entity.parentId,
  };
}

@Injectable()
export class TypeOrmRefreshTokensRepository implements RefreshTokensRepository {
  constructor(
    @InjectRepository(RefreshTokenEntity) private readonly tokens: Repository<RefreshTokenEntity>,
  ) {}

  async insert(
    token: NewRefreshToken,
    manager: EntityManager = this.tokens.manager,
  ): Promise<void> {
    await manager.insert(RefreshTokenEntity, token);
  }

  async findFamilyIdByHash(tokenHash: string, manager: EntityManager): Promise<string | null> {
    const entity = await manager.findOne(RefreshTokenEntity, {
      select: { familyId: true },
      where: { tokenHash },
    });
    return entity?.familyId ?? null;
  }

  async lockFamily(familyId: string, manager: EntityManager): Promise<void> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [familyId]);
  }

  async findByHashForUpdate(
    tokenHash: string,
    manager: EntityManager,
  ): Promise<RefreshToken | null> {
    const entity = await manager.findOne(RefreshTokenEntity, {
      where: { tokenHash },
      lock: { mode: 'pessimistic_write' },
    });
    return entity === null ? null : toRefreshToken(entity);
  }

  async markReplaced(
    id: string,
    replacedById: string,
    at: Date,
    manager: EntityManager,
  ): Promise<void> {
    await manager.update(RefreshTokenEntity, { id }, { revokedAt: at, replacedById });
  }

  async markGraceUsed(id: string, at: Date, manager: EntityManager): Promise<void> {
    await manager.update(RefreshTokenEntity, { id }, { graceUsedAt: at });
  }

  async hasLiveToken(familyId: string, manager: EntityManager): Promise<boolean> {
    return manager.exists(RefreshTokenEntity, { where: { familyId, revokedAt: IsNull() } });
  }

  async revokeSiblings(
    parentId: string,
    exceptId: string,
    at: Date,
    manager: EntityManager,
  ): Promise<void> {
    await manager.update(
      RefreshTokenEntity,
      { parentId, id: Not(exceptId), revokedAt: IsNull() },
      { revokedAt: at },
    );
  }

  async revokeFamily(familyId: string, at: Date, manager: EntityManager): Promise<void> {
    await manager.update(RefreshTokenEntity, { familyId, revokedAt: IsNull() }, { revokedAt: at });
  }

  async lockUserSessions(userId: string, manager: EntityManager): Promise<void> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `sessions:${userId}`,
    ]);
  }

  async findLiveFamilyIds(userId: string, manager: EntityManager): Promise<readonly string[]> {
    const rows = await manager
      .createQueryBuilder(RefreshTokenEntity, 'token')
      .select('DISTINCT token.family_id', 'familyId')
      .where('token.user_id = :userId AND token.revoked_at IS NULL', { userId })
      .orderBy('"familyId"')
      .getRawMany<{ familyId: string }>();
    return rows.map((row) => row.familyId);
  }

  async revokeAllForUser(userId: string, at: Date, manager: EntityManager): Promise<void> {
    await manager.update(RefreshTokenEntity, { userId, revokedAt: IsNull() }, { revokedAt: at });
  }
}
