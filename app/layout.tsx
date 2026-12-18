import type { Metadata, Viewport } from 'next';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import Providers from './providers';

export const metadata: Metadata = {
  title: 'Mela Transit — Addis Ababa Route Finder',
  description:
    'Find minibus, bus and light rail routes by landmark in Addis Ababa. Bilingual, offline-ready, and crowdsourced.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1d4ed8',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
