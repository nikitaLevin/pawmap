import { describe, expect, it } from 'vitest';

import {
  buildRewrites,
  buildSecurityHeaders,
  DEFAULT_API_INTERNAL_URL,
  resolveApiInternalUrl,
} from './http';

function headerValue(headers: readonly { key: string; value: string }[], key: string): string {
  const header = headers.find((candidate) => candidate.key === key);
  if (header === undefined) {
    throw new Error(`missing header ${key}`);
  }
  return header.value;
}

describe('resolveApiInternalUrl', () => {
  it('defaults to the local API for development', () => {
    expect(resolveApiInternalUrl(undefined)).toBe(DEFAULT_API_INTERNAL_URL);
  });

  it('uses the Flycast address in production builds', () => {
    expect(resolveApiInternalUrl('http://pawmap-api.flycast:3001')).toBe(
      'http://pawmap-api.flycast:3001',
    );
  });

  it('drops a trailing slash so rewrites do not produce double slashes', () => {
    expect(resolveApiInternalUrl('http://api:3001/')).toBe('http://api:3001');
  });

  it.each(['not a url', 'ftp://api:21', 'http://api:3001/some/path'])(
    'rejects %s and names the variable',
    (value) => {
      expect(() => resolveApiInternalUrl(value)).toThrow(/API_INTERNAL_URL/);
    },
  );
});

describe('buildRewrites', () => {
  it('proxies GraphQL and the REST API to the API server, keeping the path', () => {
    expect(buildRewrites('http://api:3001')).toEqual([
      { source: '/graphql', destination: 'http://api:3001/graphql' },
      { source: '/api/v1/:path*', destination: 'http://api:3001/api/v1/:path*' },
    ]);
  });
});

describe('buildSecurityHeaders', () => {
  it('applies to every route', () => {
    expect(buildSecurityHeaders({ dev: false })).toMatchObject([{ source: '/:path*' }]);
  });

  it('sets a restrictive content security policy in production', () => {
    const [rule] = buildSecurityHeaders({ dev: false });
    const csp = headerValue(rule?.headers ?? [], 'Content-Security-Policy');

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).not.toContain('unsafe-eval');
  });

  it('allows eval and the HMR websocket only in development', () => {
    const [rule] = buildSecurityHeaders({ dev: true });
    const csp = headerValue(rule?.headers ?? [], 'Content-Security-Policy');

    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toMatch(/connect-src [^;]*ws:/);
  });

  it('sets transport, sniffing, framing, referrer and permission headers', () => {
    const [rule] = buildSecurityHeaders({ dev: false });
    const headers = rule?.headers ?? [];

    expect(headerValue(headers, 'Strict-Transport-Security')).toMatch(/max-age=\d{8,}/);
    expect(headerValue(headers, 'X-Content-Type-Options')).toBe('nosniff');
    expect(headerValue(headers, 'X-Frame-Options')).toBe('DENY');
    expect(headerValue(headers, 'Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headerValue(headers, 'Permissions-Policy')).toContain('geolocation=(self)');
    expect(headerValue(headers, 'Permissions-Policy')).toContain('camera=()');
  });
});
