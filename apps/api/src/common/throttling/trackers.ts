import { isIP } from 'node:net';

import { emailSchema } from '@pawmap/shared-types';

import { isFlyPrivateAddress, isInternalAddress } from '../http/fly-network.js';

/** Set by Fly's edge on every public request, replacing any value the client sent. */
const FLY_CLIENT_IP_HEADER = 'fly-client-ip';
/** Written by the web app's proxy (`apps/web/src/proxy.ts`); Fly's proxy appends to it. */
const FORWARDED_FOR_HEADER = 'x-forwarded-for';

interface RequestLike {
  readonly headers?: Readonly<Record<string, string | string[] | undefined>>;
  readonly ip?: string | undefined;
  readonly body?: unknown;
}

/**
 * The caller's address for per-IP limits (F5). Every request's TCP peer is Fly's proxy, so the
 * address comes from headers that public clients cannot forge:
 * - a public `Fly-Client-IP` is set by Fly's edge and overwrites anything the client sent;
 * - a `Fly-Client-IP` on Fly's private network means one of our machines called over Flycast
 *   (the web rewrite), so the first `X-Forwarded-For` entry, which the web app wrote, is the
 *   browser.
 * Anything else falls back to the peer.
 */
export function clientIp(req: RequestLike): string {
  const flyClientIp = req.headers?.[FLY_CLIENT_IP_HEADER];
  if (typeof flyClientIp === 'string' && isIP(flyClientIp) !== 0) {
    if (!isInternalAddress(flyClientIp)) {
      return flyClientIp;
    }
    const forwarded = isFlyPrivateAddress(flyClientIp) ? forwardedBrowser(req) : undefined;
    if (forwarded !== undefined) {
      return forwarded;
    }
  }
  return req.ip ?? 'unknown';
}

/** The first `X-Forwarded-For` entry, if it is a public address. */
function forwardedBrowser(req: RequestLike): string | undefined {
  const header = req.headers?.[FORWARDED_FOR_HEADER];
  const first = typeof header === 'string' ? (header.split(',')[0]?.trim() ?? '') : '';
  return isIP(first) !== 0 && !isInternalAddress(first) ? first : undefined;
}

function bodyEmail(req: RequestLike): unknown {
  const { body } = req;
  return typeof body === 'object' && body !== null && 'email' in body ? body.email : undefined;
}

/** Whether the per-email throttler applies: the body names an account. */
export function hasEmailInBody(req: RequestLike): boolean {
  return typeof bodyEmail(req) === 'string';
}

/** The canonical address, so `Alex@x` and ` alex@x ` share one bucket. */
export function emailTracker(req: RequestLike): string {
  const raw = bodyEmail(req);
  const text = typeof raw === 'string' ? raw : '';
  const parsed = emailSchema.safeParse(text);
  return `email:${parsed.success ? parsed.data : text.trim().toLowerCase()}`;
}
