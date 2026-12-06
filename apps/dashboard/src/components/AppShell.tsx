'use client';

import type { ReactNode } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import type { PublicUser } from '@togethertrack/shared-types';
import { bffClient } from '@/lib/bffClient';

export interface AppShellProps {
  user: PublicUser;
  children: ReactNode;
}

export function AppShell({ user, children }: AppShellProps) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await bffClient.logout();
    } finally {
      router.push('/login');
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/devices"
              className="flex items-center gap-2 font-semibold tracking-tight text-teal-800"
            >
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              <span>TogetherTrack</span>
            </Link>
            <nav aria-label="Primary navigation" className="flex items-center gap-4 text-sm">
              <Link
                href="/devices"
                className="flex items-center gap-1.5 font-medium text-slate-700 hover:text-teal-700"
              >
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                <span>Devices</span>
              </Link>
              <Link href="/pairing" className="font-medium text-slate-700 hover:text-teal-700">
                Pair Device
              </Link>
              <Link href="/account" className="font-medium text-slate-700 hover:text-teal-700">
                Account &amp; Privacy
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3 text-sm">
            <div className="hidden text-right sm:block">
              <p className="font-medium text-slate-800">{user.email}</p>
              <p className="text-xs text-slate-500">Roles: {user.roles.join(', ')}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{loggingOut ? 'Signing out…' : 'Sign out'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
