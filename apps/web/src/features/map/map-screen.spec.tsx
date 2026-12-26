import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEMO_LOCATIONS } from '@/config/map';

import { DEMO_WALKERS } from './demo-walkers';
import { saveLastPosition } from './last-position';
import { MapScreen } from './map-screen';
import { LOCATE_GIVE_UP_MS } from './use-map-center';
import { type WalkMapProps } from './walk-map';

const search = { value: new URLSearchParams() };
vi.mock('next/navigation', () => ({ useSearchParams: () => search.value }));

/** MapLibre needs WebGL; the fake renders the same markers and records what it was given. */
const mapProps = vi.hoisted(() => ({ last: undefined as WalkMapProps | undefined }));
vi.mock('./walk-map', async () => {
  const { WalkerMarkerButton, YouMarker } = await import('./map-markers');
  return {
    WalkMap: (props: WalkMapProps) => {
      mapProps.last = props;
      return (
        <div data-testid="map">
          {props.you === null ? null : <YouMarker />}
          {props.walkers.map(({ walker }) => (
            <WalkerMarkerButton key={walker.id} walker={walker} onSelect={props.onSelect} />
          ))}
        </div>
      );
    },
  };
});

type Failure = (error: GeolocationPositionError) => void;

function stubDeniedGeolocation(): void {
  Object.defineProperty(navigator, 'geolocation', {
    value: {
      getCurrentPosition: (_: unknown, failure: Failure) => {
        failure({ code: 1 } as GeolocationPositionError);
      },
    },
    configurable: true,
  });
}

beforeEach(() => {
  search.value = new URLSearchParams();
  mapProps.last = undefined;
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'geolocation');
  localStorage.clear();
  vi.useRealTimers();
});

const MARKER_NAMES = DEMO_WALKERS.map(({ dog }) => `${dog.name}, ${dog.breed}`);

/** Every demo walker has its own marker button, named after the dog. */
async function expectAllMarkers(): Promise<void> {
  for (const name of MARKER_NAMES) {
    expect(await screen.findByRole('button', { name })).toBeInTheDocument();
  }
}

function stubGeolocation(getCurrentPosition: Geolocation['getCurrentPosition']): void {
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition },
    configurable: true,
  });
}

describe('MapScreen', () => {
  it('in demo mode centres on Munich and shows every demo walker', async () => {
    search.value = new URLSearchParams('demo=munich');

    render(<MapScreen />);

    await expectAllMarkers();
    expect(screen.getByRole('img', { name: 'You' })).toBeInTheDocument();
    expect(mapProps.last?.center).toEqual(DEMO_LOCATIONS.munich);
  });

  it('labels the walkers as demo data', async () => {
    search.value = new URLSearchParams('demo=munich');

    render(<MapScreen />);

    expect(await screen.findByText('Preview · demo data')).toBeVisible();
  });

  it('opens the dog card when a marker is tapped', async () => {
    search.value = new URLSearchParams('demo=munich');
    render(<MapScreen />);

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Biscuit, Beagle' }));

    const sheet = screen.getByRole('dialog', { name: 'Biscuit' });
    expect(within(sheet).getByRole('button', { name: 'Say hi' })).toBeDisabled();
  });

  it('closes the dog card and returns to the map', async () => {
    search.value = new URLSearchParams('demo=munich');
    render(<MapScreen />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Luna, Border Collie' }));

    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('explains the fallback and hides "you" when location is denied', async () => {
    stubDeniedGeolocation();

    await act(async () => {
      render(<MapScreen />);
      await Promise.resolve();
    });

    expect(await screen.findByRole('status')).toHaveTextContent(/location.*off.*Munich/i);
    expect(screen.queryByRole('img', { name: 'You' })).not.toBeInTheDocument();
    await expectAllMarkers();
  });

  it('shows the map at once while locating, with the pill and no fallback button', () => {
    stubGeolocation(vi.fn());

    render(<MapScreen />);

    expect(screen.getByTestId('map')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Finding your location…');
    expect(screen.queryByRole('button', { name: 'Show Munich instead' })).not.toBeInTheDocument();
  });

  it('opens on the last saved position while locating', () => {
    saveLastPosition({ latitude: 48.21, longitude: 16.37 });
    stubGeolocation(vi.fn());

    render(<MapScreen />);

    expect(mapProps.last).toMatchObject({
      center: { latitude: 48.21, longitude: 16.37 },
      you: null,
    });
  });

  it('offers the fallback only once locating has taken too long', () => {
    vi.useFakeTimers();
    stubGeolocation(vi.fn());
    render(<MapScreen />);

    act(() => {
      vi.advanceTimersByTime(LOCATE_GIVE_UP_MS);
    });

    expect(screen.getByRole('button', { name: 'Show Munich instead' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Finding your location…');
  });

  it('centres on the browser position and passes it to the map as "you"', async () => {
    stubGeolocation((success) => {
      success({ coords: { latitude: 52.52, longitude: 13.405 } } as GeolocationPosition);
    });

    render(<MapScreen />);

    expect(await screen.findByRole('img', { name: 'You' })).toBeInTheDocument();
    const berlin = { latitude: 52.52, longitude: 13.405 };
    expect(mapProps.last).toMatchObject({ center: berlin, you: berlin });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('lets the owner stop waiting and announces the change in the same live region', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubGeolocation(vi.fn());
    render(<MapScreen />);
    const status = screen.getByRole('status');
    act(() => {
      vi.advanceTimersByTime(LOCATE_GIVE_UP_MS);
    });

    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) })
      .click(screen.getByRole('button', { name: 'Show Munich instead' }));

    // One persistent region, so screen readers announce the new text.
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('the map shows Munich');
    expect(mapProps.last?.center).toEqual(DEMO_LOCATIONS.munich);
    await expectAllMarkers();
  });

  it('starts over when ?demo= changes: the sheet closes and the location is asked for', async () => {
    search.value = new URLSearchParams('demo=munich');
    const { rerender } = render(<MapScreen />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Biscuit, Beagle' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    stubGeolocation(vi.fn());

    search.value = new URLSearchParams();
    rerender(<MapScreen />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Finding your location…');
  });

  it('links back to home', () => {
    search.value = new URLSearchParams('demo=munich');

    render(<MapScreen />);

    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/home');
  });
});
