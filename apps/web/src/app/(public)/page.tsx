import { PawPrint } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/shared/ui/button';

/** Landing page: a Server Component, like everything in `(public)` (PLAN §7). */
export default function HomePage() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-6 p-6">
      <PawPrint aria-hidden className="size-12 text-primary" />
      <h1 className="text-4xl font-bold">pawmap</h1>
      <p className="text-lg text-muted-foreground">
        Turn on walk mode to find other dog owners nearby, so the dogs can play together.
      </p>
      <div className="grid gap-3">
        <Button asChild size="lg">
          <Link href="/register">Create an account</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/login">Log in</Link>
        </Button>
      </div>
    </main>
  );
}
