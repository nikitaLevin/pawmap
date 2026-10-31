import { type NextRequest, NextResponse } from 'next/server';

import { forwardClientAddress } from './config/client-address';

/**
 * Runs before the `next.config.ts` rewrites, which cannot set per-request headers: the API
 * calls carry the browser's address on to the API (F5).
 */
export function proxy(request: NextRequest): NextResponse {
  return NextResponse.next({ request: { headers: forwardClientAddress(request.headers) } });
}

export const config = {
  matcher: ['/api/v1/:path*', '/graphql'],
};
