'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, Download, History, KeyRound, ShieldAlert, Trash2, Users } from 'lucide-react';
import type {
  ConsentEventRecord,
  DeviceShareSummary,
  DeviceSummary,
  PairingCodeResponse,
  ShareScope,
} from '@togethertrack/shared-types';
import { RETENTION_BOUNDS, RETENTION_DEFAULTS, SHARE_SCOPES } from '@togethertrack/shared-types';
import { BffClientError, bffClient } from '@/lib/bffClient';
import { triggerJsonDownload } from '@/lib/downloadJson';
import { formatTimestampWithZone } from '@/lib/freshness';
import { ConfirmDialog, StateNotice } from './StatusPrimitives';

type OwnerConfirmState =
  | { kind: 'unlink_device' }
  | { kind: 'delete_all_data' }
  | { kind: 'revoke_share'; shareId: string; label: string }
  | { kind: 'viewer_self_unlink'; shareId: string }
  | null;

function resolveConfirmCopy(state: OwnerConfirmState): {
  title: string;
  description: string;
  confirmLabel: string;
} {
  if (!state) {
    return { title: '', description: '', confirmLabel: 'Confirm' };
  }
  switch (state.kind) {
    case 'unlink_device':
      return {
        title: 'Unlink this Android device?',
        description:
          'All active and pending shares will be revoked immediately, and unused pairing codes will be invalidated.',
        confirmLabel: 'Unlink device',
      };
    case 'delete_all_data':
      return {
        title: 'Delete all stored screen-time and location data?',
        description:
          'All retained daily usage summaries and location points for this device will be permanently erased. Your device remains paired unless you unlink it separately.',
        confirmLabel: 'Delete all device data',
      };
    case 'revoke_share':
      return {
        title: `Revoke access for ${state.label}?`,
        description:
          'The viewer will immediately lose access to shared activity and location views.',
        confirmLabel: 'Revoke access',
      };
    case 'viewer_self_unlink':
      return {
        title: 'Unlink from device?',
        description:
          'You will immediately lose access to this device and must enter a new owner-confirmed pairing code to reconnect later.',
        confirmLabel: 'Unlink now',
      };
  }
}

export interface DeviceSettingsPanelProps {
  initialDevice: DeviceSummary;
  initialShares: DeviceShareSummary[];
  initialEvents: ConsentEventRecord[];
}

