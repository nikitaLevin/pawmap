import { describe, expect, it } from 'vitest';

import {
  buildRedirects,
  buildRewrites,
  CANONICAL_ORIGIN,
  buildSecurityHeaders,
  DEFAULT_API_INTERNAL_URL,
  resolveApiInternalUrl,
} from './http';
import { MAP_TILE_ORIGIN } from './map';

/** The CSP as directive → sources, so a test pins a directive's exact list. */
function cspDirectives(dev: boolean): Map<string, string[]> {
  const [rule] = buildSecurityHeaders({ dev });
  const csp = headerValue(rule?.headers ?? [], 'Content-Security-Policy');
  return new Map(
    csp.split('; ').map((directive) => {
      const [name = '', ...sources] = directive.split(' ');
      return [name, sources];
    }),
  );
}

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
  it('applies to every route first, so page-specific rules after it can override a header', () => {
    expect(buildSecurityHeaders({ dev: false })[0]).toMatchObject({ source: '/:path*' });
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

  it('lets the map load style, tiles, glyphs and sprites from the tile origin only', () => {
    const csp = cspDirectives(false);

    expect(csp.get('connect-src')).toEqual(["'self'", MAP_TILE_ORIGIN]);
    expect(csp.get('img-src')).toEqual(["'self'", 'data:', 'blob:', MAP_TILE_ORIGIN]);
  });

  it('runs workers (service worker, MapLibre) from the own origin only', () => {
    expect(cspDirectives(false).get('worker-src')).toEqual(["'self'"]);
  });

  it('keeps scripts, styles, fonts and the default source on the own origin', () => {
    const csp = cspDirectives(false);

    expect(csp.get('default-src')).toEqual(["'self'"]);
    expect(csp.get('script-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(csp.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(csp.get('font-src')).toEqual(["'self'"]);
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

  it.each(['/verify-email', '/reset-password', '/forgot-password'])(
    'sends no referrer from %s, the pages that read emailed tokens',
    (path) => {
      const rules = buildSecurityHeaders({ dev: false });
      const index = rules.findIndex(
        (rule) => new RegExp(`^${rule.source}$`).test(path) && rule.source !== '/:path*',
      );

      expect(index).toBeGreaterThan(0);
      expect(headerValue(rules[index]?.headers ?? [], 'Referrer-Policy')).toBe('no-referrer');
    },
  );

  it('keeps the default referrer policy everywhere else', () => {
    const rules = buildSecurityHeaders({ dev: false });

    const special = rules.filter((rule) => rule.source !== '/:path*');
    for (const rule of special) {
      expect(new RegExp(`^${rule.source}$`).test('/login')).toBe(false);
    }
  });
});

describe('buildRedirects', () => {
  it('sends the fly.dev host and www to the apex with a 301, keeping the path', () => {
    // Act
    const redirects = buildRedirects();

    // Assert
    expect(redirects.map((rule) => rule.has[0]?.value)).toEqual([
      'pawmap-web.fly.dev',
      'www.caniva.app',
    ]);
    for (const rule of redirects) {
      expect(rule.statusCode).toBe(301);
      expect(rule.destination).toBe(`${CANONICAL_ORIGIN}/:path`);
      expect(rule.has).toEqual([{ type: 'host', value: expect.any(String) as string }]);
    }
  });

  it('points at https://caniva.app', () => {
    expect(CANONICAL_ORIGIN).toBe('https://caniva.app');
  });

  it.each(['/', '/login', '/verify-email', '/home', '/manifest.webmanifest'])(
    'redirects the page %s',
    (path) => {
      expect(matchesRedirectSource(path)).toBe(true);
    },
  );

  it.each([
    '/api/v1/health/ready',
    '/api/v1/auth/refresh',
    '/graphql',
    '/_next/static/chunk.js',
    '/serwist/sw.js',
  ])('leaves %s alone, so API calls, smoke tests and the service worker keep working', (path) => {
    expect(matchesRedirectSource(path)).toBe(false);
  });
});

/** The `:path` constraint of the redirect source as a plain regex over the path after `/`. */
function matchesRedirectSource(path: string): boolean {
  const [rule] = buildRedirects();
  const constraint = /^\/:path\((.*)\)$/.exec(rule?.source ?? '')?.[1];
  if (constraint === undefined) {
    throw new Error(`unexpected redirect source ${String(rule?.source)}`);
  }
  return new RegExp(`^(?:${constraint})$`).test(path.slice(1));
}
