'use client';

import { Component, type ReactNode } from 'react';

import { Button } from '@/shared/ui/button';

interface MapErrorBoundaryProps {
  readonly children: ReactNode;
  /** Defaults to a page reload: a lazily loaded chunk that failed once stays failed until then. */
  readonly onRetry?: () => void;
}

const reloadPage = (): void => {
  window.location.reload();
};

interface MapErrorBoundaryState {
  readonly failed: boolean;
}

/**
 * Catches a map that cannot start: no usable WebGL, or the lazily loaded map chunk failing on a
 * flaky connection. The rest of the screen keeps working, the owner sees what happened instead
 * of a blank page, and can reload to try again. React itself reports the error on the console.
 */
export class MapErrorBoundary extends Component<MapErrorBoundaryProps, MapErrorBoundaryState> {
  override state: MapErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): MapErrorBoundaryState {
    return { failed: true };
  }

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <div role="alert" className="grid size-full place-content-center gap-4 p-6 text-center">
          <p className="max-w-xs font-semibold text-muted-foreground">
            The map couldn&apos;t load. Check your connection; if it keeps failing, this browser may
            not support maps (WebGL).
          </p>
          <Button variant="outline" className="mx-auto" onClick={this.props.onRetry ?? reloadPage}>
            Try again
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
