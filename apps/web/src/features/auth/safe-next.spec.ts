import { describe, expect, it } from 'vitest';

import { HOME_PATH, safeNextPath } from './safe-next';

describe('safeNextPath', () => {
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
  ])('falls back to home for %s', (value) => {
    expect(safeNextPath(value)).toBe(HOME_PATH);
  });
});
