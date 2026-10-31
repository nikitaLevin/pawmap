import { ImageResponse } from 'next/og';

import { ICON_SIZES } from '@/config/pwa';
import { BrandIcon } from '@/shared/ui/brand-icon';

/** `/icon/192` and `/icon/512`, rendered once at build time (PLAN §7). */
export function generateImageMetadata() {
  return ICON_SIZES.map((size) => ({
    id: String(size),
    size: { width: size, height: size },
    contentType: 'image/png',
  }));
}

export default async function Icon({ id }: { readonly id: Promise<string | number> }) {
  const size = Number(await id);
  return new ImageResponse(<BrandIcon size={size} />, { width: size, height: size });
}
