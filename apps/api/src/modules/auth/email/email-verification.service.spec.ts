import { describe, expect, it, vi } from 'vitest';

import { InvalidTokenError, UnauthenticatedError } from '../../../common/errors/domain-error.js';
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
import { EmailVerificationService } from './email-verification.service.js';

const TOKEN_ID = '00000000-0000-7000-8000-000000000e01';
const LINK_TOKEN = `${TOKEN_ID}.${'A'.repeat(43)}`;

function setup(user = aUser()) {
  const users = new FakeUsersRepository([{ user, passwordHash: 'hash' }]);
  const sender = new FakeEmailSender();
  const tokens = {
    issue: vi.fn().mockResolvedValue({ id: TOKEN_ID, token: LINK_TOKEN, expiresAt: new Date() }),
    consume: vi.fn().mockResolvedValue({ tokenId: TOKEN_ID, userId: USER_ID }),
  };
  const service = new EmailVerificationService(
    users,
    tokens as unknown as EmailTokenService,
    IMMEDIATE_TRANSACTIONS,
    sender,
    { WEB_ORIGIN },
  );
  return { users, sender, tokens, service };
}

describe('EmailVerificationService', () => {
  describe('prepare', () => {
    it('issues a token inside the caller transaction and builds the email from config', async () => {
      const { tokens, service } = setup();

      const pending = await service.prepare(aUser(), MANAGER);

      expect(tokens.issue).toHaveBeenCalledWith(USER_ID, 'verify_email', MANAGER);
      expect(pending).toEqual({
        sourceId: TOKEN_ID,
        job: {
          name: 'email.verify',
          data: {
            emailTokenId: TOKEN_ID,
            to: 'alex@example.com',
            displayName: 'Alex',
            url: `${WEB_ORIGIN}/verify-email#token=${LINK_TOKEN}`,
          },
        },
      });
    });
  });

  describe('resend', () => {
    it('issues a new token and enqueues a fresh email', async () => {
      const { sender, service } = setup();

      await service.resend(USER_ID);

      expect(sender.sent).toHaveLength(1);
      expect(sender.sent[0]?.job.name).toBe('email.verify');
    });

    it('does nothing for an account that is already verified', async () => {
      const { sender, tokens, service } = setup(aUser({ emailVerifiedAt: new Date() }));

      await service.resend(USER_ID);

      expect(tokens.issue).not.toHaveBeenCalled();
      expect(sender.sent).toHaveLength(0);
    });

    it('refuses an account deleted while its access token is still valid', async () => {
      const { service } = setup();

      await expect(service.resend('0193f1d2-7c4a-7b2e-9a1f-00000000dead')).rejects.toBeInstanceOf(
        UnauthenticatedError,
      );
    });

    it('still succeeds when Redis is down; the user can press resend again', async () => {
      const { sender, service } = setup();
      sender.queued = false;

      await expect(service.resend(USER_ID)).resolves.toBeUndefined();
    });
  });

  describe('verify', () => {
    it('consumes the token and marks the email verified', async () => {
      const { users, tokens, service } = setup();

      await service.verify({ id: TOKEN_ID, secret: 'A'.repeat(43) });

      expect(tokens.consume).toHaveBeenCalledWith(
        { id: TOKEN_ID, secret: 'A'.repeat(43) },
        'verify_email',
        MANAGER,
      );
      expect((await users.findById(USER_ID))?.emailVerifiedAt).toBeInstanceOf(Date);
    });

    it('keeps the first verification time when the account was already verified', async () => {
      const verifiedAt = new Date('2026-12-01T00:00:00Z');
      const { users, service } = setup(aUser({ emailVerifiedAt: verifiedAt }));

      await service.verify({ id: TOKEN_ID, secret: 'A'.repeat(43) });

      expect((await users.findById(USER_ID))?.emailVerifiedAt).toEqual(verifiedAt);
    });

    it('passes the generic token error through unchanged', async () => {
      const { tokens, service } = setup();
      tokens.consume.mockRejectedValue(new InvalidTokenError());

      await expect(service.verify({ id: TOKEN_ID, secret: 'x' })).rejects.toThrow(
        new InvalidTokenError(),
      );
    });
  });
});
