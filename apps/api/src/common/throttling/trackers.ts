import { isIP } from 'node:net';

import { emailSchema } from '@pawmap/shared-types';

import { isInternalAddress } from '../http/fly-network.js';

/** Set by Fly's edge on every public request, replacing any value the client sent. */
const FLY_CLIENT_IP_HEADER = 'fly-client-ip';

interface RequestLike {
  readonly headers?: Readonly<Record<string, string | string[] | undefined>>;
  readonly ip?: string | undefined;
  readonly body?: unknown;
}

/**
 * The caller's address for per-IP limits (F5). A public `Fly-Client-IP` comes from Fly's edge,
 * which overwrites anything the client sent. On a Flycast hop from the web app it names an
 * internal address (the web machine or Fly's proxy) instead, so `req.ip` is used: Express takes
 * it from `X-Forwarded-For`, which it reads only from trusted proxies (`configureApp`, Fly's
 * private network).
 */
export function clientIp(req: RequestLike): string {
  const header = req.headers?.[FLY_CLIENT_IP_HEADER];
  if (typeof header === 'string' && isIP(header) !== 0 && !isInternalAddress(header)) {
    return header;
  }
  return req.ip ?? 'unknown';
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
