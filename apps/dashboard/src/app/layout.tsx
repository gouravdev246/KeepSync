import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'TogetherTrack — Consent-Based Activity Dashboard',
  description:
    'Authorized viewer and device-owner dashboard for transparent, consent-based phone activity sharing.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
