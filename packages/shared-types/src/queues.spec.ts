import { describe, expect, it } from 'vitest';

import {
  EMAIL_JOB_NAMES,
  emailJobId,
  parseEmailJob,
  deadLetterEntrySchema,
  type EmailJobName,
} from './queues.js';

const TOKEN_ID = '00000000-0000-7000-8000-000000000e01';
const USER_ID = '0193f1d2-7c4a-7b2e-9a1f-000000000001';

const VALID_PAYLOADS: Readonly<Record<EmailJobName, Record<string, unknown>>> = {
  'email.verify': {
    emailTokenId: TOKEN_ID,
    to: 'alex@example.com',
    displayName: 'Alex',
    url: 'https://pawmap.example/verify-email#token=abc',
  },
  'email.password-reset': {
    emailTokenId: TOKEN_ID,
    to: 'alex@example.com',
    url: 'https://pawmap.example/reset-password#token=abc',
  },
  'email.password-changed': { userId: USER_ID, to: 'alex@example.com' },
};

function captureError(run: () => unknown): Error {
  try {
    run();
  } catch (error: unknown) {
    if (error instanceof Error) {
      return error;
    }
  }
  throw new Error('expected an error');
}

describe('parseEmailJob', () => {
  it.each(EMAIL_JOB_NAMES)('accepts a valid %s payload', (name) => {
    expect(parseEmailJob(name, VALID_PAYLOADS[name])).toEqual({
      name,
      data: VALID_PAYLOADS[name],
    });
  });

  it('rejects an unknown job name', () => {
    expect(() => parseEmailJob('email.unknown', {})).toThrow();
  });

  it('rejects a payload with extra fields, so nothing unplanned lands in Redis', () => {
    const payload = { ...VALID_PAYLOADS['email.verify'], password: 'secret' };

    expect(() => parseEmailJob('email.verify', payload)).toThrow();
  });

  it('rejects a link that is not http or https', () => {
    const payload = { ...VALID_PAYLOADS['email.verify'], url: 'javascript:alert(1)' };

    expect(() => parseEmailJob('email.verify', payload)).toThrow();
  });

  it('rejects a display name with control characters', () => {
    const payload = { ...VALID_PAYLOADS['email.verify'], displayName: 'A\u0000lex' };

    expect(() => parseEmailJob('email.verify', payload)).toThrow();
  });

  it('never echoes payload values in the error message', () => {
    const payload = { ...VALID_PAYLOADS['email.password-reset'], to: 'not-an-email' };

    const error = captureError(() => parseEmailJob('email.password-reset', payload));

    expect(error.message).toContain('to');
    expect(error.message).not.toContain('not-an-email');
  });
});

describe('emailJobId', () => {
  it('derives one id per job and source record, without the colon BullMQ refuses', () => {
    const id = emailJobId('email.verify', TOKEN_ID);

    expect(id).toBe(`email.verify.${TOKEN_ID}`);
    expect(id).not.toContain(':');
  });
});

describe('deadLetterEntrySchema', () => {
  const ENTRY = {
    jobId: `email.verify.${TOKEN_ID}`,
    name: 'email.verify',
    attemptsMade: 5,
    failedReason: 'SMTP timeout',
    failedAt: '2026-12-26T10:00:00.000Z',
  };

  it('holds only metadata: no address and no link', () => {
    expect(Object.keys(deadLetterEntrySchema.parse(ENTRY)).sort()).toEqual([
      'attemptsMade',
      'failedAt',
      'failedReason',
      'jobId',
      'name',
    ]);
  });

  it('refuses an entry that carries the payload', () => {
    const result = deadLetterEntrySchema.safeParse({ ...ENTRY, data: { url: 'https://x' } });

    expect(result.success).toBe(false);
  });
});
