import { describe, expect, it } from 'vitest';

import { forwardClientAddress } from './client-address';

describe('forwardClientAddress', () => {
  it('forwards the browser address that Fly’s edge put in Fly-Client-IP', () => {
    const incoming = new Headers({ 'fly-client-ip': '203.0.113.7' });

    const forwarded = forwardClientAddress(incoming);

    expect(forwarded.get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('replaces any X-Forwarded-For the browser sent, so it cannot pick its own address', () => {
    const incoming = new Headers({
      'fly-client-ip': '203.0.113.7',
      'x-forwarded-for': '198.51.100.1',
    });

    expect(forwardClientAddress(incoming).get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('drops X-Forwarded-For when there is no valid Fly-Client-IP (local development)', () => {
    const incoming = new Headers({ 'x-forwarded-for': '198.51.100.1', 'fly-client-ip': 'nope' });

    expect(forwardClientAddress(incoming).has('x-forwarded-for')).toBe(false);
  });

  it('keeps the other headers and leaves the incoming ones untouched', () => {
    const incoming = new Headers({ 'fly-client-ip': '203.0.113.7', cookie: 'a=b' });

    const forwarded = forwardClientAddress(incoming);

    expect(forwarded.get('cookie')).toBe('a=b');
    expect(incoming.has('x-forwarded-for')).toBe(false);
  });
});
