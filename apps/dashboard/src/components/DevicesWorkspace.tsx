'use client';

import type { FormEvent } from 'react';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { KeyRound, PauseCircle, PlusCircle, Search, Smartphone } from 'lucide-react';
import type { DeviceSummary, ShareScope } from '@togethertrack/shared-types';
import { BffClientError, bffClient } from '@/lib/bffClient';
import { filterDevices } from '@/lib/freshness';
import { BatteryBadge, FreshnessBadge, ScopeBadge, StateNotice } from './StatusPrimitives';

export interface DevicesWorkspaceProps {
  initialDevices: DeviceSummary[];
  canRegisterDevice: boolean;
  canAcceptPairing: boolean;
}

export function DevicesWorkspace({
  initialDevices,
  canRegisterDevice,
  canAcceptPairing,
}: DevicesWorkspaceProps) {
  const router = useRouter();
  const [devices, setDevices] = useState<DeviceSummary[]>(initialDevices);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'owner' | 'viewer'>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | ShareScope>('all');

  const [pairingCode, setPairingCode] = useState('');
  const [pairingFeedback, setPairingFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [pairingPending, setPairingPending] = useState(false);

  const [newDeviceLabel, setNewDeviceLabel] = useState('');
  const [devicePending, setDevicePending] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  const filteredDevices = useMemo(
    () => filterDevices(devices, { query, roleFilter, scopeFilter }),
    [devices, query, roleFilter, scopeFilter],
  );

  async function handleAcceptPairing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPairingFeedback(null);
    setPairingPending(true);
    try {
      const accepted = await bffClient.acceptPairingCode({ code: pairingCode });
      setPairingCode('');
      setPairingFeedback({
        type: 'success',
        message: `Pairing requested for "${accepted.device.deviceLabel}". Waiting for device owner confirmation and scope approval.`,
      });
      router.refresh();
    } catch (err) {
      setPairingFeedback({
        type: 'error',
        message: err instanceof BffClientError ? err.message : 'Unable to accept pairing code.',
      });
    } finally {
      setPairingPending(false);
    }
  }

  async function handleRegisterDevice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeviceError(null);
    setDevicePending(true);
    try {
      const created = await bffClient.registerDevice({
        platform: 'android',
        deviceLabel: newDeviceLabel,
        appVersion: '0.1.0',
      });
      setDevices((prev) => [created, ...prev]);
      setNewDeviceLabel('');
      router.refresh();
    } catch (err) {
      setDeviceError(err instanceof BffClientError ? err.message : 'Failed to register device.');
    } finally {
      setDevicePending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Paired & Owned Devices</h1>
          <p className="mt-1 text-sm text-slate-600">
            Access is enforced on the server and limited to active consented scopes.
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {canAcceptPairing && (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <KeyRound className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <h2>Accept a Pairing Code</h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Enter the single-use code shown by the Android device owner. Data remains hidden until
              the owner confirms your request.
            </p>
            <form onSubmit={(e) => void handleAcceptPairing(e)} className="mt-3 flex gap-2">
              <label htmlFor="pairing-code-input" className="sr-only">
                Pairing code
              </label>
              <input
                id="pairing-code-input"
                type="text"
                placeholder="e.g. ABCD2-EFGH3"
                value={pairingCode}
                onChange={(e) => setPairingCode(e.target.value)}
                required
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase tracking-wide focus:border-teal-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={pairingPending}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {pairingPending ? 'Submitting…' : 'Accept'}
              </button>
            </form>
            {pairingFeedback && (
              <p
                role={pairingFeedback.type === 'error' ? 'alert' : 'status'}
                className={`mt-2 text-xs font-medium ${
                  pairingFeedback.type === 'error' ? 'text-red-700' : 'text-teal-800'
                }`}
              >
                {pairingFeedback.message}
              </p>
            )}
          </section>
        )}

        {canRegisterDevice && (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <PlusCircle className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <h2>Register an Android Device</h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              New devices start with all sharing categories turned off until explicitly enabled.
            </p>
            <form onSubmit={(e) => void handleRegisterDevice(e)} className="mt-3 flex gap-2">
              <label htmlFor="new-device-label" className="sr-only">
                Device label
              </label>
              <input
                id="new-device-label"
                type="text"
                placeholder="e.g. Pixel 9a"
                value={newDeviceLabel}
                onChange={(e) => setNewDeviceLabel(e.target.value)}
                required
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={devicePending}
                className="rounded-lg border border-slate-300 bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {devicePending ? 'Adding…' : 'Add device'}
              </button>
            </form>
            {deviceError && (
              <p role="alert" className="mt-2 text-xs font-medium text-red-700">
                {deviceError}
              </p>
            )}
          </section>
        )}
      </div>

      <section
        aria-label="Filter devices"
        className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="device-search" className="sr-only">
            Filter devices by name
          </label>
          <input
            id="device-search"
            type="search"
            placeholder="Filter by device name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <span>Role:</span>
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | 'owner' | 'viewer')}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="all">All</option>
            <option value="owner">Owned</option>
            <option value="viewer">Viewer</option>
          </select>
        </label>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <span>Scope:</span>
          <select
            aria-label="Filter by scope"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as 'all' | ShareScope)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="all">All scopes</option>
            <option value="usage">Screen Time</option>
            <option value="location">Location</option>
          </select>
        </label>
      </section>

      {filteredDevices.length === 0 ? (
        <StateNotice
          variant="empty"
          title="No matching devices"
          description={
            devices.length === 0
              ? 'No owned or paired devices yet. Pair with an Android device using an owner pairing code or register a device above.'
              : 'Adjust your search query, role filter, or scope filter to see devices.'
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredDevices.map((device) => {
            const isPendingViewer =
              device.accessRole === 'viewer' && device.viewerShare?.status === 'pending';
            const scopes =
              device.accessRole === 'owner'
                ? device.enabledScopes
                : (device.viewerShare?.scopes ?? []);

            return (
              <article
                key={device.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Smartphone className="h-5 w-5 text-teal-700" aria-hidden="true" />
                      <div>
                        <h3 className="text-base font-semibold text-slate-900">
                          {device.deviceLabel}
                        </h3>
                        <p className="text-xs text-slate-500">Android · App v{device.appVersion}</p>
                      </div>
                    </div>

                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        isPendingViewer
                          ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-300'
                          : device.accessRole === 'owner'
                            ? 'bg-slate-100 text-slate-800'
                            : 'bg-teal-50 text-teal-800'
                      }`}
                    >
                      {device.accessRole === 'owner'
                        ? 'Owner'
                        : isPendingViewer
                          ? 'Pending confirmation'
                          : 'Active viewer'}
                    </span>
                  </div>

                  {device.sharingPaused && (
                    <p className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">
                      <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Sharing paused by device owner</span>
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <ScopeBadge scope="usage" enabled={scopes.includes('usage')} />
                    <ScopeBadge scope="location" enabled={scopes.includes('location')} />
                    {!isPendingViewer && (
                      <BatteryBadge level={device.batteryLevel} charging={device.batteryCharging} />
                    )}
                  </div>

                  <FreshnessBadge timestamp={device.lastSeenAt} />
                </div>

                <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4 text-xs font-semibold">
                  {isPendingViewer ? (
                    <span className="text-amber-800">
                      Waiting for owner to approve scopes before viewing activity.
                    </span>
                  ) : (
                    <>
                      <Link
                        href={`/devices/${device.id}`}
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-white hover:bg-teal-800"
                      >
                        Overview
                      </Link>
                      <Link
                        href={`/devices/${device.id}/usage`}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
                      >
                        Screen Time
                      </Link>
                      <Link
                        href={`/devices/${device.id}/location`}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
                      >
                        Location
                      </Link>
                      <Link
                        href={`/devices/${device.id}/settings`}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
                      >
                        Privacy & Settings
                      </Link>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
