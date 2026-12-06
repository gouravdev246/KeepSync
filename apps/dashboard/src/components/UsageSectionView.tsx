'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FlaskConical, Trash2 } from 'lucide-react';
import type { DeviceSummary, UsageDailyRecord } from '@togethertrack/shared-types';
import { BffClientError, bffClient } from '@/lib/bffClient';
import { getDevelopmentUsageFixture } from '@/lib/devFixtures';
import { formatTimestampWithZone, resolveDeviceViewerCapabilities } from '@/lib/freshness';
import {
  aggregateAppsAcrossRange,
  computeUsagePeriodStats,
  formatMinutesAsHours,
} from '@/lib/usageAnalytics';
import { ConfirmDialog, FreshnessBadge, StateNotice } from './StatusPrimitives';
import { UsageSummaryChart } from './UsageSummaryChart';

export interface UsageSectionViewProps {
  device: DeviceSummary;
  initialSummaries: readonly UsageDailyRecord[];
  endpointAvailable: boolean;
  devFixturesAllowed: boolean;
  retentionDays?: number;
}

type RangeDaysOption = 7 | 30;
type ChartMode = 'daily' | 'weekly';
type BreakdownMode = 'day' | 'range';

export function UsageSectionView({
  device,
  initialSummaries,
  endpointAvailable,
  devFixturesAllowed,
  retentionDays,
}: UsageSectionViewProps) {
  const router = useRouter();
  const [showDevFixtures, setShowDevFixtures] = useState(false);
  const [liveSummaries, setLiveSummaries] = useState<readonly UsageDailyRecord[]>(initialSummaries);
  const [rangeDays, setRangeDays] = useState<RangeDaysOption>(30);
  const [chartMode, setChartMode] = useState<ChartMode>('daily');
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>('day');
  const [selectedLocalDate, setSelectedLocalDate] = useState<string | null>(null);
  const [loadingRange, setLoadingRange] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [revokedDuringSession, setRevokedDuringSession] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const capabilities = resolveDeviceViewerCapabilities(device);

  if (!capabilities.canViewUsage || revokedDuringSession) {
    return (
      <StateNotice
        variant="permission_denied"
        title="Screen-time sharing is not available"
        description={
          revokedDuringSession
            ? 'Access to this device screen-time summary was revoked or removed.'
            : (capabilities.usageStatusReason ??
              'This viewer does not have permission to access screen-time summaries.')
        }
      />
    );
  }

  const rawSummaries =
    showDevFixtures && devFixturesAllowed ? getDevelopmentUsageFixture(device.id) : liveSummaries;

  const summaries = showDevFixtures && rangeDays === 7 ? rawSummaries.slice(-7) : rawSummaries;

  const latestDay = summaries[summaries.length - 1] ?? null;
  const activeDay = summaries.find((item) => item.localDate === selectedLocalDate) ?? latestDay;

  const periodStats = computeUsagePeriodStats(summaries);

  const activeDayTotal = activeDay
    ? activeDay.apps.reduce((acc, app) => acc + app.foregroundMinutes, 0) ||
      activeDay.totalForegroundMinutes
    : 0;

  const breakdownApps =
    breakdownMode === 'range'
      ? aggregateAppsAcrossRange(summaries)
      : [...(activeDay?.apps ?? [])]
          .sort((a, b) => b.foregroundMinutes - a.foregroundMinutes)
          .map((app) => ({
            ...app,
            sharePercent:
              activeDayTotal > 0 ? Math.round((app.foregroundMinutes / activeDayTotal) * 100) : 0,
          }));

  async function handleRangeChange(nextDays: RangeDaysOption) {
    setRangeDays(nextDays);
    setRangeError(null);

    if (showDevFixtures || !endpointAvailable) {
      return;
    }

    setLoadingRange(true);
    try {
      const response = await bffClient.getUsageDaily(device.id, { days: nextDays });
      setLiveSummaries(response.summaries);
      setSelectedLocalDate(null);
    } catch (err) {
      if (err instanceof BffClientError && err.status === 403) {
        setRevokedDuringSession(true);
        return;
      }
      setRangeError(err instanceof Error ? err.message : 'Unable to load usage range.');
    } finally {
      setLoadingRange(false);
    }
  }

  async function handleDeleteUsageHistory() {
    setDeleting(true);
    setRangeError(null);
    setStatusMessage(null);
    try {
      const res = await bffClient.deleteUsageDaily(device.id);
      setLiveSummaries([]);
      setSelectedLocalDate(null);
      setConfirmDeleteOpen(false);
      setStatusMessage(
        `Deleted ${res.deletedCount} stored daily screen-time ${res.deletedCount === 1 ? 'summary' : 'summaries'}.`,
      );
      router.refresh();
    } catch (err) {
      setRangeError(
        err instanceof BffClientError ? err.message : 'Unable to delete usage history.',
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
          title="Sharing is paused by the device owner"
          description="New activity summaries will not be uploaded until the owner resumes sharing."
        />
      )}

      {statusMessage && (
        <StateNotice variant="info" title="Usage history updated" description={statusMessage} />
      )}

      {devFixturesAllowed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-100/70 px-4 py-3 text-xs text-slate-700">
          <span className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4" aria-hidden="true" />
            <span>
              {endpointAvailable
                ? 'Development sample fixture toggle available.'
                : 'Usage upload API is unavailable on this connection.'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setShowDevFixtures((prev) => !prev);
              setSelectedLocalDate(null);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-800 hover:bg-slate-50"
          >
            {showDevFixtures ? 'Hide development fixtures' : 'Preview development fixtures'}
          </button>
        </div>
      )}

      {showDevFixtures && devFixturesAllowed && (
        <StateNotice
          variant="info"
          title="Sample Development Fixture — Not Real Device Telemetry"
          description="These chart figures are labeled development fixtures used to verify UI layout and accessibility."
        />
      )}

      {rangeError && (
        <StateNotice
          variant="error"
          title="Could not refresh usage window"
          description={rangeError}
        />
      )}

      {summaries.length === 0 ? (
        <StateNotice
          variant="empty"
          title="No screen-time summaries yet"
          description="Once the paired Android companion app receives Usage Access and completes a sync, daily screen-time charts and app totals will appear here."
        />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">
                Period Total ({periodStats.daysCount}d)
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900" data-testid="period-total">
                {formatMinutesAsHours(periodStats.totalMinutes)}
              </p>
              <p className="text-xs text-slate-500">{periodStats.totalMinutes} min</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Daily Average</p>
              <p className="mt-1 text-2xl font-bold text-slate-900" data-testid="period-average">
                {formatMinutesAsHours(periodStats.averageMinutesPerDay)}
              </p>
              <p className="text-xs text-slate-500">{periodStats.averageMinutesPerDay} min/day</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Peak Day</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {periodStats.peakDay
                  ? formatMinutesAsHours(periodStats.peakDay.totalForegroundMinutes)
                  : '—'}
              </p>
              <p className="text-xs text-slate-500">{periodStats.peakDay?.localDate ?? '—'}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Retention Window</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{retentionDays ?? 30} days</p>
              <p className="text-xs text-slate-500">Auto-expiring daily aggregates</p>
            </div>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {chartMode === 'weekly' ? 'Weekly Screen Time' : 'Daily Screen Time'}
                </h2>
                <p className="text-xs text-slate-500">
                  Aggregate duration shared by device owner (
                  {loadingRange ? 'Loading…' : `Last ${rangeDays} days`})
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => void handleRangeChange(7)}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      rangeDays === 7 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    7 days
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRangeChange(30)}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      rangeDays === 30 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    30 days
                  </button>
                </div>

                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setChartMode('daily')}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      chartMode === 'daily' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Daily
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('weekly')}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      chartMode === 'weekly'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Weekly
                  </button>
                </div>

                <FreshnessBadge timestamp={latestDay?.uploadedAt ?? device.lastSeenAt} />
                {capabilities.isOwner && !showDevFixtures && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    disabled={deleting}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete usage history
                  </button>
                )}
              </div>
            </div>

            <UsageSummaryChart mode={chartMode} summaries={summaries} />
          </section>

          {activeDay && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {breakdownMode === 'range'
                      ? `App Breakdown (Last ${periodStats.daysCount} synced days)`
                      : `App Breakdown (${activeDay.localDate})`}
                  </h2>
                  <span className="text-xs text-slate-500">
                    Collected: {formatTimestampWithZone(activeDay.collectedAt)} (
                    {activeDay.timezone})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {breakdownMode === 'day' && (
                    <label className="flex items-center gap-1.5 text-xs text-slate-600">
                      <span>Day</span>
                      <select
                        aria-label="Select date for app breakdown"
                        value={activeDay.localDate}
                        onChange={(event) => setSelectedLocalDate(event.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                      >
                        {[...summaries].reverse().map((item) => (
                          <option key={item.localDate} value={item.localDate}>
                            {item.localDate} ({item.totalForegroundMinutes} min)
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setBreakdownMode('day')}
                      className={`rounded-md px-2.5 py-1 font-medium ${
                        breakdownMode === 'day'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Selected day
                    </button>
                    <button
                      type="button"
                      onClick={() => setBreakdownMode('range')}
                      className={`rounded-md px-2.5 py-1 font-medium ${
                        breakdownMode === 'range'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Combined range
                    </button>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-2 pr-4">Application</th>
                      <th className="py-2 pr-4">Package</th>
                      <th className="py-2 pr-4">Share</th>
                      <th className="py-2 text-right">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {breakdownApps.map((app) => (
                      <tr key={app.packageName}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">
                          {app.displayName}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-500">
                          {app.packageName}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600">{app.sharePercent}%</td>
                        <td className="py-2.5 text-right font-medium text-slate-700">
                          {app.foregroundMinutes} min
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete all stored screen-time history?"
        description={`This permanently deletes all retained daily screen-time and app-usage summaries for ${device.deviceLabel}. Paired viewers will immediately see empty history.`}
        confirmLabel="Delete usage history"
        pending={deleting}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleDeleteUsageHistory()}
      />
    </div>
  );
}
