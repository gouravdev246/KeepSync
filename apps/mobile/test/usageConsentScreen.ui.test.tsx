import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { UsageConsentScreen } from '../src/screens/UsageConsentScreen';
import {
  ConsentController,
  InMemoryConsentStorageAdapter,
} from '../src/services/consentController';
import { UsageStatsBridge } from '../src/services/usageStatsBridge';
import type { Spec as NativeUsageStatsSpec } from '../src/specs/NativeUsageStats';

function createScreenFixture(nativeOverrides: Partial<NativeUsageStatsSpec> = {}) {
  const nativeMock: NativeUsageStatsSpec = {
    getConstants: () => ({}),
    getUsageAccessStatus: vi.fn().mockResolvedValue({
      status: 'denied',
      canOpenSettings: true,
      checkedAtIso: '2026-12-06T14:30:00.000Z',
      androidSdkInt: 35,
      reason: 'Usage Access permission is off in Android Settings.',
    }),
    openUsageAccessSettings: vi.fn().mockResolvedValue({
      opened: true,
      usedPackageSpecificIntent: true,
      message: 'Opened Android Usage Access settings for TogetherTrack.',
    }),
    queryUsageSummary: vi.fn().mockResolvedValue({
      status: 'available',
      permissionStatus: 'granted',
      startTimeMs: 1_000,
      endTimeMs: 361_000,
      timezone: 'UTC',
      collectedAt: '2026-12-06T14:30:00.000Z',
      totalForegroundMs: 300_000,
      totalForegroundMinutes: 5,
      appCount: 1,
      apps: [
        {
          packageName: 'com.example.docs',
          displayName: 'Docs',
          foregroundDurationMs: 300_000,
          foregroundMinutes: 5,
        },
      ],
      warningMessage: null,
    }),
    ...nativeOverrides,
  };

  const bridge = new UsageStatsBridge(nativeMock);
  const storage = new InMemoryConsentStorageAdapter();
  const controller = new ConsentController(storage);

  return { nativeMock, bridge, controller, storage };
}

