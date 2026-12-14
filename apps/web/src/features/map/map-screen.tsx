'use client';

import { ArrowLeft } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';

import { type MapLocation, parseDemoLocation } from '@/config/map';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

import { DEMO_WALKERS, type DemoWalker, placeWalkers } from './demo-walkers';
import { MapErrorBoundary } from './map-error-boundary';
import { PREVIEW_LABEL } from './preview-label';
import { type LocationProblem, type MapCenter, useMapCenter } from './use-map-center';
import { WalkerSheet } from './walker-sheet';

/** MapLibre needs `window` and WebGL, so it loads in the browser only (PLAN §7). */
const WalkMap = dynamic(() => import('./walk-map').then((module) => module.WalkMap), {
  ssr: false,
  loading: () => <Skeleton aria-label="Loading the map" className="size-full rounded-none" />,
});

/** The map preview (step 6a). `?demo=munich` opens on Munich without asking for a location. */
export function MapScreen() {
  const demo = parseDemoLocation(useSearchParams().get('demo'));
  // A new `?demo=` value starts over, so the location state never mixes two modes.
  return <MapView key={demo?.label ?? 'live'} demo={demo} />;
}

function MapView({ demo }: { readonly demo: MapLocation | null }) {
  const [location, skipLocating] = useMapCenter(demo);
  const walkers = useMemo(() => placeWalkers(location.center, DEMO_WALKERS), [location.center]);
  const [selected, setSelected] = useState<DemoWalker | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const select = (walker: DemoWalker): void => {
    setSelected(walker);
    setSheetOpen(true);
  };

  return (
    <main className="relative h-full overflow-hidden bg-muted">
      {location.status === 'locating' ? (
        <Locating onSkip={skipLocating} />
      ) : (
        <MapErrorBoundary>
          <WalkMap
            center={location.center}
            you={location.you}
            walkers={walkers}
            onSelect={select}
          />
        </MapErrorBoundary>
      )}
      <TopBar walkerCount={walkers.length} message={statusMessage(location)} />
      <WalkerSheet walker={selected} open={sheetOpen} onOpenChange={setSheetOpen} />
    </main>
  );
}

/** While the browser decides; an ignored permission prompt never answers, so offer a way out. */
function Locating({ onSkip }: { readonly onSkip: () => void }) {
  return (
    <div className="grid size-full place-items-center p-6">
      <Button variant="outline" onClick={onSkip}>
        Show Munich instead
      </Button>
    </div>
  );
}

const PROBLEM_MESSAGES: Readonly<Record<LocationProblem, string>> = {
  denied: 'Location is off for pawmap, so the map shows Munich.',
  unavailable: 'Your location is off or not found right now, so the map shows Munich.',
  unsupported: 'This browser has location off or cannot share it, so the map shows Munich.',
  skipped: 'Without your location, the map shows Munich.',
};

/** The text of the screen's one live region; empty when there is nothing to say. */
function statusMessage(location: MapCenter): string {
  if (location.status === 'locating') {
    return 'Finding your location…';
  }
  return location.status === 'unavailable' ? PROBLEM_MESSAGES[location.reason] : '';
}

interface TopBarProps {
  readonly walkerCount: number;
  readonly message: string;
}

function TopBar({ walkerCount, message }: TopBarProps) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-10 grid gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="mx-auto flex w-full max-w-lg items-center gap-2">
        <Button
          asChild
          variant="outline"
          size="icon"
          className="pointer-events-auto rounded-full shadow-md"
        >
          <Link href="/home" aria-label="Back to home">
            <ArrowLeft aria-hidden />
          </Link>
        </Button>
        <div className="pointer-events-auto flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-full border bg-card py-1 pr-2 pl-4 shadow-md">
          <h1 className="truncate font-bold">{walkerCount} dogs out walking</h1>
          <Badge>{PREVIEW_LABEL}</Badge>
        </div>
      </div>
      {/* Always mounted: screen readers announce changes to a live region, not new ones. */}
      <p
        role="status"
        className="pointer-events-auto mx-auto w-full max-w-lg rounded-lg border bg-card px-4 py-2 text-sm shadow-md empty:hidden"
      >
        {message}
      </p>
    </div>
  );
}
