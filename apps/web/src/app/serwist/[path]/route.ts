import { randomUUID } from 'node:crypto';

import { createSerwistRoute } from '@serwist/turbopack';

import { OFFLINE_PATH } from '@/config/pwa';

/**
 * Builds and serves the service worker at `/serwist/sw.js` (Serwist's Turbopack integration).
 * Static: bundled once at build time, with a fresh revision so a new deploy replaces the
 * precached offline page.
 */
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute(
  {
    swSrc: 'src/app/sw.ts',
    useNativeEsbuild: true,
    additionalPrecacheEntries: [{ url: OFFLINE_PATH, revision: randomUUID() }],
  },
);
