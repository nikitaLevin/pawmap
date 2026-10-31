import { type MetadataRoute } from 'next';

import { BACKGROUND_COLOR, ICON_SIZES } from '@/config/pwa';

/** Web app manifest: makes pawmap installable to the home screen (PLAN §7). */
export default function manifest(): MetadataRoute.Manifest {
  const largest = ICON_SIZES[ICON_SIZES.length - 1];
  return {
    name: 'pawmap',
    short_name: 'pawmap',
    description: 'Find other dog owners nearby during a walk.',
    start_url: '/home',
    display: 'standalone',
    background_color: BACKGROUND_COLOR,
    theme_color: BACKGROUND_COLOR,
    icons: [
      ...ICON_SIZES.map((size) => ({
        src: `/icon/${String(size)}`,
        sizes: `${String(size)}x${String(size)}`,
        type: 'image/png',
      })),
      // The paw sits well inside the 80 % safe zone, so the same image works when masked.
      {
        src: `/icon/${String(largest)}`,
        sizes: `${String(largest)}x${String(largest)}`,
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
