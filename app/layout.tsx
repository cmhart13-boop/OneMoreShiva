import './globals.css'
import './homepage.css'
import './home-refinements.css'
import './overview-home.css'
import '@fontsource-variable/inter'
import './typography.css'
import './player-ui.css'
import './player-functional.css'
import './test-theme.css'
import './auth.css'
import './league-tools.css'
import './call-refinements.css'
import './user-requested-fixes.css'
import './guide-source.css'
import './shiva-batch-queue.css'
import './rebuild.css'
import './approved-reference.css'
import './og-interface.css'
import './home-exact-pass.css'
import './live-hero-components.css'
import './global-auth-gate.css'
import './mobile-home-v2.css'
import './auth-viewport.css'
import './key-players-personalization.css'
import './matchup-live-lineup.css'
import './matchup-detail.css'
import './playoff-push.css'
import './account-home-state.css'
import './home-news-placement.css'
import './league-analyzer.css'
import './shiva-app.css'
import './shiva-home-flow.css'
import './team-roster.css'
import './history-records.css'
import './preferences.css'
import './football-ui.css'
import './shell-next.css'
import './account-next.css'
import './home-next.css'
import './tools-next.css'
import './lineup-next.css'
import './archive-next.css'
import './playoff-next.css'
import './feedback.css'
import './home-dashboard.css'
import FeedbackProvider from '../components/FeedbackProvider'
import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
  title: 'Shiva IQ',
  description: 'Lineup advice and league insights for all your fantasy football teams.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/shiva-trophy.png',
    apple: '/shiva-trophy.png',
  },
  appleWebApp: {
    capable: true,
    title: 'Shiva',
    statusBarStyle: 'black',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0f1011',
  colorScheme: 'dark',
}

const firstPaintCss = `
  html, body {
    margin: 0 !important;
    min-height: 100% !important;
    background: #0f1011 !important;
    background-color: #0f1011 !important;
    color-scheme: dark !important;
  }
  body {
    min-height: 100vh !important;
    min-height: 100dvh !important;
  }
  .launch-screen {
    position: fixed !important;
    inset: 0 !important;
    z-index: 2147483647 !important;
    background: #0f1011 !important;
    background-color: #0f1011 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
  }
  .launch-screen::before,
  .launch-screen::after {
    content: none !important;
    display: none !important;
  }
  .launch-screen .launch-trophy-wrap {
    position: relative;
    display: grid;
    place-items: center;
  }
  .launch-screen .shiva-wordmark {
    position: absolute;
    bottom: calc(100% + 12px);
    left: 0;
    right: 0;
    font-size: clamp(28px, 8vw, 46px);
  }
  .launch-screen .shiva-wordmark,
  .shiva-header .shiva-brand .shiva-wordmark {
    text-align: center;
    white-space: nowrap;
    font-family: "Inter Variable", Inter, system-ui, sans-serif !important;
    font-weight: 850;
    line-height: 1;
    letter-spacing: .035em;
    color: #ffffff;
  }
  .shiva-wordmark > span { color: #488CFF; }
  @media (max-height: 500px) {
    .launch-screen .shiva-wordmark { bottom: calc(100% + 4px); font-size: 20px; }
    .launch-screen .launch-trophy-wrap { max-height: 72dvh; }
    .launch-screen .launch-trophy-wrap img { max-height: 72dvh !important; }
  }
  .launch-screen img {
    display: block !important;
    width: min(97.5vw, 488px) !important;
    max-height: 82dvh !important;
    object-fit: contain !important;
    margin: 0 !important;
    background: transparent !important;
    border: 0 !important;
    box-shadow: none !important;
  }
`

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning style={{ background: '#0f1011', backgroundColor: '#0f1011', colorScheme: 'dark' }}>
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black" />
        <meta name="theme-color" content="#0f1011" />
        <script dangerouslySetInnerHTML={{ __html: `
          try {
            if (localStorage.getItem('shiva-density') === 'comfortable') document.documentElement.dataset.density = 'comfortable';
            if (localStorage.getItem('shiva-theme') === 'light') {
              document.documentElement.dataset.theme = 'light';
              document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.content = '#f5f7fa');
            }
          } catch {}
          if (location.pathname === '/') {
            var recovery = new URLSearchParams(location.hash.slice(1));
            if (recovery.get('type') === 'recovery' || recovery.has('error_code') || recovery.has('error_description')) {
              location.replace('/reset-password' + location.hash);
            }
          }
        ` }} />
        <link rel="apple-touch-startup-image" href="/apple-splash.svg" />
        <link rel="preload" as="image" href="/shiva-trophy.png" />
        <link rel="preload" as="image" href="/og-home-hero.jpg" />
        <style dangerouslySetInnerHTML={{ __html: firstPaintCss }} />
      </head>
      <body style={{ margin: 0, minHeight: '100dvh', background: '#0f1011', backgroundColor: '#0f1011', colorScheme: 'dark' }}>
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  )
}
