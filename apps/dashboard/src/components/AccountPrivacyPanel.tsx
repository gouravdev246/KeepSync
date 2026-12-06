'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, ShieldAlert, Trash2 } from 'lucide-react';
import type { PublicUser } from '@togethertrack/shared-types';
import { BffClientError, bffClient } from '@/lib/bffClient';
import { triggerJsonDownload } from '@/lib/downloadJson';
import { ConfirmDialog, StateNotice } from './StatusPrimitives';

export interface AccountPrivacyPanelProps {
  user: PublicUser;
  ownedDevicesCount: number;
  viewerDevicesCount: number;
}

export function AccountPrivacyPanel({
  user,
  ownedDevicesCount,
  viewerDevicesCount,
}: AccountPrivacyPanelProps) {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleExportAccountData() {
    setExporting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const bundle = await bffClient.exportAccountData();
      const dateTag = new Date().toISOString().slice(0, 10);
      triggerJsonDownload(`togethertrack-account-export-${dateTag}.json`, bundle);
      setStatusMessage('Account data export prepared and downloaded as JSON.');
    } catch (err) {
      setErrorMessage(
        err instanceof BffClientError ? err.message : 'Unable to export account data.',
      );
    } finally {
      setExporting(false);
    }
  }

  function handleOpenDeleteConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    if (!password) {
      setErrorMessage('Enter your current password to confirm account deletion.');
      return;
    }
    setConfirmOpen(true);
  }

  async function executeAccountDeletion() {
    setDeleting(true);
    setErrorMessage(null);
    try {
      await bffClient.deleteAccount({ password });
      setConfirmOpen(false);
      router.push('/login');
      router.refresh();
    } catch (err) {
      setErrorMessage(err instanceof BffClientError ? err.message : 'Unable to delete account.');
      setConfirmOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Account &amp; Privacy Controls</h1>
        <p className="mt-1 text-sm text-slate-600">
          Export your stored data or permanently erase your TogetherTrack account, linked devices,
          and all retained activity history.
        </p>
      </div>

      {statusMessage && <StateNotice variant="info" title="Updated" description={statusMessage} />}
      {errorMessage && (
        <StateNotice variant="error" title="Action failed" description={errorMessage} />
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-sm">
        <h2 className="text-base font-semibold text-slate-900">Account Summary</h2>
        <p className="text-slate-700">
          Signed in as <strong>{user.email}</strong> (roles: {user.roles.join(', ')})
        </p>
        <p className="text-slate-600">
          Owned devices: <strong>{ownedDevicesCount}</strong> · Viewed shared devices:{' '}
          <strong>{viewerDevicesCount}</strong>
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Export Your Data</h2>
        <p className="text-sm text-slate-600">
          Download a JSON archive of your account metadata, owned devices, active viewer shares,
          consent audit logs, and non-expired daily screen-time and location records. Authentication
          tokens and password hashes are never exported.
        </p>
        <button
          type="button"
          disabled={exporting || deleting}
          onClick={() => void handleExportAccountData()}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>{exporting ? 'Preparing JSON export…' : 'Export all my data (JSON)'}</span>
        </button>
      </section>

      <section className="rounded-xl border border-red-200 bg-red-50/70 p-5 space-y-4">
        <div className="flex items-center gap-2 text-red-900">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          <h2 className="text-base font-semibold">Delete Account Permanently</h2>
        </div>
        <p className="text-sm text-red-900/90">
          Deleting your account immediately revokes all active sessions and viewer shares, removes
          all owned devices, and permanently erases your stored screen-time and location history.
          This action cannot be undone.
        </p>

        <form onSubmit={handleOpenDeleteConfirm} className="max-w-md space-y-3">
          <div>
            <label
              htmlFor="delete-account-password"
              className="block text-xs font-semibold text-red-950"
            >
              Confirm current password
            </label>
            <input
              id="delete-account-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={deleting}
              required
              className="mt-1 w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={deleting || exporting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete my account</span>
          </button>
        </form>
      </section>

      <ConfirmDialog
        open={confirmOpen}
        title="Permanently delete your account?"
        description="Your account, all linked devices, viewer shares, consent events, usage summaries, and location points will be permanently erased."
        confirmLabel="Erase account permanently"
        pending={deleting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void executeAccountDeletion()}
      />
    </div>
  );
}
