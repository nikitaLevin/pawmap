import { describe, expect, it } from 'vitest';

import {
  graphqlExecutionContext,
  httpExecutionContext,
} from '../../test-support/execution-context.js';
import { clientIp, emailTracker, hasEmailInBody, skipEmailThrottler } from './trackers.js';

describe('clientIp', () => {
  const WEB_MACHINE = 'fdaa:e5:6bf0:a7b:263:c304:1ab6:2';
  const FLY_PROXY_6PN = 'fdaa:e5:6bf0:0:1::2';
  const PEER = '::ffff:172.16.13.98';

  it('prefers a public Fly-Client-IP, which Fly’s edge sets on every public request', () => {
    expect(
      clientIp({
        headers: { 'fly-client-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1, 203.0.113.7' },
        ip: PEER,
      }),
    ).toBe('203.0.113.7');
  });

  it('takes the browser address that the web app forwarded over Fly’s private network', () => {
    expect(
      clientIp({
        headers: {
          'fly-client-ip': WEB_MACHINE,
          'x-forwarded-for': `203.0.113.7, ${WEB_MACHINE}, ${FLY_PROXY_6PN}`,
        },
        ip: PEER,
      }),
    ).toBe('203.0.113.7');
  });

  it('reads an IPv6 browser address forwarded by the web app', () => {
    expect(
      clientIp({
        headers: { 'fly-client-ip': WEB_MACHINE, 'x-forwarded-for': `2001:db8::7, ${WEB_MACHINE}` },
        ip: PEER,
      }),
    ).toBe('2001:db8::7');
  });

  it.each([
    ['nothing was forwarded', `${WEB_MACHINE}, ${FLY_PROXY_6PN}`],
    ['the forwarded address is not an IP', `evil, ${WEB_MACHINE}`],
    ['the forwarded address is internal', `10.0.0.1, ${WEB_MACHINE}`],
  ])('falls back to the peer when %s', (_case, forwardedFor) => {
    expect(
      clientIp({
        headers: { 'fly-client-ip': WEB_MACHINE, 'x-forwarded-for': forwardedFor },
        ip: PEER,
      }),
    ).toBe(PEER);
  });

  it('falls back to the peer when the request came over the private network without a header', () => {
    expect(clientIp({ headers: { 'fly-client-ip': WEB_MACHINE }, ip: PEER })).toBe(PEER);
  });

  it.each([
    '10.1.2.3',
    '172.16.0.2',
    '192.168.1.1',
    '127.0.0.1',
    '::1',
    'fe80::1',
    '::ffff:10.0.0.1',
  ])('ignores a non-public Fly-Client-IP (%s) and any X-Forwarded-For with it', (internal) => {
    expect(
      clientIp({
        headers: { 'fly-client-ip': internal, 'x-forwarded-for': '203.0.113.7' },
        ip: PEER,
      }),
    ).toBe(PEER);
  });

  it('ignores X-Forwarded-For without Fly-Client-IP', () => {
    expect(clientIp({ headers: { 'x-forwarded-for': '203.0.113.7' }, ip: '127.0.0.1' })).toBe(
      '127.0.0.1',
    );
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

describe('skipEmailThrottler', () => {
  it('applies the per-email throttler to a REST body that names an account', () => {
    const context = httpExecutionContext({ req: { body: { email: 'a@x.io' } }, res: {} });

    expect(skipEmailThrottler(context)).toBe(false);
  });

  it('skips it for a REST body without an email', () => {
    expect(skipEmailThrottler(httpExecutionContext({ req: { body: {} }, res: {} }))).toBe(true);
  });

  it('skips it for GraphQL, whose body is an operation, even if it carries an email key', () => {
    const context = graphqlExecutionContext({
      req: { body: { query: '{ me { id } }', email: 'victim@x.io' } },
      res: {},
    });

    expect(skipEmailThrottler(context)).toBe(true);
  });
});
