import { afterEach, describe, expect, it } from 'vitest';

import { takeLinkToken } from './link-token';

const TOKEN = `00000000-0000-7000-8000-000000000e01.${'A'.repeat(43)}`;

function openAt(url: string): void {
  window.history.replaceState(null, '', url);
}

describe('takeLinkToken', () => {
  afterEach(() => {
    openAt('/');
  });

  it('returns the token from the fragment', () => {
    openAt(`/verify-email#token=${TOKEN}`);

    expect(takeLinkToken(window)).toBe(TOKEN);
  });

  it('removes it from the address bar at once, without a new history entry', () => {
    openAt(`/reset-password?from=mail#token=${TOKEN}`);
    const entries = window.history.length;

    takeLinkToken(window);

    expect(window.location.href).toBe('http://localhost:3000/reset-password?from=mail');
    expect(window.location.hash).toBe('');
    expect(window.history.length).toBe(entries);
  });

  it('returns null when the link carries no token', () => {
    openAt('/verify-email');

    expect(takeLinkToken(window)).toBeNull();
  });

  it('returns null for an empty token and still clears the fragment', () => {
    openAt('/verify-email#token=');

    expect(takeLinkToken(window)).toBeNull();
    expect(window.location.hash).toBe('');
  });
});
