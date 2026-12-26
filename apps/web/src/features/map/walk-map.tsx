'use client';

import 'maplibre-gl/dist/maplibre-gl.css';

import { setWorkerUrl } from 'maplibre-gl';
import { useTheme } from 'next-themes';
import { useEffect, useRef } from 'react';
import {
  AttributionControl,
  Map as MapLibreMap,
  type MapRef,
  Marker,
  NavigationControl,
} from 'react-map-gl/maplibre';

import { mapStyleUrl } from '@/config/map';

import { type DemoWalker, type PlacedWalker } from './demo-walkers';
import { boundsAround, type LatLng } from './geo';
import { WalkerMarkerButton, YouMarker } from './map-markers';

// MapLibre finds its worker next to its own module, which a bundler moves. This URL makes
// Turbopack emit the worker as a same-origin asset, so the CSP keeps `worker-src 'self'`.
setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);

export interface WalkMapProps {
  readonly center: LatLng;
  readonly you: LatLng | null;
  readonly walkers: readonly PlacedWalker[];
  readonly onSelect: (walker: DemoWalker) => void;
}

/** Room for the top bar above and the attribution below, so no marker hides under them. */
const FIT_PADDING = { top: 112, bottom: 56, left: 48, right: 48 } as const;
const MAX_FIT_ZOOM = 16;
/** How long the camera takes to move to a position that arrived after the map opened. */
const FLY_DURATION_MS = 1_200;

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The MapLibre map: OpenFreeMap tiles in the current theme, the owner and the walkers. */
export function WalkMap({ center, you, walkers, onSelect }: WalkMapProps) {
  const { resolvedTheme } = useTheme();
  const mapRef = useRef<MapRef>(null);
  const bounds = boundsAround([center, ...walkers.map((entry) => entry.position)]);
  const [[west, south], [east, north]] = bounds;
  const isFirstView = useRef(true);

  // The map opens on `initialViewState`; a later centre (a fix, or the default place) moves the
  // camera there, as a jump when the owner asked the system for reduced motion.
  useEffect(() => {
    if (isFirstView.current) {
      isFirstView.current = false;
      return;
    }
    mapRef.current?.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      {
        padding: FIT_PADDING,
        maxZoom: MAX_FIT_ZOOM,
        duration: prefersReducedMotion() ? 0 : FLY_DURATION_MS,
      },
    );
  }, [west, south, east, north]);

  return (
    <MapLibreMap
      ref={mapRef}
      initialViewState={{
        bounds,
        fitBoundsOptions: { padding: FIT_PADDING, maxZoom: MAX_FIT_ZOOM },
      }}
      mapStyle={mapStyleUrl(resolvedTheme)}
      attributionControl={false}
      dragRotate={false}
      touchPitch={false}
      style={{ width: '100%', height: '100%' }}
    >
      {/* The tiles' TileJSON supplies the text: OpenFreeMap, OpenMapTiles, OpenStreetMap. */}
      <AttributionControl position="bottom-right" compact />
      <NavigationControl position="bottom-left" showCompass={false} />
      {you === null ? null : (
        <Marker longitude={you.longitude} latitude={you.latitude} anchor="center">
          <YouMarker />
        </Marker>
      )}
      {walkers.map(({ walker, position }) => (
        <Marker
          key={walker.id}
          longitude={position.longitude}
          latitude={position.latitude}
          anchor="center"
        >
          <WalkerMarkerButton walker={walker} onSelect={onSelect} />
        </Marker>
      ))}
    </MapLibreMap>
  );
}
