import { type Metadata } from 'next';
import { Suspense } from 'react';

import { MapScreen } from '@/features/map/map-screen';

export const metadata: Metadata = { title: 'Map' };

/** `MapScreen` reads `?demo=`, which is known in the browser only; Suspense keeps the shell prerendered. */
export default function MapPage() {
  return (
    <Suspense>
      <MapScreen />
    </Suspense>
  );
}
