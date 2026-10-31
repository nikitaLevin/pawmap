import { isIP } from 'node:net';

/** Set by Fly's edge on every public request, replacing any value the browser sent. */
const FLY_CLIENT_IP_HEADER = 'fly-client-ip';
const FORWARDED_FOR_HEADER = 'x-forwarded-for';

/**
 * Request headers for the API rewrite (F5). The API sees the web machine as its peer, so the
 * browser's address travels in `X-Forwarded-For`, which the API trusts only from Fly's private
 * network. Whatever the browser sent there is dropped; without a valid `Fly-Client-IP` (local
 * development) nothing is forwarded.
 */
export function forwardClientAddress(incoming: Headers): Headers {
  const headers = new Headers(incoming);
  headers.delete(FORWARDED_FOR_HEADER);
  const clientIp = incoming.get(FLY_CLIENT_IP_HEADER);
  if (clientIp !== null && isIP(clientIp) !== 0) {
    headers.set(FORWARDED_FOR_HEADER, clientIp);
  }
  return headers;
}
