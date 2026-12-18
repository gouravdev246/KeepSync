'use client';

import { useState } from 'react';
import { Clock, FlaskConical, MapPin, Smartphone } from 'lucide-react';
import type {
  DeviceSummary,
  LocationPointRecord,
  UsageDailyRecord,
} from '@togethertrack/shared-types';
import { getDevelopmentLocationFixture, getDevelopmentUsageFixture } from '@/lib/devFixtures';
import {
  computeFreshnessState,
  formatTimestampWithZone,
  resolveDeviceViewerCapabilities,
} from '@/lib/freshness';
import { BatteryBadge, FreshnessBadge, StateNotice } from './StatusPrimitives';

export interface DeviceOverviewSectionProps {
  device: DeviceSummary;
  initialUsage: readonly UsageDailyRecord[];
  initialLocations: readonly LocationPointRecord[];
  devFixturesAllowed: boolean;
}

export function DeviceOverviewSection({
  device,
  initialUsage,
  initialLocations,
  devFixturesAllowed,
}: DeviceOverviewSectionProps) {
  const [showDevFixtures, setShowDevFixtures] = useState(false);
  const capabilities = resolveDeviceViewerCapabilities(device);

  const usageRows =
    showDevFixtures && devFixturesAllowed && capabilities.canViewUsage
      ? getDevelopmentUsageFixture(device.id)
      : initialUsage;
  const locationRows =
    showDevFixtures && devFixturesAllowed && capabilities.canViewLocation
      ? getDevelopmentLocationFixture(device.id)
      : initialLocations;

  const latestUsage = usageRows[usageRows.length - 1] ?? null;
  const latestLocation = locationRows[locationRows.length - 1] ?? null;
  const syncFreshness = computeFreshnessState(device.lastSeenAt);

  return (
    <div className="space-y-5">
      {devFixturesAllowed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-100/70 px-4 py-3 text-xs text-slate-700">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span>
              <strong>Development Mode:</strong> Toggle sample fixtures only for UI preview.
            </span>
          </div>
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
          title="Development Fixture Preview Active"
          description="Displayed screen-time and location numbers below are local development sample fixtures, not real Android device telemetry."
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">Screen Time (Selected Day)</h2>
            <Smartphone className="h-4 w-4 text-teal-700" aria-hidden="true" />
          </div>
          {!capabilities.canViewUsage ? (
            <p className="mt-3 text-sm text-amber-800">{capabilities.usageStatusReason}</p>
          ) : latestUsage ? (
            <div className="mt-3">
              <p className="text-3xl font-bold text-slate-900">
                {latestUsage.totalForegroundMinutes} min
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {latestUsage.localDate} ({latestUsage.timezone})
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-600">
              No screen-time summary synced yet.{' '}
              {capabilities.usageStatusReason ?? 'Awaiting Android device upload.'}
            </p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-700">Top Apps</h2>
          {!capabilities.canViewUsage ? (
            <p className="mt-3 text-sm text-amber-800">{capabilities.usageStatusReason}</p>
          ) : latestUsage && latestUsage.apps.length > 0 ? (
            <ul className="mt-3 space-y-2 text-sm">
              {latestUsage.apps.slice(0, 3).map((app) => (
                <li key={app.packageName} className="flex items-center justify-between">
                  <span className="font-medium text-slate-800">{app.displayName}</span>
                  <span className="text-slate-600">{app.foregroundMinutes} min</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-600">No app-usage breakdown synced yet.</p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">
              Last Successful Sync &amp; Battery
            </h2>
            <Clock className="h-4 w-4 text-teal-700" aria-hidden="true" />
          </div>
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <FreshnessBadge timestamp={device.lastSeenAt} />
              <BatteryBadge level={device.batteryLevel} charging={device.batteryCharging} />
            </div>
            <p className="text-xs text-slate-600">
              {syncFreshness.formattedTimestamp
                ? `Timestamp: ${syncFreshness.formattedTimestamp}`
                : 'No sync recorded yet.'}
            </p>
            {device.batteryUpdatedAt && (
              <p className="text-xs text-slate-500">
                Battery reported: {formatTimestampWithZone(device.batteryUpdatedAt)}
              </p>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">Location Sharing State</h2>
            <MapPin className="h-4 w-4 text-teal-700" aria-hidden="true" />
          </div>
          {!capabilities.canViewLocation ? (
            <p className="mt-3 text-sm text-amber-800">{capabilities.locationStatusReason}</p>
          ) : latestLocation ? (
            <div className="mt-3 space-y-1 text-sm">
              <p className="font-medium text-slate-900">
                {latestLocation.latitude.toFixed(4)}, {latestLocation.longitude.toFixed(4)} (±
                {latestLocation.accuracyMeters}m)
              </p>
              <p className="text-xs text-slate-500">
                Last recorded: {formatTimestampWithZone(latestLocation.recordedAt)}
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-600">
              {capabilities.locationStatusReason ?? 'Location permitted, awaiting first update.'}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
