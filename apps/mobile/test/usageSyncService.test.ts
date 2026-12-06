import { describe, expect, it, vi } from 'vitest';
import {
  ConsentController,
  InMemoryConsentStorageAdapter,
} from '../src/services/consentController';
import { UsageStatsBridge } from '../src/services/usageStatsBridge';
import {
  InMemorySyncMetadataStorage,
  InMemoryUsageQueueStorage,
  UsageSyncCoordinator,
  UsageSyncQueue,
  assertSecureApiBaseUrl,
  computeExponentialBackoffMs,
  computeSyncFreshness,
} from '../src/services/usageSyncService';
import type { Spec as NativeUsageStatsSpec } from '../src/specs/NativeUsageStats';
import type { UsageUploadTransport } from '../src/types/usageSync';

function createGrantedUsageMock(
  overrides: Partial<NativeUsageStatsSpec> = {},
): NativeUsageStatsSpec {
  return {
    getConstants: () => ({}),
    getUsageAccessStatus: vi.fn().mockResolvedValue({
      status: 'granted',
      canOpenSettings: true,
      checkedAtIso: '2026-12-06T14:30:00.000Z',
      androidSdkInt: 35,
      reason: 'Granted',
    }),
    openUsageAccessSettings: vi.fn().mockResolvedValue({
      opened: true,
      usedPackageSpecificIntent: true,
      message: 'Opened',
    }),
    queryUsageSummary: vi.fn().mockResolvedValue({
      status: 'available',
      permissionStatus: 'granted',
      startTimeMs: Date.UTC(2026, 11, 6, 0, 0, 0),
      endTimeMs: Date.UTC(2026, 11, 6, 14, 0, 0),
      timezone: 'America/New_York',
      collectedAt: '2026-12-06T19:00:00.000Z',
      totalForegroundMs: 3_600_000,
      totalForegroundMinutes: 60,
      appCount: 1,
      apps: [
        {
          packageName: 'com.example.docs',
          displayName: 'Docs',
          foregroundDurationMs: 3_600_000,
          foregroundMinutes: 60,
        },
      ],
      warningMessage: null,
    }),
    ...overrides,
  };
}

