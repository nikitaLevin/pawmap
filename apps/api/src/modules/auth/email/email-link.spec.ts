import { describe, expect, it } from 'vitest';

import { emailLink } from './email-link.js';

const TOKEN = '00000000-0000-7000-8000-000000000e01.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

describe('emailLink', () => {
  it('puts the token in the fragment, which browsers never send to a server', () => {
    const link = new URL(emailLink('https://pawmap.example', '/verify-email', TOKEN));

    expect(link.origin).toBe('https://pawmap.example');
    expect(link.pathname).toBe('/verify-email');
    expect(link.search).toBe('');
    expect(link.hash).toBe(`#token=${TOKEN}`);
  });

  it('uses only the configured origin, whatever path the setting carries', () => {
    const link = new URL(
      emailLink('https://pawmap.example/some/path?x=1', '/reset-password', TOKEN),
    );

    expect(`${link.origin}${link.pathname}`).toBe('https://pawmap.example/reset-password');
    expect(link.search).toBe('');
  });
});
