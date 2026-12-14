import { z } from 'zod';

import {
  DISPLAY_NAME_MAX,
  EMAIL_MAX,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../constants.js';
import { USER_ROLES } from '../enums.js';
import { FORBIDDEN_CHARACTERS_MESSAGE, isSingleLineText } from './text.js';

/** Trimmed and lower-cased, so the same address always maps to the same account. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(EMAIL_MAX));

/** Rules for new passwords. Never trimmed: spaces are part of the password. */
export const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

/** One line of visible text; see text.ts for what is refused. */
export const displayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(DISPLAY_NAME_MAX)
  .refine(isSingleLineText, { message: FORBIDDEN_CHARACTERS_MESSAGE });

/** `POST /api/v1/auth/register`. Unknown keys (e.g. `role`) are dropped. */
export const registerInputSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
});

/**
 * `POST /api/v1/auth/login`. Only the upper bound of the new-password rules applies, so a
 * stricter minimum later never locks out existing accounts.
 */
export const loginInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

export const authUserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  displayName: z.string(),
  emailVerified: z.boolean(),
  role: z.enum(USER_ROLES),
});

/** Body of register, login and refresh. The refresh token travels only in the httpOnly cookie. */
export const authSessionSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  /** Access token lifetime in seconds. */
  expiresIn: z.number().int().positive(),
  user: authUserSchema,
});

export type RegisterInput = z.infer<typeof registerInputSchema>;
export type LoginInput = z.infer<typeof loginInputSchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type AuthSession = z.infer<typeof authSessionSchema>;
