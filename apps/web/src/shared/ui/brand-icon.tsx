import { BRAND_COLOR } from '@/config/pwa';

/** Share of the icon the paw covers: inside the maskable safe zone (80 %). */
const PAW_SCALE = 0.55;
const PAW_VIEWBOX = 24;

/** The app icon (lucide's paw on the brand colour), for `ImageResponse` at build time. */
export function BrandIcon({ size }: { readonly size: number }) {
  const paw = Math.round(size * PAW_SCALE);
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: BRAND_COLOR,
      }}
    >
      <svg
        width={paw}
        height={paw}
        viewBox={`0 0 ${String(PAW_VIEWBOX)} ${String(PAW_VIEWBOX)}`}
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="11" cy="4" r="2" />
        <circle cx="18" cy="8" r="2" />
        <circle cx="20" cy="16" r="2" />
        <path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" />
      </svg>
    </div>
  );
}
