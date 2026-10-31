import { ImageResponse } from 'next/og';

import { BrandIcon } from '@/shared/ui/brand-icon';

/** iOS ignores the manifest's icons for the home screen and asks for this one. */
const APPLE_ICON_SIZE = 180;

export const size = { width: APPLE_ICON_SIZE, height: APPLE_ICON_SIZE };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(<BrandIcon size={APPLE_ICON_SIZE} />, size);
}
