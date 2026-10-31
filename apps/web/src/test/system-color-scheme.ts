import { vi } from 'vitest';

/** jsdom has no matchMedia; next-themes and sonner read it for the system colour scheme. */
export function stubSystemColorScheme(scheme: 'light' | 'dark'): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: scheme === 'dark' && query.includes('dark'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}
