import { Logger } from '@nestjs/common';
import { type EntityManager } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UnauthenticatedError } from '../../common/errors/domain-error.js';
import { type TransactionRunner } from '../../infra/db/transaction-runner.js';
import { type NewRefreshToken, type RefreshToken } from './refresh-token.js';
import {
  hashRefreshToken,
  REFRESH_REUSE_GRACE_MS,
  REFRESH_TOKEN_TTL_MS,
  RefreshTokenService,
} from './refresh-token.service.js';
import { type RefreshTokensRepository } from './refresh-tokens.repository.js';

const USER_ID = '0192f5a0-0000-7000-8000-000000000001';
const NOW = new Date('2026-10-31T12:00:00.000Z');
const MANAGER = { tag: 'transaction' } as unknown as EntityManager;

interface StoredToken extends RefreshToken {
  readonly tokenHash: string;
}

/** In-memory stand-in with the same semantics as the TypeORM repository. */
class FakeRefreshTokensRepository implements RefreshTokensRepository {
  rows: readonly StoredToken[] = [];
  readonly managers: (EntityManager | undefined)[] = [];

  insert(token: NewRefreshToken, manager?: EntityManager): Promise<void> {
    this.managers.push(manager);
    this.rows = [
      ...this.rows,
      { ...token, revokedAt: null, replacedById: null, graceUsedAt: null },
    ];
    return Promise.resolve();
  }

  readonly lockedFamilies: string[] = [];

  findFamilyIdByHash(tokenHash: string, manager: EntityManager): Promise<string | null> {
    this.managers.push(manager);
    return Promise.resolve(this.rows.find((row) => row.tokenHash === tokenHash)?.familyId ?? null);
  }

  lockFamily(familyId: string, manager: EntityManager): Promise<void> {
    this.managers.push(manager);
    this.lockedFamilies.push(familyId);
    return Promise.resolve();
  }

  findByHashForUpdate(tokenHash: string, manager: EntityManager): Promise<RefreshToken | null> {
    this.managers.push(manager);
    return Promise.resolve(this.rows.find((row) => row.tokenHash === tokenHash) ?? null);
  }

  markReplaced(id: string, replacedById: string, at: Date, manager: EntityManager): Promise<void> {
    this.managers.push(manager);
    this.rows = this.rows.map((row) =>
      row.id === id ? { ...row, revokedAt: at, replacedById } : row,
    );
    return Promise.resolve();
  }

  markGraceUsed(id: string, at: Date, manager: EntityManager): Promise<void> {
    this.managers.push(manager);
    this.rows = this.rows.map((row) => (row.id === id ? { ...row, graceUsedAt: at } : row));
    return Promise.resolve();
  }

  hasLiveToken(familyId: string, manager: EntityManager): Promise<boolean> {
    this.managers.push(manager);
    return Promise.resolve(
      this.rows.some((row) => row.familyId === familyId && row.revokedAt === null),
    );
  }

  revokeSiblings(
    parentId: string,
    exceptId: string,
    at: Date,
    manager: EntityManager,
  ): Promise<void> {
    this.managers.push(manager);
    this.rows = this.rows.map((row) =>
      row.parentId === parentId && row.id !== exceptId && row.revokedAt === null
        ? { ...row, revokedAt: at }
        : row,
    );
    return Promise.resolve();
  }

  revokeFamily(familyId: string, at: Date, manager: EntityManager): Promise<void> {
    this.managers.push(manager);
    this.rows = this.rows.map((row) =>
      row.familyId === familyId && row.revokedAt === null ? { ...row, revokedAt: at } : row,
    );
    return Promise.resolve();
  }

  readonly lockedUsers: string[] = [];

  lockUserSessions(userId: string): Promise<void> {
    this.lockedUsers.push(userId);
    return Promise.resolve();
  }

  findLiveFamilyIds(userId: string): Promise<readonly string[]> {
    const ids = this.rows
      .filter((row) => row.userId === userId && row.revokedAt === null)
      .map((row) => row.familyId);
    return Promise.resolve([...new Set(ids)].sort());
  }

  revokeAllForUser(userId: string, at: Date, manager: EntityManager): Promise<void> {
    this.managers.push(manager);
    this.rows = this.rows.map((row) =>
      row.userId === userId && row.revokedAt === null ? { ...row, revokedAt: at } : row,
    );
    return Promise.resolve();
  }

  live(): readonly StoredToken[] {
    return this.rows.filter((row) => row.revokedAt === null);
  }
}

const transactions: TransactionRunner = { run: (work) => work(MANAGER) };

