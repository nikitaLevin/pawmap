import { type z } from 'zod';

import { ApiRequestError } from '@/shared/api/api-error';
import { lengthMessage } from '@/shared/forms/length-message';

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.';
const RATE_LIMITED_MESSAGE = 'Too many attempts. Wait a few minutes and try again.';

/**
 * Friendly messages for the shared auth schemas: the rules stay in `@pawmap/shared-types`,
 * only the wording lives here. Passed to `zodResolver` as the parse `error` option.
 */
export const authFormErrorMap: z.core.$ZodErrorMap = (issue) => {
  switch (issue.path?.[0]) {
    case 'email':
      return 'Enter a valid email address.';
    case 'password':
      return lengthMessage(issue, 'Enter your password.');
    case 'displayName':
      return lengthMessage(issue, 'Enter your name.');
    default:
      return undefined;
  }
};

/** The message for a failed submit: the API's own text, except where it is not for people. */
export function submitErrorMessage(error: unknown): string {
  if (!(error instanceof ApiRequestError)) {
    return FALLBACK_MESSAGE;
  }
  if (error.code === 'RATE_LIMITED') {
    return RATE_LIMITED_MESSAGE;
  }
  return error.code === 'INTERNAL_SERVER_ERROR' ? FALLBACK_MESSAGE : error.message;
}
