import { isIP } from 'node:net';

import { type ExecutionContext } from '@nestjs/common';
import { type GqlContextType } from '@nestjs/graphql';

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
  readonly originalUrl?: string;
  readonly url?: string;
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
  return resolveClientIp(req).ip;
}

/** Where {@link clientIp} found the address; `peer` behind Fly means F5 has regressed. */
export type ClientIpSource = 'edge' | 'forwarded' | 'peer';

export interface ResolvedClientIp {
  readonly ip: string;
  readonly source: ClientIpSource;
}

export function resolveClientIp(req: RequestLike): ResolvedClientIp {
  const flyClientIp = req.headers?.[FLY_CLIENT_IP_HEADER];
  if (typeof flyClientIp === 'string' && isIP(flyClientIp) !== 0) {
    if (!isInternalAddress(flyClientIp)) {
      return { ip: flyClientIp, source: 'edge' };
    }
    const forwarded = isFlyPrivateAddress(flyClientIp) ? forwardedBrowser(req) : undefined;
    if (forwarded !== undefined) {
      return { ip: forwarded, source: 'forwarded' };
    }
  }
  return { ip: req.ip ?? 'unknown', source: 'peer' };
}

export interface IpTrackerOptions {
  /** True behind Fly, where every client request should carry a usable address. */
  readonly warnOnPeerFallback: boolean;
  readonly warn: (context: object) => void;
}

/** Paths whose rate limits must see the browser: the rewrites in `apps/web/src/config/http.ts`. */
const CLIENT_FACING_PATH = /^\/(?:api\/v1|graphql)(?:[/?]|$)/;

/**
 * The per-IP throttler's tracker. Behind Fly, falling back to the peer (Fly's proxy) puts every
 * client in one bucket, so it is logged as a warning: a silent F5 regression shows up in the logs.
 */
export function createIpTracker(options: IpTrackerOptions): (req: RequestLike) => string {
  return (req) => {
    const resolved = resolveClientIp(req);
    const url = req.originalUrl ?? req.url ?? '';
    if (resolved.source === 'peer' && options.warnOnPeerFallback && CLIENT_FACING_PATH.test(url)) {
      options.warn({
        msg: 'Rate-limit client address fell back to the connecting peer (F5)',
        // The path only: query strings may carry data that must not be logged (F1).
        path: url.split('?')[0],
        peer: resolved.ip,
      });
    }
    return resolved.ip;
  };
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

/**
 * Whether the per-email throttler stays out. It applies only to REST bodies that name an
 * account; a GraphQL body is an operation, and an `email` key there must not let anyone spend
 * another account's budget.
 */
export function skipEmailThrottler(context: ExecutionContext): boolean {
  if (context.getType<GqlContextType>() === 'graphql') {
    return true;
  }
  return !hasEmailInBody(context.switchToHttp().getRequest<RequestLike>());
}

/** The canonical address, so `Alex@x` and ` alex@x ` share one bucket. */
export function emailTracker(req: RequestLike): string {
  const raw = bodyEmail(req);
  const text = typeof raw === 'string' ? raw : '';
  const parsed = emailSchema.safeParse(text);
  return `email:${parsed.success ? parsed.data : text.trim().toLowerCase()}`;
}
