/** What a token in `email_tokens` may be used for (PLAN §4 `email_token_purpose`). */
export const EMAIL_TOKEN_PURPOSES = ['verify_email', 'reset_password'] as const;
export type EmailTokenPurpose = (typeof EMAIL_TOKEN_PURPOSES)[number];

/** A stored token. Only the SHA-256 of the secret is kept; the secret is in the emailed link. */
export interface StoredEmailToken {
  readonly id: string;
  readonly userId: string;
  readonly purpose: EmailTokenPurpose;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
}

export type NewEmailToken = Omit<StoredEmailToken, 'usedAt'>;
