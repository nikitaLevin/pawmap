import { describe, expect, it } from 'vitest';

import { clientIp, emailTracker, hasEmailInBody } from './trackers.js';

describe('clientIp', () => {
  it('prefers Fly-Client-IP, which Fly’s edge sets on every public request', () => {
    expect(clientIp({ headers: { 'fly-client-ip': '203.0.113.7' }, ip: '172.16.0.2' })).toBe(
      '203.0.113.7',
    );
  });

  it('ignores a Fly-Client-IP from Fly’s private network and uses the address Express resolved', () => {
    // A Flycast hop from the web app: Fly-Client-IP names the web machine, and req.ip is the
    // browser address taken from X-Forwarded-For through the trusted proxy.
    expect(clientIp({ headers: { 'fly-client-ip': 'fdaa:0:1:a7b::2' }, ip: '203.0.113.7' })).toBe(
      '203.0.113.7',
    );
  });

  it.each([
    '10.1.2.3',
    '172.16.0.2',
    '192.168.1.1',
    '127.0.0.1',
    '::1',
    'fe80::1',
    '::ffff:10.0.0.1',
  ])(
    'ignores a non-public Fly-Client-IP (%s), which Fly’s edge never sets for a browser',
    (internal) => {
      expect(clientIp({ headers: { 'fly-client-ip': internal }, ip: '203.0.113.7' })).toBe(
        '203.0.113.7',
      );
    },
  );

  it('falls back to the socket address when the header is missing', () => {
    expect(clientIp({ headers: {}, ip: '127.0.0.1' })).toBe('127.0.0.1');
  });

  it('ignores a header value that is not an IP address', () => {
    expect(clientIp({ headers: { 'fly-client-ip': 'evil\nvalue' }, ip: '127.0.0.1' })).toBe(
      '127.0.0.1',
    );
  });

  it('uses a fixed bucket when no address is known at all', () => {
    expect(clientIp({ headers: {} })).toBe('unknown');
  });
});

describe('emailTracker', () => {
  it('tracks the canonical address, so case and spaces cannot dodge the limit', () => {
    expect(emailTracker({ body: { email: '  Alex@Example.com ' } })).toBe('email:alex@example.com');
  });
});

describe('hasEmailInBody', () => {
  it('is true for a body with a string email', () => {
    expect(hasEmailInBody({ body: { email: 'alex@example.com' } })).toBe(true);
  });

  it('is false without a body or with a non-string email', () => {
    expect(hasEmailInBody({})).toBe(false);
    expect(hasEmailInBody({ body: { email: 42 } })).toBe(false);
  });
});