describe('RefreshTokenService', () => {
  let repository: FakeRefreshTokensRepository;
  let service: RefreshTokenService;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    repository = new FakeRefreshTokensRepository();
    service = new RefreshTokenService(repository, transactions);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('issue', () => {
    it('returns an opaque 256-bit token and stores only its SHA-256 hash', async () => {
      const issued = await service.issue(USER_ID);

      expect(issued.token).toMatch(/^[\w-]{43}$/);
      expect(repository.rows).toHaveLength(1);
      expect(repository.rows[0]?.tokenHash).toBe(hashRefreshToken(issued.token));
      expect(JSON.stringify(repository.rows)).not.toContain(issued.token);
    });

    it('starts a new family that expires after the refresh TTL', async () => {
      const issued = await service.issue(USER_ID);

      expect(repository.rows[0]).toMatchObject({
        userId: USER_ID,
        familyId: issued.familyId,
        expiresAt: new Date(NOW.getTime() + REFRESH_TOKEN_TTL_MS),
      });
      expect(issued.expiresAt).toEqual(new Date(NOW.getTime() + REFRESH_TOKEN_TTL_MS));
    });

    it('writes through the caller’s transaction when one is given', async () => {
      await service.issue(USER_ID, MANAGER);

      expect(repository.managers).toEqual([MANAGER]);
    });
  });

  describe('rotate', () => {
    it('replaces a live token with a new one in the same family', async () => {
      const first = await service.issue(USER_ID);

      const rotated = await service.rotate(first.token);

      expect(rotated.userId).toBe(USER_ID);
      expect(rotated.token.familyId).toBe(first.familyId);
      expect(rotated.token.token).not.toBe(first.token);
      expect(repository.live().map((row) => row.tokenHash)).toEqual([
        hashRefreshToken(rotated.token.token),
      ]);
    });

    it('links the old token to its replacement', async () => {
      const first = await service.issue(USER_ID);

      const rotated = await service.rotate(first.token);

      const old = repository.rows.find((row) => row.tokenHash === hashRefreshToken(first.token));
      const next = repository.rows.find(
        (row) => row.tokenHash === hashRefreshToken(rotated.token.token),
      );
      expect(old).toMatchObject({ revokedAt: NOW, replacedById: next?.id });
    });

    it('locks the family, then runs the lookup, insert and update in one transaction', async () => {
      const first = await service.issue(USER_ID);

      await service.rotate(first.token);

      expect(repository.lockedFamilies).toEqual([first.familyId]);
      expect(repository.managers.slice(1)).toEqual(Array.from({ length: 5 }, () => MANAGER));
    });

    it('rejects an unknown token', async () => {
      await expect(service.rotate('never-issued')).rejects.toThrow(UnauthenticatedError);
    });

    it('rejects an expired token without revoking anything', async () => {
      const first = await service.issue(USER_ID);
      vi.setSystemTime(NOW.getTime() + REFRESH_TOKEN_TTL_MS);

      await expect(service.rotate(first.token)).rejects.toThrow(UnauthenticatedError);
      expect(repository.live()).toHaveLength(1);
    });

    describe('when a rotated token is presented again after the grace window (reuse)', () => {
      async function rotateThenWaitOutGrace(token: string): Promise<void> {
        await service.rotate(token);
        vi.setSystemTime(NOW.getTime() + REFRESH_REUSE_GRACE_MS);
      }

      it('revokes every token in the family, including the newest one', async () => {
        const first = await service.issue(USER_ID);
        await rotateThenWaitOutGrace(first.token);

        await expect(service.rotate(first.token)).rejects.toThrow(UnauthenticatedError);

        expect(repository.live()).toEqual([]);
      });

      it('leaves the user’s other families (other devices) alone', async () => {
        const phone = await service.issue(USER_ID);
        const laptop = await service.issue(USER_ID);
        await rotateThenWaitOutGrace(phone.token);

        await expect(service.rotate(phone.token)).rejects.toThrow(UnauthenticatedError);

        expect(repository.live().map((row) => row.familyId)).toEqual([laptop.familyId]);
      });

      it('logs a security warning that names the family but not the token', async () => {
        const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        const first = await service.issue(USER_ID);
        await rotateThenWaitOutGrace(first.token);

        await expect(service.rotate(first.token)).rejects.toThrow(UnauthenticatedError);

        expect(warn).toHaveBeenCalledOnce();
        const [message] = warn.mock.calls[0] ?? [];
        expect(JSON.stringify(message)).toContain(first.familyId);
        expect(JSON.stringify(message)).not.toContain(first.token);
      });
    });

    describe('when a rotated token is presented again inside the grace window (F8)', () => {
      const JUST_INSIDE = REFRESH_REUSE_GRACE_MS - 1;

      it('issues a new sibling token in the same family and keeps the family alive', async () => {
        const first = await service.issue(USER_ID);
        const winner = await service.rotate(first.token);
        vi.setSystemTime(NOW.getTime() + JUST_INSIDE);

        const sibling = await service.rotate(first.token);

        expect(sibling.userId).toBe(USER_ID);
        expect(sibling.token.familyId).toBe(first.familyId);
        expect(sibling.token.token).not.toBe(winner.token.token);
        expect(
          repository
            .live()
            .map((row) => row.tokenHash)
            .sort(),
        ).toEqual(
          [hashRefreshToken(winner.token.token), hashRefreshToken(sibling.token.token)].sort(),
        );
      });

      it('allows only one grace per token: a third presentation revokes the family', async () => {
        const first = await service.issue(USER_ID);
        await service.rotate(first.token);
        await service.rotate(first.token);

        await expect(service.rotate(first.token)).rejects.toThrow(UnauthenticatedError);

        expect(repository.live()).toEqual([]);
      });

      it('does not log a reuse warning for the grace', async () => {
        const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        const first = await service.issue(USER_ID);
        await service.rotate(first.token);

        await service.rotate(first.token);

        expect(warn).not.toHaveBeenCalled();
      });

      it('does not revive a family that was revoked (logout) since the rotation', async () => {
        const first = await service.issue(USER_ID);
        const winner = await service.rotate(first.token);
        await service.revokeFamilyOf(winner.token.token);

        await expect(service.rotate(first.token)).rejects.toThrow(UnauthenticatedError);

        expect(repository.live()).toEqual([]);
      });
    });

    describe('when one child of a graced token is rotated (F8 follow-up)', () => {
      async function graced(): Promise<{
        readonly successor: string;
        readonly sibling: string;
      }> {
        const first = await service.issue(USER_ID);
        const successor = await service.rotate(first.token);
        const sibling = await service.rotate(first.token);
        return { successor: successor.token.token, sibling: sibling.token.token };
      }

      it('revokes the grace sibling when the successor is rotated', async () => {
        const { successor } = await graced();

        const next = await service.rotate(successor);

        expect(repository.live().map((row) => row.tokenHash)).toEqual([
          hashRefreshToken(next.token.token),
        ]);
      });

      it('revokes the successor when the grace sibling is rotated', async () => {
        const { sibling } = await graced();

        const next = await service.rotate(sibling);

        expect(repository.live().map((row) => row.tokenHash)).toEqual([
          hashRefreshToken(next.token.token),
        ]);
      });

      it('treats the revoked sibling as reuse afterwards, which revokes the family', async () => {
        const { successor, sibling } = await graced();
        await service.rotate(successor);

        await expect(service.rotate(sibling)).rejects.toThrow(UnauthenticatedError);

        expect(repository.live()).toEqual([]);
      });
    });

    it('rejects a token whose family was revoked by logout', async () => {
      const first = await service.issue(USER_ID);
      await service.revokeFamilyOf(first.token);

      await expect(service.rotate(first.token)).rejects.toThrow(UnauthenticatedError);
    });
  });

  describe('revokeAllForUser', () => {
    it('revokes every family of the user and leaves other users alone (logout everywhere)', async () => {
      await service.issue(USER_ID);
      const second = await service.issue(USER_ID);
      await service.rotate(second.token);
      const stranger = await service.issue('0192f5a0-0000-7000-8000-0000000000ff');

      await service.revokeAllForUser(USER_ID, MANAGER);

      expect(repository.live().map((row) => row.familyId)).toEqual([stranger.familyId]);
    });

    it('locks each live family in a stable order before revoking, inside the caller transaction', async () => {
      const first = await service.issue(USER_ID);
      const second = await service.issue(USER_ID);

      await service.revokeAllForUser(USER_ID, MANAGER);

      expect(repository.lockedFamilies).toEqual([first.familyId, second.familyId].sort());
      expect(repository.managers.at(-1)).toBe(MANAGER);
    });

    it('takes the per-user sessions lock first, so a login in flight cannot add a family past it', async () => {
      await service.issue(USER_ID);

      await service.revokeAllForUser(USER_ID, MANAGER);

      expect(repository.lockedUsers).toEqual([USER_ID]);
    });

    it('turns a later presentation of a revoked token into an error, not a session', async () => {
      const issued = await service.issue(USER_ID);

      await service.revokeAllForUser(USER_ID, MANAGER);

      await expect(service.rotate(issued.token)).rejects.toBeInstanceOf(UnauthenticatedError);
    });
  });

  describe('revokeFamilyOf', () => {
    it('revokes the whole family of the presented token', async () => {
      const first = await service.issue(USER_ID);
      const rotated = await service.rotate(first.token);

      await service.revokeFamilyOf(rotated.token.token);

      expect(repository.live()).toEqual([]);
    });

    it('locks the family and revokes in one transaction, so a concurrent rotation or grace cannot slip a new token past it', async () => {
      const first = await service.issue(USER_ID);
      const before = repository.managers.length;

      await service.revokeFamilyOf(first.token);

      expect(repository.lockedFamilies).toEqual([first.familyId]);
      expect(repository.managers.slice(before)).toEqual(Array.from({ length: 4 }, () => MANAGER));
    });

    it('does nothing for an unknown token, so logout stays idempotent', async () => {
      await service.issue(USER_ID);

      await expect(service.revokeFamilyOf('never-issued')).resolves.toBeUndefined();
      expect(repository.live()).toHaveLength(1);
    });
  });
});
