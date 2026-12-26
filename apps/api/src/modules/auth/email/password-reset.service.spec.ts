import { describe, expect, it, vi } from 'vitest';

import { DemoAccountError, InvalidTokenError } from '../../../common/errors/domain-error.js';
import { type PasswordHasher } from '../password-hasher.js';
import { type RefreshTokenService } from '../refresh-token.service.js';
import {
  aUser,
  FakeEmailSender,
  FakeUsersRepository,
  IMMEDIATE_TRANSACTIONS,
  MANAGER,
  USER_ID,
  WEB_ORIGIN,
} from './email-flows.fakes.js';
import { type EmailTokenService } from './email-token.service.js';
import { type PasswordResetRequests } from './password-reset-requests.js';
import { PasswordResetService } from './password-reset.service.js';

const TOKEN_ID = '00000000-0000-7000-8000-000000000e01';
const LINK_TOKEN = `${TOKEN_ID}.${'A'.repeat(43)}`;
const PARTS = { id: TOKEN_ID, secret: 'A'.repeat(43) };

function setup(user = aUser()) {
  const users = new FakeUsersRepository([{ user, passwordHash: 'old-hash' }]);
  const sender = new FakeEmailSender();
  const tokens = {
    issue: vi.fn().mockResolvedValue({ id: TOKEN_ID, token: LINK_TOKEN, expiresAt: new Date() }),
    consume: vi.fn().mockResolvedValue({ tokenId: TOKEN_ID, userId: user.id }),
    invalidateAll: vi.fn().mockResolvedValue(undefined),
  };
  const hashPassword = vi.fn<PasswordHasher['hash']>().mockResolvedValue('new-hash');
  const hasher: PasswordHasher = { hash: hashPassword, verify: vi.fn() };
  const refreshTokens = { revokeAllForUser: vi.fn().mockResolvedValue(undefined) };
  const enqueueRequest = vi.fn<PasswordResetRequests['enqueue']>().mockResolvedValue(true);
  const requests: PasswordResetRequests = { enqueue: enqueueRequest };
  const service = new PasswordResetService(
    users,
    tokens as unknown as EmailTokenService,
    IMMEDIATE_TRANSACTIONS,
    hasher,
    refreshTokens as unknown as RefreshTokenService,
    sender,
    requests,
    { WEB_ORIGIN },
  );
  return { users, sender, tokens, hashPassword, refreshTokens, enqueueRequest, service };
}

describe('PasswordResetService', () => {
  describe('request', () => {
    it('only enqueues the request, so the answer never depends on whether the account exists', async () => {
      const { enqueueRequest, service } = setup();
      const lookup = vi.spyOn(FakeUsersRepository.prototype, 'findCredentialsByEmail');

      await service.request('nobody@example.com');
      await service.request('alex@example.com');

      expect(enqueueRequest).toHaveBeenNthCalledWith(1, 'nobody@example.com');
      expect(enqueueRequest).toHaveBeenNthCalledWith(2, 'alex@example.com');
      expect(lookup).not.toHaveBeenCalled();
      lookup.mockRestore();
    });

    it('resolves even when the request could not be queued', async () => {
      const { enqueueRequest, service } = setup();
      enqueueRequest.mockResolvedValue(false);

      await expect(service.request('alex@example.com')).resolves.toBeUndefined();
    });
  });

  describe('issueFor', () => {
    it('emails a reset link built from the configured web origin', async () => {
      const { sender, tokens, service } = setup();

      await service.issueFor('alex@example.com');

      expect(tokens.issue).toHaveBeenCalledWith(USER_ID, 'reset_password', MANAGER);
      expect(sender.sent).toEqual([
        {
          sourceId: TOKEN_ID,
          job: {
            name: 'email.password-reset',
            data: {
              emailTokenId: TOKEN_ID,
              to: 'alex@example.com',
              url: `${WEB_ORIGIN}/reset-password#token=${LINK_TOKEN}`,
            },
          },
        },
      ]);
    });

    it('fails when the email could not be queued, so the request job is retried', async () => {
      const { sender, service } = setup();
      sender.queued = false;

      await expect(service.issueFor('alex@example.com')).rejects.toThrow(/could not be queued/);
    });

    it('does nothing for an unknown address', async () => {
      const { sender, tokens, service } = setup();

      await service.issueFor('nobody@example.com');

      expect(tokens.issue).not.toHaveBeenCalled();
      expect(sender.sent).toHaveLength(0);
    });

    it('never sends a reset link to a demo account', async () => {
      const { sender, tokens, service } = setup(aUser({ isDemo: true }));

      await service.issueFor('alex@example.com');

      expect(tokens.issue).not.toHaveBeenCalled();
      expect(sender.sent).toHaveLength(0);
    });
  });

  describe('reset', () => {
    it('sets the new hash, kills other reset tokens and revokes every session', async () => {
      const { users, tokens, refreshTokens, service } = setup();

      await service.reset(PARTS, 'new password 123');

      expect(tokens.consume).toHaveBeenCalledWith(PARTS, 'reset_password', MANAGER);
      expect((await users.findCredentialsByEmail('alex@example.com'))?.passwordHash).toBe(
        'new-hash',
      );
      expect(tokens.invalidateAll).toHaveBeenCalledWith(USER_ID, 'reset_password', MANAGER);
      expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith(USER_ID, MANAGER);
    });

    it('marks the email verified, since the link proved the mailbox', async () => {
      const { users, service } = setup();

      await service.reset(PARTS, 'new password 123');

      expect((await users.findById(USER_ID))?.emailVerifiedAt).toBeInstanceOf(Date);
    });

    it('tells the owner afterwards, with one email per reset', async () => {
      const { sender, service } = setup();

      await service.reset(PARTS, 'new password 123');

      expect(sender.sent).toEqual([
        {
          sourceId: TOKEN_ID,
          job: {
            name: 'email.password-changed',
            data: { userId: USER_ID, to: 'alex@example.com' },
          },
        },
      ]);
    });

    it('hashes nothing and changes nothing when the token is refused', async () => {
      const { tokens, hashPassword, refreshTokens, sender, service } = setup();
      tokens.consume.mockRejectedValue(new InvalidTokenError());

      await expect(service.reset(PARTS, 'new password 123')).rejects.toThrow(
        new InvalidTokenError(),
      );
      expect(hashPassword).not.toHaveBeenCalled();
      expect(refreshTokens.revokeAllForUser).not.toHaveBeenCalled();
      expect(sender.sent).toHaveLength(0);
    });

    it('refuses a demo account', async () => {
      const { refreshTokens, service } = setup(aUser({ isDemo: true }));

      await expect(service.reset(PARTS, 'new password 123')).rejects.toBeInstanceOf(
        DemoAccountError,
      );
      expect(refreshTokens.revokeAllForUser).not.toHaveBeenCalled();
    });
  });
});
