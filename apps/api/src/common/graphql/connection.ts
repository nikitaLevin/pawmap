import { z } from 'zod';

import { ValidationError } from '../errors/domain-error.js';

/** `{ items, nextCursor }` (PLAN §3.5): `nextCursor` is null on the last page. */
export interface Connection<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export interface PageArgs {
  readonly first: number;
  /** A `nextCursor` from a previous page; null or absent starts at the beginning. */
  readonly after?: string | null | undefined;
}

const cursorSchema = z.strictObject({ id: z.uuid() });

const INVALID_CURSOR = 'Invalid input: after: Not a cursor from this API';

/**
 * Cursors are opaque to clients (base64url JSON), so the encoding can change without breaking
 * them, and they are validated on the way back: anything that is not one of ours is
 * `BAD_USER_INPUT`, never a query with a stray value.
 */
export function encodeCursor(id: string): string {
  return Buffer.from(JSON.stringify({ id })).toString('base64url');
}

export function decodeCursor(cursor: string): string {
  try {
    const json: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const parsed = cursorSchema.safeParse(json);
    if (parsed.success) {
      // Ids are issued in lower case; `paginate` compares them as strings.
      return parsed.data.id.toLowerCase();
    }
  } catch {
    // Not JSON: falls through to the same refusal as any other foreign value.
  }
  throw new ValidationError(INVALID_CURSOR);
}

/**
 * One page of `items`, which must be sorted by `id` ascending (UUIDv7, so oldest first). For
 * lists that are small and already loaded whole, like an owner's dogs (at most
 * DOGS_PER_OWNER_MAX); a long list pages in SQL instead.
 */
export function paginate<T extends { readonly id: string }>(
  items: readonly T[],
  { first, after }: PageArgs,
): Connection<T> {
  const afterId = after === undefined || after === null ? null : decodeCursor(after);
  const rest = afterId === null ? items : items.filter((item) => item.id > afterId);
  const page = rest.slice(0, first);
  const last = page.at(-1);
  return {
    items: page,
    nextCursor: rest.length > first && last !== undefined ? encodeCursor(last.id) : null,
  };
}