describe('UsageSyncQueue & UsageSyncCoordinator', () => {
  it('queues offline failures, deduplicates same-day snapshots, and clears queue after retry succeeds', async () => {
    const queue = new UsageSyncQueue(new InMemoryUsageQueueStorage());

    const dayPayload1 = {
      localDate: '2026-12-06',
      timezone: 'UTC',
      totalForegroundMinutes: 40,
      apps: [{ packageName: 'com.example.docs', displayName: 'Docs', foregroundMinutes: 40 }],
      collectedAt: '2026-12-06T12:00:00Z',
    };
    const dayPayload2 = {
      localDate: '2026-12-06',
      timezone: 'UTC',
      totalForegroundMinutes: 75,
      apps: [{ packageName: 'com.example.docs', displayName: 'Docs', foregroundMinutes: 75 }],
      collectedAt: '2026-12-06T15:00:00Z',
    };
    const olderSnapshot = {
      ...dayPayload1,
      totalForegroundMinutes: 20,
      collectedAt: '2026-12-06T10:00:00Z',
    };

    await queue.enqueueOrDeduplicate('dev-1', dayPayload1, new Date('2026-12-06T12:01:00Z'));
    await queue.enqueueOrDeduplicate('dev-1', dayPayload2, new Date('2026-12-06T15:01:00Z'));
    // Stale older snapshot is ignored without overwriting newer snapshot
    await queue.enqueueOrDeduplicate('dev-1', olderSnapshot, new Date('2026-12-06T15:02:00Z'));

    const all = await queue.listAll();
    expect(all).toHaveLength(1);
    expect(all[0]?.payload.totalForegroundMinutes).toBe(75);

    const consentController = new ConsentController(new InMemoryConsentStorageAdapter());
    await consentController.acceptDisclosure();
    await consentController.setUsageSharingEnabled(true);

    const transport: UsageUploadTransport = {
      uploadDailyUsage: vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          retryable: true,
          statusCode: 503,
          message: 'Offline / server temporarily unavailable',
        })
        .mockResolvedValueOnce({
          ok: true,
          uploadedAt: '2026-12-06T15:05:00.000Z',
        }),
    };

    const coordinator = new UsageSyncCoordinator({
      usageStatsBridge: new UsageStatsBridge(createGrantedUsageMock()),
      consentController,
      queue,
      metadataStorage: new InMemorySyncMetadataStorage(),
      transport,
      nativeSyncModule: null,
      deviceId: 'dev-1',
    });

    // First flush fails -> remains queued with backoff delay
    const firstAttemptAt = new Date('2026-12-06T15:02:00.000Z');
    const failStatus = await coordinator.flushDueQueue(firstAttemptAt);
    expect(failStatus.pendingCount).toBe(1);
    expect(failStatus.lastOutcomeStatus).toBe('partial_retry');
    expect(failStatus.lastSuccessfulSyncAt).toBeNull();

    // Too early (within 30s backoff) -> not retried yet
    expect(await queue.listDue(new Date(firstAttemptAt.getTime() + 5_000))).toHaveLength(0);

    // After backoff window elapses -> retries cleanly and clears queue on success
    const retryDueAt = new Date(firstAttemptAt.getTime() + computeExponentialBackoffMs(1) + 1_000);
    const successStatus = await coordinator.flushDueQueue(retryDueAt);
    expect(successStatus.pendingCount).toBe(0);
    expect(successStatus.lastOutcomeStatus).toBe('synced');
    expect(successStatus.lastSuccessfulSyncAt).toBe('2026-12-06T15:05:00.000Z');
  });

  it('preserves separate queue entries across timezone/date boundaries', async () => {
    const queue = new UsageSyncQueue(new InMemoryUsageQueueStorage());
    await queue.enqueueOrDeduplicate('dev-1', {
      localDate: '2026-12-06',
      timezone: 'America/Los_Angeles',
      totalForegroundMinutes: 90,
      apps: [{ packageName: 'com.example.mail', displayName: 'Mail', foregroundMinutes: 90 }],
      collectedAt: '2026-12-07T07:50:00Z', // Still Dec 6 at 23:50 PST
    });
    await queue.enqueueOrDeduplicate('dev-1', {
      localDate: '2026-12-07',
      timezone: 'America/Los_Angeles',
      totalForegroundMinutes: 10,
      apps: [{ packageName: 'com.example.mail', displayName: 'Mail', foregroundMinutes: 10 }],
      collectedAt: '2026-12-07T08:10:00Z', // Dec 7 at 00:10 PST
    });

    const items = await queue.listAll();
    expect(items.map((item) => item.payload.localDate)).toEqual(['2026-12-06', '2026-12-07']);
  });

  it('halts unauthorized uploads cleanly and stops syncing when disabled or revoked', async () => {
    const queue = new UsageSyncQueue(new InMemoryUsageQueueStorage());
    const consentController = new ConsentController(new InMemoryConsentStorageAdapter());

    const transport: UsageUploadTransport = {
      uploadDailyUsage: vi.fn().mockResolvedValue({
        ok: false,
        retryable: false,
        statusCode: 403,
        message: 'Sharing scope is disabled on server.',
      }),
    };

    const coordinator = new UsageSyncCoordinator({
      usageStatsBridge: new UsageStatsBridge(createGrantedUsageMock()),
      consentController,
      queue,
      metadataStorage: new InMemorySyncMetadataStorage(),
      transport,
      nativeSyncModule: null,
      deviceId: 'dev-1',
    });

    // Disabled by default -> syncNow must skip without querying UsageStats or calling upload
    const skipped = await coordinator.syncNow(new Date(2026, 11, 6, 15, 0, 0));
    expect(skipped.lastOutcomeStatus).toBe('skipped_consent_or_permission');
    expect(transport.uploadDailyUsage).not.toHaveBeenCalled();

    // Enable consent -> upload fails 403 -> halts without leaving infinite retries
    await consentController.acceptDisclosure();
    await consentController.setUsageSharingEnabled(true);
    const unauthorized = await coordinator.syncNow(new Date(2026, 11, 6, 15, 5, 0));
    expect(unauthorized.lastOutcomeStatus).toBe('unauthorized_stopped');
    expect(unauthorized.lastSyncError).toContain('Sharing scope is disabled');
    expect(unauthorized.pendingCount).toBe(0);

    // Stale sync freshness status evaluation
    const now = new Date('2026-12-06T20:00:00Z');
    expect(computeSyncFreshness(null, now).status).toBe('never_synced');
    expect(computeSyncFreshness('2026-12-06T19:00:00Z', now, 'UTC').status).toBe('synced');
    const stale = computeSyncFreshness('2026-12-06T10:00:00Z', now, 'UTC');
    expect(stale.status).toBe('stale');
    expect(stale.label).toContain('WorkManager');

    expect(assertSecureApiBaseUrl('https://api.togethertrack.example/api/v1/')).toBe(
      'https://api.togethertrack.example/api/v1',
    );
    expect(assertSecureApiBaseUrl('http://10.0.2.2:4000/api/v1')).toBe(
      'http://10.0.2.2:4000/api/v1',
    );
    expect(() => assertSecureApiBaseUrl('http://api.togethertrack.example/api/v1')).toThrow(
      /HTTPS is required/i,
    );
  });
});
