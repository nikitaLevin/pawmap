/**
 * Rewrites and security headers for `next.config.ts` (PLAN §3.1). Kept here as pure functions so
 * they are unit-tested; Next evaluates them at build time, so `API_INTERNAL_URL` is a build arg.
 */

import { MAP_TILE_ORIGIN } from './map';

export const DEFAULT_API_INTERNAL_URL = 'http://localhost:3001';

/** Two years, the value the HSTS preload list asks for. */
const HSTS_MAX_AGE_S = 63_072_000;

interface RouteRewrite {
  readonly source: string;
  readonly destination: string;
}

/** Where the app lives (PLAN §8, "Domain"). Emailed links use the API's `WEB_ORIGIN`. */
export const CANONICAL_ORIGIN = 'https://caniva.app';

/**
 * Hosts that answer only with a redirect to {@link CANONICAL_ORIGIN}. Matching exact hosts keeps
 * localhost, Fly's health checks (sent to the machine address) and the apex itself untouched.
 */
const REDIRECTED_HOSTS = ['pawmap-web.fly.dev', 'www.caniva.app'] as const;

/**
 * Pages only. The API paths stay, because a 301 turns a POST into a GET and smoke tests and
 * installed PWAs on the old host still call them; `_next` and the service worker stay so an
 * installed copy can still update itself.
 */
const PAGE_PATH = '(?!(?:api/v1|graphql)(?:/|$)|_next/|serwist/).*';

interface RouteRedirect {
  readonly source: string;
  readonly destination: string;
  readonly statusCode: 301;
  // Mutable because Next's `Redirect` type is; every call returns a fresh array.
  readonly has: { readonly type: 'host'; readonly value: string }[];
}

interface HeaderRule {
  readonly source: string;
  // Mutable because Next's `Header` type is; every call returns a fresh array.
  readonly headers: { readonly key: string; readonly value: string }[];
}

/** The API origin the web server proxies to: Flycast in production, localhost in development. */
export function resolveApiInternalUrl(value: string | undefined): string {
  if (value === undefined || value === '') {
    return DEFAULT_API_INTERNAL_URL;
  }
  const url = URL.parse(value);
  if (url === null || !['http:', 'https:'].includes(url.protocol) || url.pathname !== '/') {
    throw new Error('API_INTERNAL_URL must be an http(s) origin such as http://pawmap-api.flycast');
  }
  return url.origin;
}

/** Same-origin data calls: the browser never talks to the API host for GraphQL or REST. */
export function buildRewrites(apiInternalUrl: string): RouteRewrite[] {
  return [
    { source: '/graphql', destination: `${apiInternalUrl}/graphql` },
    { source: '/api/v1/:path*', destination: `${apiInternalUrl}/api/v1/:path*` },
  ];
}

/** 301 from the old and `www` hosts to the same path (query kept by Next) on the apex. */
export function buildRedirects(): RouteRedirect[] {
  return REDIRECTED_HOSTS.map((host) => ({
    source: `/:path(${PAGE_PATH})`,
    destination: `${CANONICAL_ORIGIN}/:path`,
    statusCode: 301,
    has: [{ type: 'host', value: host }],
  }));
}

/**
 * Headers for every route. `script-src` needs 'unsafe-inline' for Next's inline hydration
 * scripts; nonces would force every page to render dynamically. `connect-src` gains the
 * Socket.IO origin in step 15.
 */
export function buildSecurityHeaders({ dev }: { readonly dev: boolean }): HeaderRule[] {
  return [
    {
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: contentSecurityPolicy(dev) },
        {
          key: 'Strict-Transport-Security',
          value: `max-age=${String(HSTS_MAX_AGE_S)}; includeSubDomains`,
        },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        {
          key: 'Permissions-Policy',
          value: 'geolocation=(self), camera=(), microphone=(), payment=(), usb=()',
        },
      ],
    },
    // After the rule above: for a header both set, Next sends the later one. These pages read
    // emailed tokens; no request they make names the page they came from (step 9).
    {
      source: TOKEN_PAGES_SOURCE,
      headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
    },
  ];
}

/** `/verify-email`, `/reset-password` and `/forgot-password`, as a Next path pattern. */
const TOKEN_PAGES_SOURCE = '/(verify-email|reset-password|forgot-password)';

/**
 * The map (step 6a) adds only the tile origin: `connect-src` for the style, tiles and glyphs
 * (fetched, also from MapLibre's worker, which gets this same header) and `img-src` for the
 * sprites. MapLibre's worker is served from our origin (`features/map/walk-map.tsx`), so
 * `worker-src` needs no `blob:` and the map needs no inline script or eval: F10's nonce-based
 * `script-src` (step 11) leaves it untouched.
 */
function contentSecurityPolicy(dev: boolean): string {
  // React Refresh evaluates code and the dev server pushes updates over a websocket.
  const scriptSrc = dev ? "'self' 'unsafe-inline' 'unsafe-eval'" : "'self' 'unsafe-inline'";
  const connectSrc = dev ? `'self' ${MAP_TILE_ORIGIN} ws:` : `'self' ${MAP_TILE_ORIGIN}`;
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${MAP_TILE_ORIGIN}`,
    "font-src 'self'",
    `connect-src ${connectSrc}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
