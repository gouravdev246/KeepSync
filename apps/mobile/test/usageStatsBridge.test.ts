import { describe, expect, it, vi } from 'vitest';
import type { Spec as NativeUsageStatsSpec } from '../src/specs/NativeUsageStats';
import {
  UsageStatsBridge,
  getLocalDayWindow,
  normalizeUsageSummary,
} from '../src/services/usageStatsBridge';

function createMockNativeModule(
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
      message: 'Opened settings',
    }),
    queryUsageSummary: vi.fn().mockResolvedValue({
      status: 'available',
      permissionStatus: 'granted',
      startTimeMs: 1_000,
      endTimeMs: 301_000,
      timezone: 'America/New_York',
      collectedAt: '2026-12-06T14:30:00.000Z',
      totalForegroundMs: 300_000,
      totalForegroundMinutes: 5,
      appCount: 2,
      apps: [
        {
          packageName: 'com.example.chat',
          displayName: 'Chat',
          foregroundDurationMs: 120_000,
          foregroundMinutes: 2,
        },
        {
          packageName: 'com.example.maps',
          displayName: 'Maps',
          foregroundDurationMs: 180_000,
          foregroundMinutes: 3,
        },
      ],
      warningMessage: null,
    }),
    ...overrides,
  };
}

describe('UsageStatsBridge', () => {
  it('handles unavailable native runtime cleanly without crashing', async () => {
    const bridge = new UsageStatsBridge(null);

    expect(bridge.isNativeModuleAvailable()).toBe(false);

    const access = await bridge.getUsageAccessStatus();
    expect(access.status).toBe('unavailable');
    expect(access.canOpenSettings).toBe(false);

    const openResult = await bridge.openUsageAccessSettings();
    expect(openResult.opened).toBe(false);

    const summary = await bridge.queryUsageSummary(1_000, 61_000);
    expect(summary.status).toBe('unavailable');
    expect(summary.permissionStatus).toBe('unavailable');
    expect(summary.apps).toEqual([]);
  });

  it('reports granted and denied Usage Access states and triggers settings launch only on call', async () => {
    const nativeMock = createMockNativeModule({
      getUsageAccessStatus: vi.fn().mockResolvedValue({
        status: 'denied',
        canOpenSettings: true,
        checkedAtIso: '2026-12-06T14:30:00.000Z',
        androidSdkInt: 36,
        reason: 'Usage Access is currently disabled.',
      }),
    });
    const bridge = new UsageStatsBridge(nativeMock);

    const access = await bridge.getUsageAccessStatus();
    expect(access.status).toBe('denied');
    expect(access.canOpenSettings).toBe(true);
    expect(access.androidSdkInt).toBe(36);
    expect(nativeMock.openUsageAccessSettings).not.toHaveBeenCalled();

    const settingsLaunch = await bridge.openUsageAccessSettings();
    expect(settingsLaunch.opened).toBe(true);
    expect(settingsLaunch.usedPackageSpecificIntent).toBe(true);
    expect(nativeMock.openUsageAccessSettings).toHaveBeenCalledTimes(1);
  });

  it('normalizes sorted app durations, empty states, and partial boundary results', async () => {
    const bridge = new UsageStatsBridge(createMockNativeModule());
    const full = await bridge.queryUsageSummary(1_000, 301_000);

    expect(full.status).toBe('available');
    expect(full.apps[0]?.packageName).toBe('com.example.maps');
    expect(full.apps[1]?.packageName).toBe('com.example.chat');
    expect(full.totalForegroundMinutes).toBe(5);

    const empty = normalizeUsageSummary(
      {
        status: 'empty',
        permissionStatus: 'granted',
        startTimeMs: 1_000,
        endTimeMs: 61_000,
        timezone: 'UTC',
        collectedAt: '2026-12-06T14:30:00.000Z',
        totalForegroundMs: 0,
        totalForegroundMinutes: 0,
        appCount: 0,
        apps: [],
        warningMessage: null,
      },
      1_000,
      61_000,
    );
    expect(empty.status).toBe('empty');
    expect(empty.apps).toEqual([]);

    const partial = normalizeUsageSummary(
      {
        status: 'partial',
        permissionStatus: 'granted',
        startTimeMs: 1_000,
        endTimeMs: 61_000,
        timezone: 'UTC',
        collectedAt: '2026-12-06T14:30:00.000Z',
        totalForegroundMs: 60_000,
        totalForegroundMinutes: 1,
        appCount: 1,
        apps: [
          {
            packageName: 'com.example.browser',
            displayName: 'Browser',
            foregroundDurationMs: 60_000,
            foregroundMinutes: 1,
          },
        ],
        warningMessage: 'Window excludes sessions opened before midnight.',
      },
      1_000,
      61_000,
    );
    expect(partial.status).toBe('partial');
    expect(partial.warningMessage).toContain('midnight');
  });

  it('degrades gracefully when permission is revoked mid-query and rejects invalid ranges', async () => {
    const nativeMock = createMockNativeModule({
      queryUsageSummary: vi.fn().mockRejectedValue(new Error('SecurityException')),
      getUsageAccessStatus: vi.fn().mockResolvedValue({
        status: 'denied',
        canOpenSettings: true,
        checkedAtIso: '2026-12-06T14:35:00.000Z',
        androidSdkInt: 35,
        reason: 'Denied',
      }),
    });
    const bridge = new UsageStatsBridge(nativeMock);

    const revoked = await bridge.queryUsageSummary(1_000, 61_000);
    expect(revoked.status).toBe('permission_required');
    expect(revoked.permissionStatus).toBe('denied');
    expect(revoked.apps).toEqual([]);

    await expect(bridge.queryUsageSummary(50_000, 50_000)).rejects.toThrow();
    await expect(bridge.queryUsageSummary(0, 40 * 24 * 60 * 60 * 1000)).rejects.toThrow();

    const dayWindow = getLocalDayWindow(new Date(2026, 11, 6, 15, 20, 0));
    expect(dayWindow.localDate).toBe('2026-12-06');
    expect(dayWindow.endTimeMs).toBeGreaterThan(dayWindow.startTimeMs);
  });
});