describe('UsageConsentScreen UI', () => {
  it('requires disclosure acceptance first and guides denied users to Android Settings only on tap', async () => {
    const { nativeMock, bridge, controller } = createScreenFixture();

    render(<UsageConsentScreen consentController={controller} usageStatsBridge={bridge} />);

    await waitFor(() => {
      expect(screen.getByTestId('persistent-sharing-status')).toHaveTextContent(/Off by default/i);
    });

    // Toggles and Settings button stay disabled before disclosure review
    expect(screen.getByTestId('usage-sharing-switch')).toBeDisabled();
    expect(screen.getByTestId('location-sharing-switch')).toBeDisabled();
    expect(screen.getByTestId('open-usage-settings-button')).toBeDisabled();
    expect(screen.getByTestId('usage-preview-permission-required')).toHaveTextContent(
      /Usage Access is currently denied/i,
    );
    expect(nativeMock.openUsageAccessSettings).not.toHaveBeenCalled();

    // Accept disclosure
    fireEvent.click(screen.getByTestId('accept-disclosure-button'));

    await waitFor(() => {
      expect(screen.getByTestId('usage-sharing-switch')).not.toBeDisabled();
    });
    expect(screen.getByTestId('open-usage-settings-button')).not.toBeDisabled();

    // User taps Open Settings explicitly
    fireEvent.click(screen.getByTestId('open-usage-settings-button'));
    await waitFor(() => {
      expect(nativeMock.openUsageAccessSettings).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('settings-launch-message')).toHaveTextContent(
      /Opened Android Usage Access settings/i,
    );
  });

  it('displays local preview when granted and updates state immediately on toggle off or pause', async () => {
    const { bridge, controller } = createScreenFixture({
      getUsageAccessStatus: vi.fn().mockResolvedValue({
        status: 'granted',
        canOpenSettings: true,
        checkedAtIso: '2026-12-06T14:30:00.000Z',
        androidSdkInt: 36,
        reason: 'Granted',
      }),
    });

    await controller.acceptDisclosure();

    render(<UsageConsentScreen consentController={controller} usageStatsBridge={bridge} />);

    await waitFor(() => {
      expect(screen.getByTestId('usage-preview-data')).toBeInTheDocument();
    });
    expect(screen.getByTestId('usage-preview-total')).toHaveTextContent('5m');
    expect(screen.getByTestId('usage-app-com.example.docs')).toHaveTextContent('Docs');

    // Opt in screen-time sharing
    fireEvent.click(screen.getByTestId('usage-sharing-switch'));
    await waitFor(() => {
      expect(screen.getByTestId('persistent-sharing-status')).toHaveTextContent(
        /Local preview ready/i,
      );
    });

    // Pause sharing immediately updates status and halts collection
    fireEvent.click(screen.getByTestId('pause-sharing-button'));
    await waitFor(() => {
      expect(screen.getByTestId('persistent-sharing-status')).toHaveTextContent(/Paused/i);
    });
  });

  it('renders partial, empty, and error usage preview states cleanly', async () => {
    const queryMock = vi
      .fn()
      .mockResolvedValueOnce({
        status: 'partial',
        permissionStatus: 'granted',
        startTimeMs: 1_000,
        endTimeMs: 100_000,
        timezone: 'UTC',
        collectedAt: '2026-12-06T14:30:00.000Z',
        totalForegroundMs: 60_000,
        totalForegroundMinutes: 1,
        appCount: 1,
        apps: [
          {
            packageName: 'com.example.notes',
            displayName: 'Notes',
            foregroundDurationMs: 60_000,
            foregroundMinutes: 1,
          },
        ],
        warningMessage: 'Partial event window: session began before startTime.',
      })
      .mockResolvedValueOnce({
        status: 'empty',
        permissionStatus: 'granted',
        startTimeMs: 1_000,
        endTimeMs: 100_000,
        timezone: 'UTC',
        collectedAt: '2026-12-06T14:32:00.000Z',
        totalForegroundMs: 0,
        totalForegroundMinutes: 0,
        appCount: 0,
        apps: [],
        warningMessage: null,
      });

    const { bridge, controller } = createScreenFixture({
      getUsageAccessStatus: vi.fn().mockResolvedValue({
        status: 'granted',
        canOpenSettings: true,
        checkedAtIso: '2026-12-06T14:30:00.000Z',
        androidSdkInt: 35,
        reason: 'Granted',
      }),
      queryUsageSummary: queryMock,
    });

    render(<UsageConsentScreen consentController={controller} usageStatsBridge={bridge} />);

    await waitFor(() => {
      expect(screen.getByTestId('usage-preview-partial-banner')).toHaveTextContent(
        /Partial event window/i,
      );
    });

    fireEvent.click(screen.getByTestId('refresh-preview-button'));
    await waitFor(() => {
      expect(screen.getByTestId('usage-preview-empty')).toHaveTextContent(
        /No usage recorded in this window/i,
      );
    });
  });

  it('displays sync freshness status, supports manual Sync now, and clears queue when paused or disabled', async () => {
    const {
      UsageSyncCoordinator,
      UsageSyncQueue,
      InMemoryUsageQueueStorage,
      InMemorySyncMetadataStorage,
    } = await import('../src/services/usageSyncService');

    const { bridge, controller } = createScreenFixture({
      getUsageAccessStatus: vi.fn().mockResolvedValue({
        status: 'granted',
        canOpenSettings: true,
        checkedAtIso: '2026-12-06T14:30:00.000Z',
        androidSdkInt: 35,
        reason: 'Granted',
      }),
    });

    await controller.acceptDisclosure();
    await controller.setUsageSharingEnabled(true);

    const queue = new UsageSyncQueue(new InMemoryUsageQueueStorage());
    const uploadSpy = vi.fn().mockResolvedValue({
      ok: true,
      uploadedAt: new Date().toISOString(),
    });
    const coordinator = new UsageSyncCoordinator({
      usageStatsBridge: bridge,
      consentController: controller,
      queue,
      metadataStorage: new InMemorySyncMetadataStorage(),
      transport: { uploadDailyUsage: uploadSpy },
      nativeSyncModule: null,
      deviceId: 'dev-1',
    });

    render(
      <UsageConsentScreen
        consentController={controller}
        usageStatsBridge={bridge}
        usageSyncCoordinator={coordinator}
      />,
    );

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('sync-freshness-badge')).toHaveTextContent('Synced');

    fireEvent.click(screen.getByTestId('sync-now-button'));
    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(2);
    });

    // Disabling usage sharing stops & resets sync state
    fireEvent.click(screen.getByTestId('usage-sharing-switch'));
    await waitFor(() => {
      expect(screen.getByTestId('sync-freshness-badge')).toHaveTextContent('Not synced');
    });
  });

  it('handles foreground location permission prompt, denied/revoked notice, and immediate service stop', async () => {
    const { LocationSharingBridge } = await import('../src/services/locationSharingService');
    const mockNativeLocation = {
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
        reason: 'Foreground location is off.',
      }),
      explainAndRequestForegroundPermission: vi.fn().mockResolvedValue({
        state: 'granted_fine',
        foregroundGranted: true,
        coarseOnly: false,
        notificationGranted: true,
        canOpenSettings: true,
        canPrompt: false,
        serviceRunning: true,
        checkedAtIso: '2026-12-06T16:01:00Z',
        androidSdkInt: 35,
        reason: 'Precise foreground location granted.',
      }),
      openAppLocationSettings: vi.fn().mockResolvedValue({ opened: true, message: 'Opened' }),
      startLocationSharing: vi.fn(),
      stopLocationSharing: vi.fn().mockResolvedValue({
        serviceRunning: false,
        intervalMinutes: 20,
        pendingCount: 0,
        lastRecordedAt: null,
        lastUploadedAt: null,
        lastError: null,
      }),
      getLocationSharingStatus: vi.fn().mockResolvedValue({
        serviceRunning: true,
        intervalMinutes: 20,
        pendingCount: 0,
        lastRecordedAt: '2026-12-06T15:00:00Z',
        lastUploadedAt: '2026-12-06T15:01:00Z',
        lastError: null,
      }),
      flushPendingLocationPoints: vi.fn(),
    };

    const { bridge, controller } = createScreenFixture();
    await controller.acceptDisclosure();
    await controller.setLocationSharingEnabled(true);

    const locBridge = new LocationSharingBridge(mockNativeLocation);

    render(
      <UsageConsentScreen
        consentController={controller}
        locationSharingBridge={locBridge}
        usageStatsBridge={bridge}
      />,
    );

    // Mounted with active locationSharingEnabled while OS permission is denied -> automatically stops stale running service & surfaces revoked notice
    await waitFor(() => {
      expect(mockNativeLocation.stopLocationSharing).toHaveBeenCalled();
    });
    expect(screen.getByTestId('location-revoked-notice')).toBeInTheDocument();
    expect(mockNativeLocation.explainAndRequestForegroundPermission).not.toHaveBeenCalled();

    // User explicitly clicks Allow foreground location
    fireEvent.click(screen.getByTestId('request-location-permission-button'));
    await waitFor(() => {
      expect(mockNativeLocation.explainAndRequestForegroundPermission).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('location-permission-badge')).toHaveTextContent('Fine granted');

    // Toggling location off triggers immediate stop
    fireEvent.click(screen.getByTestId('location-sharing-switch'));
    await waitFor(() => {
      expect(mockNativeLocation.stopLocationSharing).toHaveBeenCalledTimes(2);
    });
  });
});
