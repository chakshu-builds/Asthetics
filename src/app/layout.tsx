import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Cormorant_Garamond, Plus_Jakarta_Sans } from 'next/font/google';
import { getPublicSiteUrl } from '@/lib/config/siteUrl';
import './globals.css';

const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-display',
  display: 'swap',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
  display: 'swap',
});

const SITE_URL = getPublicSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'THE ASTHETICS — Coastal Dining Architecture',
    template: '%s | THE ASTHETICS',
  },
  description:
    'Explore THE ASTHETICS coastal dining pavilion in interactive 3D, inspect live sightlines across 36 tables and 144 seats, and reserve your table online.',
  applicationName: 'THE ASTHETICS',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: '/',
    siteName: 'THE ASTHETICS',
    title: 'THE ASTHETICS — Coastal Dining Architecture',
    description:
      'Explore THE ASTHETICS coastal dining pavilion in interactive 3D, inspect live sightlines across 36 tables, and reserve your table.',
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'THE ASTHETICS — Coastal Dining Architecture',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'THE ASTHETICS — Coastal Dining Architecture',
    description:
      'Explore THE ASTHETICS coastal dining pavilion in interactive 3D and reserve your table by sightline.',
    images: ['/opengraph-image'],
  },
  robots: {
    index: true,
    follow: true,
  },
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    shortcut: '/icon.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#101512',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${cormorant.variable} ${jakarta.variable}`}>
      <body>{children}</body>
    </html>
  );
}
