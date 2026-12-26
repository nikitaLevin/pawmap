import { CombinedGraphQLErrors } from '@apollo/client';
import { DOGS_PER_OWNER_MAX, TEMPERAMENTS_MAX } from '@pawmap/shared-types';
import { type z } from 'zod';

import { lengthMessage } from '@/shared/forms/length-message';

export const DOG_SAVE_FAILED_MESSAGE =
  'Could not save your dog. Check your connection and try again.';
export const DOG_LIMIT_MESSAGE = `You can have up to ${String(DOGS_PER_OWNER_MAX)} dogs. Remove one to add another.`;
/** `createDog` answers NOT_FOUND only when the account itself is gone. */
export const ACCOUNT_GONE_MESSAGE = 'Your account could not be found. Sign out and in again.';
export const DOG_RATE_LIMITED_MESSAGE = 'You’re saving too often. Wait a minute and try again.';

/** The API's own validation messages start with this; the rest names the field and the rule. */
const INVALID_INPUT_PREFIX = 'Invalid input: ';

/**
 * Friendly wording for the shared dog schema in the form; the rules stay in shared-types.
 * Messages the schema already words for people (birth date, forbidden characters) pass through.
 */
export const dogFormErrorMap: z.core.$ZodErrorMap = (issue) => {
  switch (issue.path?.[0]) {
    case 'name':
      return lengthMessage(issue, 'Enter your dog’s name.');
    case 'breed':
      return 'Pick a breed, or “Mixed” or “Other”.';
    case 'size':
      return 'Pick a size.';
    case 'sociability':
      return 'Pick how your dog gets on with other dogs.';
    case 'birthDate':
      return issue.code === 'invalid_format' ? 'Enter a date like 2021-04-02.' : undefined;
    case 'temperament':
      return issue.code === 'too_big'
        ? `Pick up to ${String(TEMPERAMENTS_MAX)} traits.`
        : undefined;
    default:
      return undefined;
  }
};

/** What went wrong with a dog mutation, from the API's `extensions.code`. */
export type DogMutationFailure =
  /** The dog is gone (deleted in another tab) or was never the caller's. */
  { readonly kind: 'not-found' } | { readonly kind: 'message'; readonly message: string };

export function dogMutationFailure(error: unknown): DogMutationFailure {
  if (!CombinedGraphQLErrors.is(error)) {
    return { kind: 'message', message: DOG_SAVE_FAILED_MESSAGE };
  }
  const [first] = error.errors;
  switch (first?.extensions?.code) {
    case 'NOT_FOUND':
      return { kind: 'not-found' };
    case 'BAD_USER_INPUT':
      // Written for people and never echoes the value (ZodValidationPipe); drop the prefix.
      return { kind: 'message', message: first.message.replace(INVALID_INPUT_PREFIX, '') };
    case 'CONFLICT':
      return { kind: 'message', message: DOG_LIMIT_MESSAGE };
    case 'RATE_LIMITED':
      return { kind: 'message', message: DOG_RATE_LIMITED_MESSAGE };
    default:
      return { kind: 'message', message: DOG_SAVE_FAILED_MESSAGE };
  }
}

/** The notice when an edit or removal finds the dog already gone. */
export function dogGoneMessage(name: string): string {
  return `${name} was already removed, maybe in another tab.`;
}
