import type { UsageAppEntry, UsageDailyRecord } from '@togethertrack/shared-types';

export interface UsagePeriodStats {
  readonly totalMinutes: number;
  readonly averageMinutesPerDay: number;
  readonly peakDay: { localDate: string; totalForegroundMinutes: number } | null;
  readonly daysCount: number;
}

export interface UsageWeeklyBucket {
  readonly weekKey: string;
  readonly weekLabel: string;
  readonly totalMinutes: number;
  readonly averageMinutesPerDay: number;
  readonly dayCount: number;
}

export interface AggregatedAppUsage extends UsageAppEntry {
  readonly sharePercent: number;
}

export function formatMinutesAsHours(totalMinutes: number): string {
  const safeMinutes = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  return `${hours}h ${minutes}m`;
}

export function computeUsagePeriodStats(summaries: readonly UsageDailyRecord[]): UsagePeriodStats {
  if (summaries.length === 0) {
    return {
      totalMinutes: 0,
      averageMinutesPerDay: 0,
      peakDay: null,
      daysCount: 0,
    };
  }

  let totalMinutes = 0;
  let peakDay: { localDate: string; totalForegroundMinutes: number } | null = null;

  for (const item of summaries) {
    totalMinutes += item.totalForegroundMinutes;
    if (!peakDay || item.totalForegroundMinutes > peakDay.totalForegroundMinutes) {
      peakDay = {
        localDate: item.localDate,
        totalForegroundMinutes: item.totalForegroundMinutes,
      };
    }
  }

  return {
    totalMinutes,
    averageMinutesPerDay: Math.round(totalMinutes / summaries.length),
    peakDay,
    daysCount: summaries.length,
  };
}

function getMondayStartIso(localDate: string): string {
  const [yStr, mStr, dStr] = localDate.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = utc.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  utc.setUTCDate(utc.getUTCDate() + offsetToMonday);
  return utc.toISOString().slice(0, 10);
}

export function aggregateWeeklyBuckets(
  summaries: readonly UsageDailyRecord[],
): UsageWeeklyBucket[] {
  const buckets = new Map<string, { totalMinutes: number; dayCount: number }>();

  for (const summary of summaries) {
    const weekStart = getMondayStartIso(summary.localDate);
    const current = buckets.get(weekStart) ?? { totalMinutes: 0, dayCount: 0 };
    current.totalMinutes += summary.totalForegroundMinutes;
    current.dayCount += 1;
    buckets.set(weekStart, current);
  }

  return [...buckets.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([weekStart, stats]) => ({
      weekKey: weekStart,
      weekLabel: `Week of ${weekStart}`,
      totalMinutes: stats.totalMinutes,
      averageMinutesPerDay: Math.round(stats.totalMinutes / stats.dayCount),
      dayCount: stats.dayCount,
    }));
}

export function aggregateAppsAcrossRange(
  summaries: readonly UsageDailyRecord[],
): AggregatedAppUsage[] {
  const totals = new Map<string, { displayName: string; foregroundMinutes: number }>();

  for (const summary of summaries) {
    for (const app of summary.apps) {
      const existing = totals.get(app.packageName);
      if (existing) {
        existing.displayName = app.displayName;
        existing.foregroundMinutes += app.foregroundMinutes;
      } else {
        totals.set(app.packageName, {
          displayName: app.displayName,
          foregroundMinutes: app.foregroundMinutes,
        });
      }
    }
  }

  const grandTotal = [...totals.values()].reduce((acc, item) => acc + item.foregroundMinutes, 0);

  return [...totals.entries()]
    .map(([packageName, entry]) => ({
      packageName,
      displayName: entry.displayName,
      foregroundMinutes: entry.foregroundMinutes,
      sharePercent: grandTotal > 0 ? Math.round((entry.foregroundMinutes / grandTotal) * 100) : 0,
    }))
    .sort((left, right) => right.foregroundMinutes - left.foregroundMinutes);
}
