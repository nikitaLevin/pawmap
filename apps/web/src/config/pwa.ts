/** The page the service worker serves when a navigation fails offline (precached). */
export const OFFLINE_PATH = '/~offline';

/** PNG icon sizes in the manifest; 192 and 512 are what browsers need to offer install. */
export const ICON_SIZES = [192, 512] as const;

/** Brand colours of the "Clay" palette (step 5), for the manifest and generated icons. */
export const BRAND_COLOR = '#B4532A';
export const BACKGROUND_COLOR = '#faf7f4';

const NEVER_CACHED = /^\/(?:api\/|graphql(?:[/?]|$))/;

/**
 * API and GraphQL responses carry personal data and must always be fresh, so the service worker
 * sends them to the network only (PLAN §7). Everything else may use Serwist's default caches.
 */
export function isNeverCachedPath(pathname: string): boolean {
  return NEVER_CACHED.test(pathname);
}
