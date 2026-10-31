'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { type ReactNode } from 'react';

export const THEME_STORAGE_KEY = 'pawmap-theme';

/**
 * Puts `class="dark"` on <html> when the dark theme is active: the system preference by
 * default, or the user's explicit choice (saved in localStorage). An inline script applies it
 * before the first paint, so there is no light flash on a dark device.
 */
export function ThemeProvider({ children }: { readonly children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey={THEME_STORAGE_KEY}
    >
      {children}
    </NextThemesProvider>
  );
}
