import type { LocationPointRecord, UsageDailyRecord } from '@togethertrack/shared-types';

/**
 * Development-only preview fixtures for exercising Milestone 3 charts and maps
 * prior to Milestone 5 (Usage Sync) and Milestone 6 (Location Sharing).
 * Never exposed in production and always clearly labeled in the UI.
 */
export function getDevelopmentUsageFixture(deviceId: string): UsageDailyRecord[] {
  return [
    {
      id: 'dev-fixture-day-1',
      deviceId,
      localDate: '2026-12-04',
      timezone: 'UTC',
      totalForegroundMinutes: 145,
      apps: [
        {
          packageName: 'com.android.chrome',
          displayName: 'Chrome (Sample)',
          foregroundMinutes: 65,
        },
        { packageName: 'com.Slack', displayName: 'Slack (Sample)', foregroundMinutes: 50 },
        {
          packageName: 'com.spotify.music',
          displayName: 'Spotify (Sample)',
          foregroundMinutes: 30,
        },
      ],
      collectedAt: '2026-12-04T23:50:00Z',
      uploadedAt: '2026-12-04T23:55:00Z',
    },
    {
      id: 'dev-fixture-day-2',
      deviceId,
      localDate: '2026-12-05',
      timezone: 'UTC',
      totalForegroundMinutes: 190,
      apps: [
        {
          packageName: 'com.android.chrome',
          displayName: 'Chrome (Sample)',
          foregroundMinutes: 85,
        },
        { packageName: 'com.Slack', displayName: 'Slack (Sample)', foregroundMinutes: 65 },
        {
          packageName: 'com.spotify.music',
          displayName: 'Spotify (Sample)',
          foregroundMinutes: 40,
        },
      ],
      collectedAt: '2026-12-05T23:50:00Z',
      uploadedAt: '2026-12-05T23:55:00Z',
    },
    {
      id: 'dev-fixture-day-3',
      deviceId,
      localDate: '2026-12-06',
      timezone: 'UTC',
      totalForegroundMinutes: 120,
      apps: [
        {
          packageName: 'com.android.chrome',
          displayName: 'Chrome (Sample)',
          foregroundMinutes: 55,
        },
        { packageName: 'com.Slack', displayName: 'Slack (Sample)', foregroundMinutes: 45 },
        {
          packageName: 'com.spotify.music',
          displayName: 'Spotify (Sample)',
          foregroundMinutes: 20,
        },
      ],
      collectedAt: '2026-12-06T12:00:00Z',
      uploadedAt: '2026-12-06T12:05:00Z',
    },
  ];
}

export function getDevelopmentLocationFixture(deviceId: string): LocationPointRecord[] {
  return [
    {
      id: 'dev-fixture-loc-1',
      deviceId,
      latitude: 37.422,
      longitude: -122.084,
      accuracyMeters: 18,
      recordedAt: '2026-12-06T11:30:00Z',
      uploadedAt: '2026-12-06T11:31:00Z',
    },
    {
      id: 'dev-fixture-loc-2',
      deviceId,
      latitude: 37.4275,
      longitude: -122.1697,
      accuracyMeters: 24,
      recordedAt: '2026-12-06T12:15:00Z',
      uploadedAt: '2026-12-06T12:16:00Z',
    },
  ];
}
