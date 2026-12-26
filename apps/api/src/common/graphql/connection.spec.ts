import { describe, expect, it } from 'vitest';

import { ValidationError } from '../errors/domain-error.js';
import { decodeCursor, encodeCursor, paginate } from './connection.js';

const ids = [
  '0190a5e8-0000-7000-8000-000000000001',
  '0190a5e8-0000-7000-8000-000000000002',
  '0190a5e8-0000-7000-8000-000000000003',
] as const;
const items = ids.map((id) => ({ id }));

describe('cursors', () => {
  it('round-trips an id', () => {
    expect(decodeCursor(encodeCursor(ids[0]))).toBe(ids[0]);
  });

  it('reads an id written in upper case as the lower-case id it stands for', () => {
    const shouted = Buffer.from(JSON.stringify({ id: ids[0].toUpperCase() })).toString('base64url');

    expect(decodeCursor(shouted)).toBe(ids[0]);
  });

  it('is opaque: the id does not appear in it', () => {
    expect(encodeCursor(ids[0])).not.toContain(ids[0]);
    expect(encodeCursor(ids[0])).toMatch(/^[\w-]+$/);
  });

  it.each([
    ['garbage', '!!!not-a-cursor!!!'],
    ['a raw id', ids[0]],
    ['base64 of non-JSON', Buffer.from('hello').toString('base64url')],
    ['base64 of JSON without an id', Buffer.from('{"x":1}').toString('base64url')],
    ['base64 of a non-UUID id', Buffer.from('{"id":"1 OR 1=1"}').toString('base64url')],
    [
      'base64 of JSON with extra keys',
      Buffer.from(`{"id":"${ids[0]}","x":1}`).toString('base64url'),
    ],
  ])('refuses %s with BAD_USER_INPUT', (_case, cursor) => {
    expect(() => decodeCursor(cursor)).toThrow(ValidationError);
  });
});

describe('paginate', () => {
  it('returns the first page and a cursor when more items follow', () => {
    const page = paginate(items, { first: 2 });

    expect(page.items).toEqual(items.slice(0, 2));
    expect(page.nextCursor).toBe(encodeCursor(ids[1]));
  });

  it('continues after the cursor and ends with a null cursor', () => {
    const page = paginate(items, { first: 2, after: encodeCursor(ids[1]) });

    expect(page).toEqual({ items: [items[2]], nextCursor: null });
  });

  it('returns everything with a null cursor when it fits one page', () => {
    expect(paginate(items, { first: 3 })).toEqual({ items, nextCursor: null });
  });

  it('treats a null cursor as the start', () => {
    expect(paginate(items, { first: 1, after: null }).items).toEqual([items[0]]);
  });

  it('returns an empty page after the last item', () => {
    expect(paginate(items, { first: 2, after: encodeCursor(ids[2]) })).toEqual({
      items: [],
      nextCursor: null,
    });
  });
});
