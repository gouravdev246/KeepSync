import { describe, expect, it, vi } from 'vitest';
import {
  LocationSharingBridge,
  canCollectLocation,
  clampLocationIntervalMinutes,
  computeLocationFreshness,
} from '../src/services/locationSharingService';
import type { Spec as NativeLocationSpec } from '../src/specs/NativeLocationSharing';
import type { MobileConsentState } from '../src/types/usageStats';

function createMockLocationModule(overrides: Partial<NativeLocationSpec> = {}): NativeLocationSpec {
  return {
    getConstants: () => ({}),
    getLocationPermissionStatus: vi.fn().mockResolvedValue({
      state: 'denied',
      foregroundGranted: false,
      coarseOnly: false,
      notificationGranted: true,
      canOpenSettings: true,
      canPrompt: true,
      serviceRunning: false,
      checkedAtIso: '2026-12-06T16:00:00Z',
      androidSdkInt: 35,
      reason: 'Foreground location permission is denied.',
    }),
    explainAndRequestForegroundPermission: vi.fn().mockResolvedValue({
      state: 'granted_fine',
      foregroundGranted: true,
      coarseOnly: false,
      notificationGranted: true,
      canOpenSettings: true,
      canPrompt: false,
      serviceRunning: false,
      checkedAtIso: '2026-12-06T16:01:00Z',
      androidSdkInt: 35,
      reason: 'Precise foreground location is granted.',
    }),
    openAppLocationSettings: vi.fn().mockResolvedValue({
      opened: true,
      message: 'Opened Android App Settings.',
    }),
    startLocationSharing: vi.fn().mockResolvedValue({
      serviceRunning: true,
      intervalMinutes: 20,
      pendingCount: 0,
      lastRecordedAt: null,
      lastUploadedAt: null,
      lastError: null,
    }),
    stopLocationSharing: vi.fn().mockResolvedValue({
      serviceRunning: false,
      intervalMinutes: 20,
      pendingCount: 0,
      lastRecordedAt: null,
      lastUploadedAt: null,
      lastError: null,
    }),
    getLocationSharingStatus: vi.fn().mockResolvedValue({
      serviceRunning: false,
      intervalMinutes: 20,
      pendingCount: 0,
      lastRecordedAt: null,
      lastUploadedAt: null,
      lastError: null,
    }),
    flushPendingLocationPoints: vi.fn().mockResolvedValue({
      serviceRunning: false,
      intervalMinutes: 20,
      pendingCount: 0,
      lastRecordedAt: null,
      lastUploadedAt: null,
      lastError: null,
    }),
    ...overrides,
  };
}

describe('LocationSharingBridge & cadence/freshness helpers', () => {
  it('enforces disclosure before prompting, degrades cleanly on denied/unavailable states, and clamps conservative cadence', async () => {
    const unavailableBridge = new LocationSharingBridge(null);
    expect((await unavailableBridge.getPermissionStatus()).state).toBe('unavailable');

    const mockNative = createMockLocationModule();
    const bridge = new LocationSharingBridge(mockNative);

    await expect(bridge.requestForegroundPermissionAfterDisclosure(null)).rejects.toThrow(
      /Prominent Disclosure/i,
    );
    expect(mockNative.explainAndRequestForegroundPermission).not.toHaveBeenCalled();

    const denied = await bridge.getPermissionStatus();
    expect(denied.state).toBe('denied');
    expect(denied.foregroundGranted).toBe(false);

    const granted = await bridge.requestForegroundPermissionAfterDisclosure('2026-12-06T15:59:00Z');
    expect(granted.state).toBe('granted_fine');
    expect(granted.foregroundGranted).toBe(true);

    expect(clampLocationIntervalMinutes(undefined)).toBe(20);
    expect(clampLocationIntervalMinutes(2)).toBe(15);
    expect(clampLocationIntervalMinutes(120)).toBe(60);

    await bridge.startLocationSharing({
      apiBaseUrl: 'https://api.example.com/api/v1',
      deviceId: 'dev-1',
      accessToken: 'acc',
      refreshToken: 'ref',
      intervalMinutes: 1,
    });
    expect(mockNative.startLocationSharing).toHaveBeenCalledWith(
      'https://api.example.com/api/v1',
      'dev-1',
      'acc',
      'ref',
      15,
    );
  });

  it('blocks collection when location toggle is off, paused, or permission revoked, and computes stale status', async () => {
    const bridge = new LocationSharingBridge(createMockLocationModule());
    const grantedPerm =
      await bridge.requestForegroundPermissionAfterDisclosure('2026-12-06T15:59:00Z');
    const deniedPerm = { ...grantedPerm, state: 'denied' as const, foregroundGranted: false };

    const activeConsent: MobileConsentState = {
      disclosureAcceptedAt: '2026-12-06T15:59:00Z',
      usageSharingEnabled: false,
      locationSharingEnabled: true,
      sharingPaused: false,
      updatedAt: '2026-12-06T16:00:00Z',
    };

    expect(canCollectLocation(activeConsent, grantedPerm)).toBe(true);
    expect(
      canCollectLocation({ ...activeConsent, locationSharingEnabled: false }, grantedPerm),
    ).toBe(false);
    expect(canCollectLocation({ ...activeConsent, sharingPaused: true }, grantedPerm)).toBe(false);
    expect(canCollectLocation(activeConsent, deniedPerm)).toBe(false);

    const now = new Date('2026-12-06T18:00:00Z');
    expect(computeLocationFreshness(null, now).status).toBe('never_shared');
    expect(computeLocationFreshness('2026-12-06T17:45:00Z', now, 'UTC').status).toBe('recent');
    const stale = computeLocationFreshness('2026-12-06T15:00:00Z', now, 'UTC');
    expect(stale.status).toBe('stale');
    expect(stale.label).toContain('do not treat as live');
  });
});
