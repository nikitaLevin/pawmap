import { describe, expect, it } from 'vitest';

import manifest from './manifest';

describe('web app manifest', () => {
  it('opens the signed-in home as a standalone app', () => {
    expect(manifest()).toMatchObject({
      name: 'pawmap',
      short_name: 'pawmap',
      start_url: '/home',
      display: 'standalone',
    });
  });

  it('lists PNG icons of 192 and 512 px, one of them maskable', () => {
    const icons = manifest().icons ?? [];

    expect(icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(icons.every((icon) => icon.type === 'image/png')).toBe(true);
    expect(icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
  });
});
