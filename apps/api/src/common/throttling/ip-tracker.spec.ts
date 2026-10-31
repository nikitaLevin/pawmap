import { describe, expect, it, vi } from 'vitest';

import { createIpTracker, resolveClientIp } from './trackers.js';

const PEER = '::ffff:172.16.13.98';
const WEB_MACHINE = 'fdaa:e5:6bf0:a7b:263:c304:1ab6:2';

describe('resolveClientIp', () => {
  it('reports an address from Fly’s edge', () => {
    expect(resolveClientIp({ headers: { 'fly-client-ip': '203.0.113.7' }, ip: PEER })).toEqual({
      ip: '203.0.113.7',
      source: 'edge',
    });
  });

  it('reports an address the web app forwarded over Flycast', () => {
    const req = {
      headers: { 'fly-client-ip': WEB_MACHINE, 'x-forwarded-for': `203.0.113.7, ${WEB_MACHINE}` },
      ip: PEER,
    };

    expect(resolveClientIp(req)).toEqual({ ip: '203.0.113.7', source: 'forwarded' });
  });

  it('reports a fallback to the connecting peer', () => {
    expect(resolveClientIp({ headers: {}, ip: PEER })).toEqual({ ip: PEER, source: 'peer' });
  });
});

describe('createIpTracker', () => {
  const warn = vi.fn<(context: object) => void>();

  function track(warnOnPeerFallback: boolean, req: object): string {
    warn.mockClear();
    return createIpTracker({ warnOnPeerFallback, warn })(req);
  }

  it('warns once with the path (no query) when an API request falls back to the peer', () => {
    const ip = track(true, { headers: {}, ip: PEER, originalUrl: '/api/v1/auth/refresh?x=1' });

    expect(ip).toBe(PEER);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/v1/auth/refresh', peer: PEER }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('x=1');
  });

  it('warns for GraphQL requests too', () => {
    track(true, { headers: {}, ip: PEER, originalUrl: '/graphql' });

    expect(warn).toHaveBeenCalledOnce();
  });

  it('does not warn when the address came from Fly’s edge or the web app', () => {
    track(true, {
      headers: { 'fly-client-ip': '203.0.113.7' },
      ip: PEER,
      originalUrl: '/api/v1/x',
    });

    expect(warn).not.toHaveBeenCalled();
  });

  it('does not warn off Fly, where the peer is the only address', () => {
    track(false, { headers: {}, ip: PEER, originalUrl: '/api/v1/auth/refresh' });

    expect(warn).not.toHaveBeenCalled();
  });

  it('does not warn for paths outside /api/v1 and /graphql', () => {
    track(true, { headers: {}, ip: PEER, originalUrl: '/api/v10/x' });

    expect(warn).not.toHaveBeenCalled();
  });
});
