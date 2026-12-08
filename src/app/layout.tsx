import type { Metadata, Viewport } from 'next';

import { Assistant } from '@/components/assistant';
import Script from 'next/script';

import { Splash } from '@/components/splash';
import { THEME_SCRIPT } from '@/lib/theme';
import { TabBar } from '@/components/tab-bar';
import { ensureIndexed } from '@/server/index-diary';

import './globals.css';

export const metadata: Metadata = {
  title: 'Nyabagam',
  description: 'A private diary that answers questions about itself.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Both, so the browser paints its own chrome to match instead of flashing
  // white around a dark page.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0d10' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The diary on disk is the truth, so the index is brought up to date before
  // anything renders from it. Runs once per server start, not per request, and
  // it is what makes `.data/` safe to delete at any time.
  await ensureIndexed();

  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {/*
          Sets the theme on <html> before anything is painted.

          The server cannot know what this browser remembered, so without this
          a dark page is drawn light and then repainted - the flash every
          themed site has to answer for. `beforeInteractive` is the strategy
          built for exactly this: injected into the initial HTML and run ahead
          of any Next.js code. A bare <script> tag works too, but React warns
          about it, and a warning nobody can act on is noise in the log.

          `suppressHydrationWarning` on <html> is because this script is
          expected to have changed the attribute React is about to check.
        */}
        <Script id="theme" strategy="beforeInteractive">
          {THEME_SCRIPT}
        </Script>

        <Splash />
        {/* Nobody should have to tab through five nav links on every page to
            reach what they came for. */}
        <a href="#main" className="skip">
          Skip to content
        </a>
        <TabBar />
        <main id="main" className="shell">
          {children}
        </main>

        {/* The diary, reachable from every screen. It takes itself off the
            asking and writing pages, where it would be in the way. */}
        <Assistant />
      </body>
    </html>
  );
}
