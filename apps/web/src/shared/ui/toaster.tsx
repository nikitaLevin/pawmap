'use client';

import { useTheme } from 'next-themes';
import { type ComponentProps, type CSSProperties } from 'react';
import { Toaster as Sonner } from 'sonner';

export { toast } from 'sonner';

/** Sonner reads these variables for its default toast colours. */
const TOAST_COLOURS = {
  '--normal-bg': 'var(--popover)',
  '--normal-text': 'var(--popover-foreground)',
  '--normal-border': 'var(--border)',
} as CSSProperties;

/** Mounted once in the root layout; call `toast(…)` anywhere to show a message. */
export function Toaster(props: ComponentProps<typeof Sonner>) {
  const { theme } = useTheme();
  const toasterTheme = theme === 'light' || theme === 'dark' ? theme : 'system';
  return (
    <Sonner
      theme={toasterTheme}
      position="top-center"
      style={TOAST_COLOURS}
      toastOptions={{ className: 'font-sans' }}
      {...props}
    />
  );
}
