'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FlaskConical, MapPin, Trash2 } from 'lucide-react';
import type { DeviceSummary, LocationPointRecord } from '@togethertrack/shared-types';
import { BffClientError, bffClient } from '@/lib/bffClient';
import { getDevelopmentLocationFixture } from '@/lib/devFixtures';
import {
  computeFreshnessState,
  formatTimestampWithZone,
  resolveDeviceViewerCapabilities,
} from '@/lib/freshness';
import { LocationHistoryMap } from './LocationHistoryMap';
import { ConfirmDialog, FreshnessBadge, StateNotice } from './StatusPrimitives';

export interface LocationSectionViewProps {
  device: DeviceSummary;
  initialPoints: readonly LocationPointRecord[];
  endpointAvailable: boolean;
  devFixturesAllowed: boolean;
  retentionDays?: number;
}

export function LocationSectionView({
  device,
  initialPoints,
  endpointAvailable,
  devFixturesAllowed,
  retentionDays,
}: LocationSectionViewProps) {
  const router = useRouter();
  const [showDevFixtures, setShowDevFixtures] = useState(false);
  const [livePoints, setLivePoints] = useState<readonly LocationPointRecord[]>(initialPoints);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const capabilities = resolveDeviceViewerCapabilities(device);

  if (!capabilities.canViewLocation) {
    return (
      <StateNotice
        variant="permission_denied"
        title="Location sharing is disabled"
        description={
          capabilities.locationStatusReason ??
          'Location sharing is off by default and has not been enabled for this share.'
        }
      />
    );
  }

  const points =
    showDevFixtures && devFixturesAllowed ? getDevelopmentLocationFixture(device.id) : livePoints;
  const latestPoint = points[points.length - 1] ?? null;
  const freshness = computeFreshnessState(latestPoint?.recordedAt ?? null);

  async function handleDeleteLocationHistory() {
    setDeleting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await bffClient.deleteLocationHistory(device.id);
      setLivePoints([]);
      setConfirmDeleteOpen(false);
      setStatusMessage(
        `Deleted ${res.deletedCount} stored location ${res.deletedCount === 1 ? 'point' : 'points'}.`,
      );
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof BffClientError ? err.message : 'Unable to delete location history.',
      );
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {device.sharingPaused && (
        <StateNotice
          variant="stale"
          title="Location updates paused by device owner"
          description="Only previously shared history within the retention window is shown."
        />
      )}

      {statusMessage && (
        <StateNotice variant="info" title="Location history updated" description={statusMessage} />
      )}
      {errorMessage && (
        <StateNotice variant="error" title="Location action failed" description={errorMessage} />
      )}

      {devFixturesAllowed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-100/70 px-4 py-3 text-xs text-slate-700">
          <span className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4" aria-hidden="true" />
            <span>
              {endpointAvailable
                ? 'Development sample fixture toggle available.'
                : 'Location endpoint unavailable on this connection.'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setShowDevFixtures((prev) => !prev)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-800 hover:bg-slate-50"
          >
            {showDevFixtures ? 'Hide development fixtures' : 'Preview development fixtures'}
          </button>
        </div>
      )}

      {showDevFixtures && devFixturesAllowed && (
        <StateNotice
          variant="info"
          title="Sample Development Fixture — Not Real Location Data"
          description="Coordinates shown below are development sample points only."
        />
      )}

      {points.length === 0 ? (
        <StateNotice
          variant="empty"
          title="No location history available"
          description="Location points appear only when the device owner enables optional location sharing and grants Android location permission."
        />
      ) : (
        <div className="space-y-4">
          {freshness.status === 'stale' && (
            <StateNotice
              variant="stale"
              title="Last-known location is stale — not live"
              description={`The latest recorded coordinate is from ${freshness.formattedTimestamp ?? 'an earlier time'}. Mobile foreground service may be paused or stopped.`}
            />
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-teal-700" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Last-Known Location &amp; History ({retentionDays ?? 7}-day retention)
                  </h2>
                  {latestPoint && (
                    <p className="text-xs text-slate-500">
                      Latest recorded coordinates: {latestPoint.latitude.toFixed(5)},{' '}
                      {latestPoint.longitude.toFixed(5)} (±{latestPoint.accuracyMeters} m)
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <FreshnessBadge timestamp={latestPoint?.recordedAt ?? null} />
                {capabilities.isOwner && !showDevFixtures && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    disabled={deleting}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete location history
                  </button>
                )}
              </div>
            </div>

            <LocationHistoryMap points={points} />

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2 pr-4">Recorded (with Timezone)</th>
                    <th className="py-2 pr-4">Latitude</th>
                    <th className="py-2 pr-4">Longitude</th>
                    <th className="py-2 text-right">Accuracy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...points].reverse().map((point) => (
                    <tr key={point.id}>
                      <td className="py-2.5 pr-4 text-slate-800">
                        {formatTimestampWithZone(point.recordedAt)}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{point.latitude.toFixed(5)}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">
                        {point.longitude.toFixed(5)}
                      </td>
                      <td className="py-2.5 text-right text-slate-600">
                        ±{point.accuracyMeters} m
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete all stored location history?"
        description={`This permanently removes all retained location coordinates for ${device.deviceLabel}. Paired viewers will immediately see empty history.`}
        confirmLabel="Delete history"
        pending={deleting}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleDeleteLocationHistory()}
      />
    </div>
  );
}
