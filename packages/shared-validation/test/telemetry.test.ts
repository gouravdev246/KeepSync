import { describe, expect, it } from 'vitest';
import {
  MAX_USAGE_APPS_PER_DAY,
  createLocationPointRequestSchema,
  locationHistoryQuerySchema,
  upsertUsageDailyRequestSchema,
  usageDailyQuerySchema,
} from '../src/index.js';

describe('telemetry validation schemas', () => {
  it('accepts a valid daily usage upload payload', () => {
    const parsed = upsertUsageDailyRequestSchema.safeParse({
      localDate: '2026-12-06',
      timezone: 'America/New_York',
      totalForegroundMinutes: 145,
      apps: [
        {
          packageName: 'com.example.docs',
          displayName: 'Docs',
          foregroundMinutes: 90,
        },
        {
          packageName: 'com.example.chat',
          displayName: 'Chat',
          foregroundMinutes: 55,
        },
      ],
      collectedAt: '2026-12-06T19:00:00-05:00',
    });

    expect(parsed.success).toBe(true);
  });

  it('rejects malformed dates, invalid timezones, missing timestamp offsets, duplicate packages, and oversized arrays', () => {
    const base = {
      localDate: '2026-12-06',
      timezone: 'UTC',
      totalForegroundMinutes: 60,
      apps: [{ packageName: 'com.example.one', displayName: 'One', foregroundMinutes: 60 }],
      collectedAt: '2026-12-06T14:00:00Z',
    };

    expect(
      upsertUsageDailyRequestSchema.safeParse({ ...base, localDate: '2026-02-30' }).success,
    ).toBe(false);
    expect(
      upsertUsageDailyRequestSchema.safeParse({ ...base, timezone: 'Mars/OlympusMons' }).success,
    ).toBe(false);
    expect(
      upsertUsageDailyRequestSchema.safeParse({ ...base, collectedAt: '2026-12-06T14:00:00' })
        .success,
    ).toBe(false);
    expect(
      upsertUsageDailyRequestSchema.safeParse({ ...base, totalForegroundMinutes: 2000 }).success,
    ).toBe(false);

    expect(
      upsertUsageDailyRequestSchema.safeParse({
        ...base,
        apps: [
          { packageName: 'com.example.one', displayName: 'One', foregroundMinutes: 30 },
          { packageName: 'com.example.one', displayName: 'One', foregroundMinutes: 30 },
        ],
      }).success,
    ).toBe(false);

    const oversizedApps = Array.from({ length: MAX_USAGE_APPS_PER_DAY + 1 }, (_, i) => ({
      packageName: `com.example.app${i}`,
      displayName: `App ${i}`,
      foregroundMinutes: 1,
    }));
    expect(upsertUsageDailyRequestSchema.safeParse({ ...base, apps: oversizedApps }).success).toBe(
      false,
    );
  });

  it('validates usage daily query ranges strictly', () => {
    expect(usageDailyQuerySchema.safeParse({ days: '7' }).success).toBe(true);
    expect(usageDailyQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-07' }).success).toBe(
      true,
    );
    expect(usageDailyQuerySchema.safeParse({ from: '2026-12-08', to: '2026-12-07' }).success).toBe(
      false,
    );
    expect(usageDailyQuerySchema.safeParse({ days: '120' }).success).toBe(false);
  });

  it('validates location coordinates, accuracy, timestamps, and history query bounds', () => {
    expect(
      createLocationPointRequestSchema.safeParse({
        latitude: 37.422,
        longitude: -122.084,
        accuracyMeters: 12.5,
        recordedAt: '2026-12-06T18:00:00Z',
      }).success,
    ).toBe(true);

    expect(
      createLocationPointRequestSchema.safeParse({
        latitude: 95,
        longitude: 0,
        accuracyMeters: 10,
        recordedAt: '2026-12-06T18:00:00Z',
      }).success,
    ).toBe(false);

    expect(
      createLocationPointRequestSchema.safeParse({
        latitude: 37.4,
        longitude: -122.1,
        accuracyMeters: -5,
        recordedAt: '2026-12-06T18:00:00Z',
      }).success,
    ).toBe(false);

    expect(
      createLocationPointRequestSchema.safeParse({
        latitude: 37.4,
        longitude: -122.1,
        accuracyMeters: 10,
        recordedAt: '2026-12-06T18:00:00',
      }).success,
    ).toBe(false);

    expect(
      locationHistoryQuerySchema.safeParse({
        from: '2026-12-06T10:00:00Z',
        to: '2026-12-06T12:00:00Z',
        limit: '50',
      }).success,
    ).toBe(true);

    expect(
      locationHistoryQuerySchema.safeParse({
        from: '2026-12-06T14:00:00Z',
        to: '2026-12-06T12:00:00Z',
      }).success,
    ).toBe(false);
  });
});
