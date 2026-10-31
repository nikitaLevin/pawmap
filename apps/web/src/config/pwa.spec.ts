import { describe, expect, it } from 'vitest';

import { ICON_SIZES, isNeverCachedPath, OFFLINE_PATH } from './pwa';

describe('isNeverCachedPath', () => {
  it.each(['/api/v1/auth/refresh', '/api/v1/health', '/graphql', '/graphql?op=x'])(
    'keeps API traffic out of every cache: %s',
    (path) => {
      expect(isNeverCachedPath(path)).toBe(true);
    },
  );

  it.each(['/', '/home', '/login', '/_next/static/chunk.js', '/graphqlx', OFFLINE_PATH])(
    'lets the app shell use the default caches: %s',
    (path) => {
      expect(isNeverCachedPath(path)).toBe(false);
    },
  );
});

describe('ICON_SIZES', () => {
  it('includes the sizes browsers require to install the app', () => {
    expect(ICON_SIZES).toEqual(expect.arrayContaining([192, 512]));
  });
});