export function DeviceSettingsPanel({
  initialDevice,
  initialShares,
  initialEvents,
}: DeviceSettingsPanelProps) {
  const router = useRouter();
  const [device, setDevice] = useState(initialDevice);
  const [shares, setShares] = useState(initialShares);
  const [pairingCode, setPairingCode] = useState<PairingCodeResponse | null>(null);
  const [usageRetentionInput, setUsageRetentionInput] = useState<string>(() =>
    String(initialDevice.usageRetentionDays ?? RETENTION_DEFAULTS.usageDays),
  );
  const [locationRetentionInput, setLocationRetentionInput] = useState<string>(() =>
    String(initialDevice.locationRetentionDays ?? RETENTION_DEFAULTS.locationDays),
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [shareDraftScopes, setShareDraftScopes] = useState<Record<string, ShareScope[]>>(() =>
    Object.fromEntries(initialShares.map((s) => [s.id, [...s.scopes]])),
  );

  const [confirmState, setConfirmState] = useState<OwnerConfirmState>(null);
  const confirmCopy = resolveConfirmCopy(confirmState);

  const isOwner = device.accessRole === 'owner';

  async function handleToggleDeviceFlag(patch: {
    sharingPaused?: boolean;
    enabledScopes?: ShareScope[];
  }) {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const updated = await bffClient.updateDevice(device.id, patch);
      setDevice(updated);
      setStatusMessage('Device consent settings updated.');
      router.refresh();
    } catch (err) {
      setErrorMessage(err instanceof BffClientError ? err.message : 'Unable to update device.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGeneratePairingCode() {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const code = await bffClient.createPairingCode(device.id);
      setPairingCode(code);
    } catch (err) {
      setErrorMessage(
        err instanceof BffClientError ? err.message : 'Unable to create pairing code.',
      );
    } finally {
      setBusy(false);
    }
  }

  function toggleShareScope(shareId: string, scope: ShareScope) {
    setShareDraftScopes((prev) => {
      const current = prev[shareId] ?? [];
      const next = current.includes(scope)
        ? current.filter((s) => s !== scope)
        : [...current, scope];
      return { ...prev, [shareId]: next };
    });
  }

  async function handleConfirmOrUpdateShare(share: DeviceShareSummary) {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const scopes = shareDraftScopes[share.id] ?? [];
      const updated = await bffClient.updateDeviceShare(device.id, share.id, {
        ...(share.status === 'pending' ? { status: 'active' as const } : {}),
        scopes,
      });
      setShares((prev) => prev.map((item) => (item.id === share.id ? updated : item)));
      setStatusMessage(
        share.status === 'pending'
          ? 'Viewer pairing confirmed with selected scopes.'
          : 'Viewer scopes updated.',
      );
      router.refresh();
    } catch (err) {
      setErrorMessage(err instanceof BffClientError ? err.message : 'Unable to update share.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveRetention(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const parsedUsageDays = Number(usageRetentionInput);
    const parsedLocationDays = Number(locationRetentionInput);
    if (
      !Number.isInteger(parsedUsageDays) ||
      parsedUsageDays < RETENTION_BOUNDS.usageMinDays ||
      parsedUsageDays > RETENTION_BOUNDS.usageMaxDays
    ) {
      setErrorMessage(
        `Usage retention must be between ${RETENTION_BOUNDS.usageMinDays} and ${RETENTION_BOUNDS.usageMaxDays} days.`,
      );
      return;
    }
    if (
      !Number.isInteger(parsedLocationDays) ||
      parsedLocationDays < RETENTION_BOUNDS.locationMinDays ||
      parsedLocationDays > RETENTION_BOUNDS.locationMaxDays
    ) {
      setErrorMessage(
        `Location retention must be between ${RETENTION_BOUNDS.locationMinDays} and ${RETENTION_BOUNDS.locationMaxDays} days.`,
      );
      return;
    }

    setBusy(true);
    try {
      const updated = await bffClient.updateDevice(device.id, {
        usageRetentionDays: parsedUsageDays,
        locationRetentionDays: parsedLocationDays,
      });
      setDevice(updated);
      setUsageRetentionInput(String(updated.usageRetentionDays ?? parsedUsageDays));
      setLocationRetentionInput(String(updated.locationRetentionDays ?? parsedLocationDays));
      setStatusMessage(
        `Retention updated (${parsedUsageDays}d usage, ${parsedLocationDays}d location). Expired records were purged.`,
      );
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof BffClientError ? err.message : 'Unable to save retention settings.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleExportDeviceData() {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const bundle = await bffClient.exportDeviceData(device.id);
      triggerJsonDownload(`togethertrack-device-${device.id}.json`, bundle);
      setStatusMessage('Device data export downloaded as JSON.');
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof BffClientError ? err.message : 'Unable to export device data.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function executeConfirmedAction() {
    if (!confirmState) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      if (confirmState.kind === 'unlink_device') {
        await bffClient.unlinkDevice(device.id);
        setConfirmState(null);
        router.push('/devices');
        router.refresh();
        return;
      }

      if (confirmState.kind === 'delete_all_data') {
        const res = await bffClient.deleteDeviceData(device.id);
        setConfirmState(null);
        setStatusMessage(
          `Deleted ${res.usageDeletedCount} usage summaries and ${res.locationDeletedCount} location points.`,
        );
        router.refresh();
        return;
      }

      if (confirmState.kind === 'viewer_self_unlink') {
        await bffClient.revokeDeviceShare(device.id, confirmState.shareId);
        setConfirmState(null);
        router.push('/devices');
        router.refresh();
        return;
      }

      const revoked = await bffClient.revokeDeviceShare(device.id, confirmState.shareId);
      setShares((prev) => prev.map((s) => (s.id === revoked.id ? revoked : s)));
      setConfirmState(null);
      setStatusMessage('Viewer access revoked immediately.');
      router.refresh();
    } catch (err) {
      setErrorMessage(err instanceof BffClientError ? err.message : 'Action failed.');
      setConfirmState(null);
    } finally {
      setBusy(false);
    }
  }

  if (!isOwner) {
    const shareId = device.viewerShare?.shareId;
    return (
      <div className="space-y-5">
        {errorMessage && (
          <StateNotice variant="error" title="Action failed" description={errorMessage} />
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Viewer Access & Controls</h2>
          <p className="text-sm text-slate-600">
            Granted scopes:{' '}
            <strong>
              {(device.viewerShare?.scopes ?? []).length > 0
                ? device.viewerShare?.scopes.join(', ')
                : 'None'}
            </strong>
            . Only the device owner can enable, pause, or expand sharing scopes.
          </p>

          {shareId && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmState({ kind: 'viewer_self_unlink', shareId })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-100"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Unlink myself from this device</span>
            </button>
          )}
        </section>

        <ConfirmDialog
          open={confirmState !== null}
          title="Unlink from device?"
          description="You will immediately lose access to this device and must enter a new owner-confirmed pairing code to reconnect later."
          confirmLabel="Unlink now"
          pending={busy}
          onConfirm={() => void executeConfirmedAction()}
          onCancel={() => setConfirmState(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {statusMessage && <StateNotice variant="info" title="Updated" description={statusMessage} />}
      {errorMessage && <StateNotice variant="error" title="Error" description={errorMessage} />}

      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Device Sharing Consent Controls</h2>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={device.sharingPaused}
              disabled={busy}
              onChange={(e) => void handleToggleDeviceFlag({ sharingPaused: e.target.checked })}
              className="h-4 w-4 accent-teal-700"
            />
            <span>Pause all sharing from this device</span>
          </label>

          {SHARE_SCOPES.map((scope) => {
            const enabled = device.enabledScopes.includes(scope);
            return (
              <label key={scope} className="flex items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={enabled}
                  disabled={busy}
                  onChange={() => {
                    const next = enabled
                      ? device.enabledScopes.filter((s) => s !== scope)
                      : [...device.enabledScopes, scope];
                    void handleToggleDeviceFlag({ enabledScopes: next });
                  }}
                  className="h-4 w-4 accent-teal-700"
                />
                <span>
                  Enable {scope === 'usage' ? 'screen-time summaries' : 'location sharing'}
                </span>
              </label>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">Pair a New Viewer</h2>
        </div>
        <p className="text-sm text-slate-600">
          Pairing codes are single-use and expire automatically. After the viewer submits the code,
          confirm their scopes below before data is shared.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGeneratePairingCode()}
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          Generate pairing code
        </button>

        {pairingCode && (
          <div className="rounded-lg border border-teal-200 bg-teal-50 p-4 text-sm">
            <p className="font-semibold text-teal-950">
              One-time pairing code:{' '}
              <span className="font-mono text-base tracking-wider">{pairingCode.pairingCode}</span>
            </p>
            <p className="mt-1 text-xs text-teal-900">
              Expires: {formatTimestampWithZone(pairingCode.expiresAt)}
            </p>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">Authorized & Pending Viewers</h2>
        </div>

        {shares.length === 0 ? (
          <p className="text-sm text-slate-600">No viewers paired with this device yet.</p>
        ) : (
          <div className="space-y-3">
            {shares.map((share) => {
              const draft = shareDraftScopes[share.id] ?? [];
              return (
                <div
                  key={share.id}
                  className="rounded-lg border border-slate-200 p-4 text-sm space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {share.viewerEmail ?? share.viewerUserId}
                      </p>
                      <p className="text-xs text-slate-500">
                        Status: <strong>{share.status}</strong> · Requested:{' '}
                        {formatTimestampWithZone(share.requestedAt)}
                      </p>
                    </div>
                    {share.status !== 'revoked' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setConfirmState({
                            kind: 'revoke_share',
                            shareId: share.id,
                            label: share.viewerEmail ?? share.viewerUserId,
                          })
                        }
                        className="rounded-lg border border-red-300 bg-red-50 px-3 py-1 text-xs font-semibold text-red-800 hover:bg-red-100"
                      >
                        Revoke viewer
                      </button>
                    )}
                  </div>

                  {share.status !== 'revoked' && (
                    <div className="flex flex-wrap items-center gap-4">
                      {SHARE_SCOPES.map((scope) => (
                        <label key={scope} className="flex items-center gap-1.5 text-xs">
                          <input
                            type="checkbox"
                            checked={draft.includes(scope)}
                            onChange={() => toggleShareScope(share.id, scope)}
                            className="h-4 w-4 accent-teal-700"
                          />
                          <span>{scope === 'usage' ? 'Screen Time' : 'Location'}</span>
                        </label>
                      ))}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleConfirmOrUpdateShare(share)}
                        className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        {share.status === 'pending' ? 'Confirm & Activate' : 'Save scopes'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">Consent Audit Log</h2>
        </div>

        {initialEvents.length === 0 ? (
          <p className="text-sm text-slate-600">No consent changes recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {initialEvents.map((evt) => (
              <li key={evt.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium text-slate-800">
                  {evt.eventType} (scopes: {evt.scopes.length > 0 ? evt.scopes.join(', ') : 'none'})
                </span>
                <span className="text-slate-500">{formatTimestampWithZone(evt.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">
            Data Retention, Export &amp; Deletion
          </h2>
        </div>
        <p className="text-sm text-slate-600">
          Shortening retention immediately removes older stored summaries or coordinates and updates
          auto-expiration timestamps.
        </p>

        <form
          onSubmit={(e) => void handleSaveRetention(e)}
          className="grid gap-4 sm:grid-cols-3 sm:items-end"
        >
          <div>
            <label
              htmlFor="usage-retention-days"
              className="block text-xs font-medium text-slate-700"
            >
              Usage summary retention (1–{RETENTION_BOUNDS.usageMaxDays} days)
            </label>
            <input
              id="usage-retention-days"
              type="number"
              min={RETENTION_BOUNDS.usageMinDays}
              max={RETENTION_BOUNDS.usageMaxDays}
              value={usageRetentionInput}
              onChange={(e) => setUsageRetentionInput(e.target.value)}
              disabled={busy}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="location-retention-days"
              className="block text-xs font-medium text-slate-700"
            >
              Location history retention (1–{RETENTION_BOUNDS.locationMaxDays} days)
            </label>
            <input
              id="location-retention-days"
              type="number"
              min={RETENTION_BOUNDS.locationMinDays}
              max={RETENTION_BOUNDS.locationMaxDays}
              value={locationRetentionInput}
              onChange={(e) => setLocationRetentionInput(e.target.value)}
              disabled={busy}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Save retention settings
          </button>
        </form>

        <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportDeviceData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>Export device data (JSON)</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmState({ kind: 'delete_all_data' })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete all stored device data</span>
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-red-200 bg-red-50/60 p-5 space-y-3">
        <div className="flex items-center gap-2 text-red-900">
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-base font-semibold">Unlink Device</h2>
        </div>
        <p className="text-sm text-red-900/90">
          Unlinking immediately revokes all paired viewers and blocks future data uploads.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmState({ kind: 'unlink_device' })}
          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          <span>Unlink device</span>
        </button>
      </section>

      <ConfirmDialog
        open={confirmState !== null}
        title={confirmCopy.title}
        description={confirmCopy.description}
        confirmLabel={confirmCopy.confirmLabel}
        pending={busy}
        onConfirm={() => void executeConfirmedAction()}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
