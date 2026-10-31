import './globals.css';

import { type Metadata, type Viewport } from 'next';
import { DM_Sans } from 'next/font/google';
import { type ReactNode } from 'react';

import { SerwistProvider } from '@serwist/turbopack/react';

import { AuthProvider } from '@/features/auth/auth-provider';
import { ThemeProvider } from '@/shared/theme/theme-provider';
import { Toaster } from '@/shared/ui/toaster';

// Self-hosted by Next at build time, so the CSP's `font-src 'self'` still holds.
const dmSans = DM_Sans({ subsets: ['latin'], variable: '--font-dm-sans', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'pawmap', template: '%s · pawmap' },
  description: 'Find other dog owners nearby during a walk.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#faf7f4' },
    { media: '(prefers-color-scheme: dark)', color: '#171210' },
  ],
};

interface RootLayoutProps {
  readonly children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    // next-themes sets the `dark` class before React hydrates, so the attribute differs on purpose.
    <html lang="en" className={dmSans.variable} suppressHydrationWarning>
      <body className="min-h-dvh">
        {/* Off in development, so the service worker never serves stale dev builds. */}
        <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === 'development'}>
          <ThemeProvider>
            <AuthProvider>{children}</AuthProvider>
            <Toaster />
          </ThemeProvider>
        </SerwistProvider>
      </body>
    </html>
  );
}
