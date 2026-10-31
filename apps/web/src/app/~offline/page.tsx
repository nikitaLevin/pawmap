import { WifiOff } from 'lucide-react';
import { type Metadata } from 'next';

export const metadata: Metadata = { title: 'Offline' };

/** Precached by the service worker and shown when a page cannot load offline (PLAN §7). */
export default function OfflinePage() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-6 text-center">
      <WifiOff aria-hidden className="mx-auto size-12 text-muted-foreground" />
      <h1 className="text-2xl font-bold">You are offline</h1>
      <p className="text-muted-foreground">
        pawmap needs a connection to show who is out walking. It will work again as soon as you are
        back online.
      </p>
    </main>
  );
}
