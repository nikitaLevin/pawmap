import { createHash } from 'node:crypto';

import { type EntityManager } from 'typeorm';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InvalidTokenError } from '../../../common/errors/domain-error.js';
import {
  type EmailTokenPurpose,
  type NewEmailToken,
  type StoredEmailToken,
} from './email-token.js';
import { EMAIL_TOKEN_TTL_MS, EmailTokenService } from './email-token.service.js';
import { type EmailTokensRepository } from './email-tokens.repository.js';

const MANAGER = { tag: 'transaction' } as unknown as EntityManager;
const USER_ID = '0193f1d2-7c4a-7b2e-9a1f-000000000001';
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

class FakeEmailTokensRepository implements EmailTokensRepository {
  rows: readonly StoredEmailToken[] = [];
  readonly locks: string[] = [];

  lockUserPurpose(userId: string, purpose: EmailTokenPurpose): Promise<void> {
    this.locks.push(`${userId}:${purpose}`);
    return Promise.resolve();
  }

  invalidateUnused(userId: string, purpose: EmailTokenPurpose, at: Date): Promise<void> {
    this.rows = this.rows.map((row) =>
      row.userId === userId && row.purpose === purpose && row.usedAt === null
        ? { ...row, usedAt: at }
        : row,
    );
    return Promise.resolve();
  }

  insert(token: NewEmailToken): Promise<void> {
    this.rows = [...this.rows, { ...token, usedAt: null }];
    return Promise.resolve();
  }

  findByIdForUpdate(id: string): Promise<StoredEmailToken | null> {
    return Promise.resolve(this.rows.find((row) => row.id === id) ?? null);
  }

  markUsed(id: string, at: Date): Promise<void> {
    this.rows = this.rows.map((row) => (row.id === id ? { ...row, usedAt: at } : row));
    return Promise.resolve();
  }
}

function setup(): { repo: FakeEmailTokensRepository; service: EmailTokenService } {
  const repo = new FakeEmailTokensRepository();
  return { repo, service: new EmailTokenService(repo) };
}

function partsOf(token: string): { id: string; secret: string } {
  const [id = '', secret = ''] = token.split('.');
  return { id, secret };
}

describe('EmailTokenService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('issue', () => {
    it('returns a link token whose secret is 256 random bits, and stores only its SHA-256', async () => {
      const { repo, service } = setup();

      const issued = await service.issue(USER_ID, 'verify_email', MANAGER);

      const { id, secret } = partsOf(issued.token);
      expect(id).toBe(issued.id);
      expect(Buffer.from(secret, 'base64url')).toHaveLength(32);
      const [row] = repo.rows;
      expect(row?.tokenHash).toBe(createHash('sha256').update(secret).digest('hex'));
      expect(JSON.stringify(repo.rows)).not.toContain(secret);
    });

    it('never issues the same secret twice', async () => {
      const { service } = setup();

      const first = await service.issue(USER_ID, 'verify_email', MANAGER);
      const second = await service.issue(USER_ID, 'verify_email', MANAGER);

      expect(partsOf(first.token).secret).not.toBe(partsOf(second.token).secret);
    });

    it.each([
      ['verify_email', 24 * HOUR_MS],
      ['reset_password', 30 * MINUTE_MS],
    ] as const)('expires a %s token after its short lifetime', async (purpose, ttl) => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T10:00:00Z') });
      const { service } = setup();

      const issued = await service.issue(USER_ID, purpose, MANAGER);

      expect(EMAIL_TOKEN_TTL_MS[purpose]).toBe(ttl);
      expect(issued.expiresAt.getTime() - Date.now()).toBe(ttl);
    });

    it('invalidates the older unused tokens of the same purpose, under a per-user lock', async () => {
      const { repo, service } = setup();
      const older = await service.issue(USER_ID, 'reset_password', MANAGER);
      const otherPurpose = await service.issue(USER_ID, 'verify_email', MANAGER);

      await service.issue(USER_ID, 'reset_password', MANAGER);

      await expect(
        service.consume(partsOf(older.token), 'reset_password', MANAGER),
      ).rejects.toBeInstanceOf(InvalidTokenError);
      await expect(
        service.consume(partsOf(otherPurpose.token), 'verify_email', MANAGER),
      ).resolves.toMatchObject({ userId: USER_ID });
      expect(repo.locks).toContain(`${USER_ID}:reset_password`);
    });
  });

  describe('consume', () => {
    it('returns the owner and marks the token used', async () => {
      const { repo, service } = setup();
      const issued = await service.issue(USER_ID, 'verify_email', MANAGER);

      const consumed = await service.consume(partsOf(issued.token), 'verify_email', MANAGER);

      expect(consumed).toEqual({ tokenId: issued.id, userId: USER_ID });
      expect(repo.rows[0]?.usedAt).toBeInstanceOf(Date);
    });

    it('refuses a second use with the generic error', async () => {
      const { service } = setup();
      const issued = await service.issue(USER_ID, 'verify_email', MANAGER);
      await service.consume(partsOf(issued.token), 'verify_email', MANAGER);

      await expect(service.consume(partsOf(issued.token), 'verify_email', MANAGER)).rejects.toThrow(
        new InvalidTokenError(),
      );
    });

    it('refuses an expired token with the same generic error', async () => {
      const { service } = setup();
      const issued = await service.issue(USER_ID, 'reset_password', MANAGER);
      vi.useFakeTimers({ toFake: ['Date'], now: issued.expiresAt.getTime() });

      await expect(
        service.consume(partsOf(issued.token), 'reset_password', MANAGER),
      ).rejects.toThrow(new InvalidTokenError());
    });

    it('refuses a wrong secret, an unknown id and the wrong purpose alike', async () => {
      const { service } = setup();
      const issued = await service.issue(USER_ID, 'verify_email', MANAGER);
      const { id } = partsOf(issued.token);

      const attempts = [
        service.consume({ id, secret: 'B'.repeat(43) }, 'verify_email', MANAGER),
        service.consume(
          { id: '0193f1d2-7c4a-7b2e-9a1f-ffffffffffff', secret: 'B'.repeat(43) },
          'verify_email',
          MANAGER,
        ),
        service.consume(partsOf(issued.token), 'reset_password', MANAGER),
      ];

      const results = await Promise.allSettled(attempts);
      for (const result of results) {
        expect(result).toEqual({ status: 'rejected', reason: new InvalidTokenError() });
      }
    });

    it('does not mark a token used when the secret is wrong', async () => {
      const { repo, service } = setup();
      const issued = await service.issue(USER_ID, 'verify_email', MANAGER);

      await service
        .consume({ id: issued.id, secret: 'B'.repeat(43) }, 'verify_email', MANAGER)
        .catch(() => undefined);

      expect(repo.rows[0]?.usedAt).toBeNull();
    });
  });

  describe('invalidateAll', () => {
    it('kills every outstanding token of a purpose', async () => {
      const { service } = setup();
      const issued = await service.issue(USER_ID, 'reset_password', MANAGER);

      await service.invalidateAll(USER_ID, 'reset_password', MANAGER);

      await expect(
        service.consume(partsOf(issued.token), 'reset_password', MANAGER),
      ).rejects.toBeInstanceOf(InvalidTokenError);
    });
  });
});
