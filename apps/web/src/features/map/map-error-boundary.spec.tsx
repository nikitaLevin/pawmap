import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MapErrorBoundary } from './map-error-boundary';

const failure = { active: true };

function FlakyMap() {
  if (failure.active) {
    throw new Error('Failed to initialize WebGL');
  }
  return <p>the map</p>;
}

afterEach(() => {
  failure.active = true;
  vi.restoreAllMocks();
});

describe('MapErrorBoundary', () => {
  it('renders the map when nothing fails', () => {
    failure.active = false;

    render(
      <MapErrorBoundary>
        <FlakyMap />
      </MapErrorBoundary>,
    );

    expect(screen.getByText('the map')).toBeInTheDocument();
  });

  it('explains that the map failed instead of leaving the screen blank', () => {
    // React reports caught render errors on the console; keep the test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <MapErrorBoundary>
        <FlakyMap />
      </MapErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent("The map couldn't load");
  });

  it('reloads on request, since a failed map chunk stays failed until the page reloads', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onRetry = vi.fn();
    render(
      <MapErrorBoundary onRetry={onRetry}>
        <FlakyMap />
      </MapErrorBoundary>,
    );

    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });
});
