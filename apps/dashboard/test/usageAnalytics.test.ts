import { describe, expect, it } from 'vitest';
import type { UsageDailyRecord } from '@togethertrack/shared-types';
import {
  aggregateAppsAcrossRange,
  aggregateWeeklyBuckets,
  computeUsagePeriodStats,
} from '../src/lib/usageAnalytics';

const SAMPLE_RECORDS: UsageDailyRecord[] = [
  {
    id: 'u1',
    deviceId: 'd1',
    localDate: '2026-12-01',
    timezone: 'UTC',
    totalForegroundMinutes: 120,
    apps: [
      { packageName: 'com.example.docs', displayName: 'Docs', foregroundMinutes: 80 },
      { packageName: 'com.example.chat', displayName: 'Chat', foregroundMinutes: 40 },
    ],
    collectedAt: '2026-12-01T20:00:00Z',
    uploadedAt: '2026-12-01T20:05:00Z',
  },
  {
    id: 'u2',
    deviceId: 'd1',
    localDate: '2026-12-06',
    timezone: 'UTC',
    totalForegroundMinutes: 60,
    apps: [{ packageName: 'com.example.docs', displayName: 'Docs', foregroundMinutes: 60 }],
    collectedAt: '2026-12-06T20:00:00Z',
    uploadedAt: '2026-12-06T20:05:00Z',
  },
  {
    id: 'u3',
    deviceId: 'd1',
    localDate: '2026-12-07', // Next Monday
    timezone: 'UTC',
    totalForegroundMinutes: 90,
    apps: [{ packageName: 'com.example.maps', displayName: 'Maps', foregroundMinutes: 90 }],
    collectedAt: '2026-12-07T20:00:00Z',
    uploadedAt: '2026-12-07T20:05:00Z',
  },
];

describe('usageAnalytics helpers', () => {
  it('computes period totals, daily average, and peak day accurately', () => {
    const stats = computeUsagePeriodStats(SAMPLE_RECORDS);
    expect(stats.totalMinutes).toBe(270);
    expect(stats.averageMinutesPerDay).toBe(90);
    expect(stats.peakDay).toEqual({ localDate: '2026-12-01', totalForegroundMinutes: 120 });
    expect(stats.daysCount).toBe(3);

    expect(computeUsagePeriodStats([]).daysCount).toBe(0);
  });

  it('groups daily summaries into Monday-aligned weekly buckets and combined app totals', () => {
    const weeks = aggregateWeeklyBuckets(SAMPLE_RECORDS);
    expect(weeks).toHaveLength(2);
    expect(weeks[0]?.weekKey).toBe('2026-11-30');
    expect(weeks[0]?.totalMinutes).toBe(180);
    expect(weeks[1]?.weekKey).toBe('2026-12-07');
    expect(weeks[1]?.totalMinutes).toBe(90);

    const combinedApps = aggregateAppsAcrossRange(SAMPLE_RECORDS);
    expect(combinedApps[0]?.packageName).toBe('com.example.docs');
    expect(combinedApps[0]?.foregroundMinutes).toBe(140);
    expect(combinedApps[1]?.packageName).toBe('com.example.maps');
    expect(combinedApps[2]?.packageName).toBe('com.example.chat');
  });
});
