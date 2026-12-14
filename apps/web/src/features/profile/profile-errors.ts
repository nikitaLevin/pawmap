import { CombinedGraphQLErrors } from '@apollo/client';
import { INTERESTS_MAX } from '@pawmap/shared-types';
import { type z } from 'zod';

import { lengthMessage } from '@/shared/forms/length-message';

export const SAVE_FAILED_MESSAGE =
  'Could not save your profile. Check your connection and try again.';
export const SAVE_RATE_LIMITED_MESSAGE = 'You’re saving too often. Wait a minute and try again.';

/**
 * Friendly wording for `updateMeInputSchema` in the form; the rules stay in shared-types.
 * Anything not handled here keeps the schema's own message (e.g. forbidden characters).
 */
export const profileFormErrorMap: z.core.$ZodErrorMap = (issue) => {
  switch (issue.path?.[0]) {
    case 'displayName':
      return lengthMessage(issue, 'Enter your name.');
    case 'bio':
      return lengthMessage(issue, 'Enter a bio or leave it empty.');
    case 'interests':
      return issue.code === 'too_big'
        ? `Pick up to ${String(INTERESTS_MAX)} interests.`
        : undefined;
    default:
      return undefined;
  }
};

/**
 * The message for a failed save, from the API's `extensions.code`: its own text for input it
 * refused (written for people, never internals), a hint when rate-limited, else a generic one.
 */
export function profileSaveErrorMessage(error: unknown): string {
  if (!CombinedGraphQLErrors.is(error)) {
    return SAVE_FAILED_MESSAGE;
  }
  const [first] = error.errors;
  switch (first?.extensions?.code) {
    case 'BAD_USER_INPUT':
      return first.message;
    case 'RATE_LIMITED':
      return SAVE_RATE_LIMITED_MESSAGE;
    default:
      return SAVE_FAILED_MESSAGE;
  }
}
