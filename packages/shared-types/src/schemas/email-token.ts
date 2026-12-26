import { z } from 'zod';

import { emailSchema, passwordSchema } from './auth.js';

/** 32 random bytes in base64url without padding (PLAN §4 `email_tokens`). */
const SECRET_LENGTH = 43;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const LINK_TOKEN = new RegExp(`^(${UUID})\\.([A-Za-z0-9_-]{${String(SECRET_LENGTH)}})$`, 'i');

/** The two halves of an emailed token: the row to look up and the secret compared against its hash. */
export interface EmailTokenParts {
  readonly id: string;
  readonly secret: string;
}

/**
 * The token in a verification or reset link: `<selector>.<secret>`. The selector is the
 * `email_tokens` row id, so the API finds the row by primary key and compares the secret's hash
 * in constant time instead of looking a hash up in an index.
 */
export const emailTokenSchema = z
  .string()
  .regex(LINK_TOKEN, { message: 'Invalid token' })
  .transform((value): EmailTokenParts => {
    const [id = '', secret = ''] = value.split('.');
    return { id: id.toLowerCase(), secret };
  });

/** `POST /api/v1/auth/verify-email`. */
export const verifyEmailInputSchema = z.object({ token: emailTokenSchema });

/** `POST /api/v1/auth/password/forgot`. */
export const forgotPasswordInputSchema = z.object({ email: emailSchema });

/** `POST /api/v1/auth/password/reset`. The new password follows the registration rules. */
export const resetPasswordInputSchema = z.object({
  token: emailTokenSchema,
  newPassword: passwordSchema,
});

export type VerifyEmailInput = z.infer<typeof verifyEmailInputSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordInputSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;
