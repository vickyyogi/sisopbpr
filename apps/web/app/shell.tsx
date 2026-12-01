'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useSession } from './session';
import { SessionControls } from './session-controls';

const navigation = [
  { href: '/', label: 'Ringkasan' },
  { href: '/foundation-records', label: 'Data Sintetis', permission: 'foundation:synthetic_records:read' },
  { href: '/audit-events', label: 'Audit', permission: 'audit:events:read' },
];

export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const pathname = usePathname();
  const capabilities = session.status === 'signed-in' ? session.capabilities : [];
  const items = navigation.filter((item) => !item.permission || capabilities.includes(item.permission));

  return (
    <div className="app-shell">
      <a className="skip-link" href="#konten">
        Lewati ke konten utama
      </a>
      <header className="app-header">
        <p className="app-brand">BPR-IMS</p>
        <SessionControls />
      </header>
      <nav className="app-nav" aria-label="Navigasi utama">
        <ul>
          {items.map((item) => (
            <li key={item.href}>
              <Link href={item.href} aria-current={pathname === item.href ? 'page' : undefined}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <main id="konten">{children}</main>
    </div>
  );
}
