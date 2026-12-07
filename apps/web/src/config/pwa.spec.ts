import { describe, expect, it } from 'vitest';

import { ICON_SIZES, isNetworkOnly, isNeverCachedPath, OFFLINE_PATH } from './pwa';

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

describe('isNetworkOnly', () => {
  it('sends cross-origin requests (map tiles, later photos) to the network only', () => {
    const url = new URL('https://tiles.openfreemap.org/planet/20260101/14/8716/5686.pbf');

    expect(isNetworkOnly({ url, sameOrigin: false })).toBe(true);
  });

  it('sends same-origin API calls to the network only', () => {
    const url = new URL('https://pawmap-web.fly.dev/api/v1/auth/refresh');

    expect(isNetworkOnly({ url, sameOrigin: true })).toBe(true);
  });

  it('leaves same-origin app shell requests to the default caches', () => {
    const url = new URL('https://pawmap-web.fly.dev/_next/static/chunk.js');

    expect(isNetworkOnly({ url, sameOrigin: true })).toBe(false);
  });
});

describe('ICON_SIZES', () => {
  it('includes the sizes browsers require to install the app', () => {
    expect(ICON_SIZES).toEqual(expect.arrayContaining([192, 512]));
  });
});
