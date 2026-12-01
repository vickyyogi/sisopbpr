import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from './shell';
import { SessionProvider } from './session';
import './globals.css';

export const metadata: Metadata = { title: 'BPR-IMS' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>
        <SessionProvider>
          <AppShell>{children}</AppShell>
        </SessionProvider>
      </body>
    </html>
  );
}
