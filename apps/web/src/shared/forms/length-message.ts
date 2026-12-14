import { type z } from 'zod';

type Issue = Parameters<z.core.$ZodErrorMap>[0];

/**
 * Wording for a text field's length rule, for the form error maps: the limits stay in the
 * shared zod schemas. `undefined` for any other issue, so the schema's own message is used.
 */
export function lengthMessage(issue: Issue, emptyMessage: string): string | undefined {
  if (issue.code === 'too_small') {
    return Number(issue.minimum) <= 1
      ? emptyMessage
      : `Use at least ${String(issue.minimum)} characters.`;
  }
  if (issue.code === 'too_big') {
    return `Use at most ${String(issue.maximum)} characters.`;
  }
  return undefined;
}
