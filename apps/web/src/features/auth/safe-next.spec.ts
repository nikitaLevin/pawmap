import { describe, expect, it } from 'vitest';

import { HOME_PATH, safeNextPath } from './safe-next';

describe('safeNextPath', () => {
  it('resolves to the same origin for every path it returns', () => {
    for (const path of ['/home', '/home?tab=dogs#top', '/a/b/../c']) {
      expect(new URL(safeNextPath(path), 'https://app.test').origin).toBe('https://app.test');
    }
  });

  it.each(['/home', '/home?tab=dogs', '/friends/123'])('keeps the in-app path %s', (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    undefined,
    '',
    'home',
    '//evil.example',
    '/\\evil.example',
    'https://evil.example',
    '/%2F%2Fevil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '/\r/evil.example',
    '/ /evil.example',
    '/\u0000/evil.example',
    '/\u2028/evil.example',
  ])('falls back to home for %s', (value) => {
    expect(safeNextPath(value)).toBe(HOME_PATH);
  });
});
