import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceSummary } from '@togethertrack/shared-types';
import { AccountPrivacyPanel } from '../src/components/AccountPrivacyPanel';
import { DeviceOverviewSection } from '../src/components/DeviceOverviewSection';
import { DeviceSettingsPanel } from '../src/components/DeviceSettingsPanel';
import { DevicesWorkspace } from '../src/components/DevicesWorkspace';
import { LocationSectionView } from '../src/components/LocationSectionView';
import { BatteryBadge, StateNotice } from '../src/components/StatusPrimitives';
import { UsageSectionView } from '../src/components/UsageSectionView';
import { bffClient } from '../src/lib/bffClient';

const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

const BASE_DEVICES: DeviceSummary[] = [
  {
    id: 'dev-owned',
    ownerUserId: 'user-1',
    platform: 'android',
    deviceLabel: 'Owned Pixel',
    appVersion: '0.1.0',
    sharingPaused: false,
    enabledScopes: ['usage'],
    lastSeenAt: '2026-12-06T14:20:00Z',
    batteryLevel: 81,
    batteryCharging: true,
    batteryUpdatedAt: '2026-12-06T14:20:00Z',
    createdAt: '2026-12-01T10:00:00Z',
    unlinkedAt: null,
    accessRole: 'owner',
  },
  {
    id: 'dev-pending',
    ownerUserId: 'user-2',
    platform: 'android',
    deviceLabel: 'Pending Phone',
    appVersion: '0.1.0',
    sharingPaused: false,
    enabledScopes: [],
    lastSeenAt: null,
    createdAt: '2026-12-02T10:00:00Z',
    unlinkedAt: null,
    accessRole: 'viewer',
    viewerShare: {
      shareId: 'share-pending',
      status: 'pending',
      scopes: [],
      consentedAt: null,
    },
  },
  {
    id: 'dev-active-viewer',
    ownerUserId: 'user-3',
    platform: 'android',
    deviceLabel: 'Shared Galaxy',
    appVersion: '0.1.0',
    sharingPaused: true,
    enabledScopes: ['usage', 'location'],
    lastSeenAt: '2026-12-01T10:00:00Z',
    batteryLevel: 15,
    batteryCharging: false,
    batteryUpdatedAt: '2026-12-01T10:00:00Z',
    createdAt: '2026-12-01T10:00:00Z',
    unlinkedAt: null,
    accessRole: 'viewer',
    viewerShare: {
      shareId: 'share-active',
      status: 'active',
      scopes: ['usage'],
      consentedAt: '2026-12-01T10:05:00Z',
    },
  },
];

describe('Dashboard UI components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('filters devices by search/role/scope and hides activity links for pending viewers', () => {
    render(
      <DevicesWorkspace
        initialDevices={BASE_DEVICES}
        canRegisterDevice={true}
        canAcceptPairing={true}
      />,
    );

    expect(screen.getByText('Owned Pixel')).toBeInTheDocument();
    expect(screen.getByText('Pending Phone')).toBeInTheDocument();
    expect(screen.getByText('Shared Galaxy')).toBeInTheDocument();
    expect(screen.getByText('Battery: 81% (Charging)')).toBeInTheDocument();
    expect(screen.getByText('Battery: 15% (Low)')).toBeInTheDocument();
    expect(screen.queryByText('Battery: Awaiting sync')).not.toBeInTheDocument();
    expect(
      screen.getByText(/Waiting for owner to approve scopes before viewing activity/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Sharing paused by device owner/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter by role'), { target: { value: 'viewer' } });
    expect(screen.queryByText('Owned Pixel')).not.toBeInTheDocument();
    expect(screen.getByText('Shared Galaxy')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter devices by name'), {
      target: { value: 'nonexistent-device' },
    });
    expect(screen.getByText('No matching devices')).toBeInTheDocument();
  });

  it('renders scope denial, empty, error, and clearly labeled dev-fixture states', () => {
    const viewerNoLocation = BASE_DEVICES[2] as DeviceSummary;
    render(
      <LocationSectionView
        device={viewerNoLocation}
        initialPoints={[]}
        endpointAvailable={false}
        devFixturesAllowed={false}
      />,
    );
    expect(screen.getByText('Location sharing is disabled')).toBeInTheDocument();

    render(
      <UsageSectionView
        device={BASE_DEVICES[0] as DeviceSummary}
        initialSummaries={[]}
        endpointAvailable={false}
        devFixturesAllowed={true}
      />,
    );
    expect(screen.getByText('No screen-time summaries yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Preview development fixtures/i }));
    expect(
      screen.getByText('Sample Development Fixture — Not Real Device Telemetry'),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Daily screen-time chart/i })).toBeInTheDocument();

    render(
      <StateNotice
        variant="error"
        title="Could not load devices"
        description="Upstream API timed out."
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Upstream API timed out.');
  });

  it('requires explicit confirmation before viewer self-unlink or owner device unlink', async () => {
    const revokeSpy = vi.spyOn(bffClient, 'revokeDeviceShare').mockResolvedValue({
      id: 'share-active',
      deviceId: 'dev-active-viewer',
      viewerUserId: 'user-viewer',
      status: 'revoked',
      scopes: ['usage'],
      requestedAt: '2026-12-01T10:00:00Z',
      consentedAt: '2026-12-01T10:05:00Z',
      revokedAt: '2026-12-06T14:30:00Z',
    });

    render(
      <DeviceSettingsPanel
        initialDevice={BASE_DEVICES[2] as DeviceSummary}
        initialShares={[]}
        initialEvents={[]}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Unlink myself from this device/i }));
    expect(revokeSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Unlink now/i }));
    await waitFor(() => {
      expect(revokeSpy).toHaveBeenCalledWith('dev-active-viewer', 'share-active');
    });
    expect(pushMock).toHaveBeenCalledWith('/devices');
  });

  it('supports switching daily/weekly chart modes, app breakdown ranges, and handles live 403 revocation', async () => {
    const getUsageSpy = vi
      .spyOn(bffClient, 'getUsageDaily')
      .mockRejectedValueOnce(
        new (await import('../src/lib/bffClient')).BffClientError(
          403,
          'FORBIDDEN',
          'Viewer share revoked.',
        ),
      );

    render(
      <UsageSectionView
        device={BASE_DEVICES[2] as DeviceSummary}
        initialSummaries={[
          {
            id: 's1',
            deviceId: 'dev-active-viewer',
            localDate: '2026-12-05',
            timezone: 'UTC',
            totalForegroundMinutes: 60,
            apps: [
              { packageName: 'com.example.notes', displayName: 'Notes', foregroundMinutes: 60 },
            ],
            collectedAt: '2026-12-05T19:00:00Z',
            uploadedAt: '2026-12-05T19:05:00Z',
          },
          {
            id: 's2',
            deviceId: 'dev-active-viewer',
            localDate: '2026-12-06',
            timezone: 'UTC',
            totalForegroundMinutes: 120,
            apps: [
              { packageName: 'com.example.docs', displayName: 'Docs', foregroundMinutes: 120 },
            ],
            collectedAt: '2026-12-06T19:00:00Z',
            uploadedAt: '2026-12-06T19:05:00Z',
          },
        ]}
        endpointAvailable={true}
        devFixturesAllowed={false}
        retentionDays={30}
      />,
    );

    expect(screen.getByTestId('period-total')).toHaveTextContent('3h 0m');
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    expect(screen.getByRole('img', { name: /Weekly screen-time chart/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Combined range' }));
    expect(screen.getByText('Notes')).toBeInTheDocument();
    expect(screen.getByText('Docs')).toBeInTheDocument();

    // Switching to 7 days triggers live BFF query and immediately locks UI on 403 revocation
    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    await waitFor(() => {
      expect(getUsageSpy).toHaveBeenCalledWith('dev-active-viewer', { days: 7 });
      expect(screen.getByText('Screen-time sharing is not available')).toBeInTheDocument();
    });
  });

  it('renders location map, stale notice, and requires confirmation before deleting location history', async () => {
    const deleteLocationSpy = vi
      .spyOn(bffClient, 'deleteLocationHistory')
      .mockResolvedValueOnce({ deletedCount: 1 });

    render(
      <LocationSectionView
        device={BASE_DEVICES[0] as DeviceSummary}
        initialPoints={[
          {
            id: 'loc-1',
            deviceId: 'dev-owned',
            latitude: 37.422,
            longitude: -122.084,
            accuracyMeters: 15,
            recordedAt: '2026-12-01T10:00:00Z',
            uploadedAt: '2026-12-01T10:01:00Z',
          },
        ]}
        endpointAvailable={true}
        devFixturesAllowed={false}
        retentionDays={7}
      />,
    );

    expect(screen.getByTestId('location-history-map')).toBeInTheDocument();
    expect(screen.getByText('Last-known location is stale — not live')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Delete location history/i }));
    expect(deleteLocationSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Delete history/i }));
    await waitFor(() => {
      expect(deleteLocationSpy).toHaveBeenCalledWith('dev-owned');
      expect(screen.getByText('No location history available')).toBeInTheDocument();
    });
  });

  it('requires confirmation before owner deletes usage history, device data, or account and supports retention/export controls', async () => {
    const deleteUsageSpy = vi
      .spyOn(bffClient, 'deleteUsageDaily')
      .mockResolvedValueOnce({ deletedCount: 2 });
    const updateDeviceSpy = vi.spyOn(bffClient, 'updateDevice').mockResolvedValueOnce({
      ...(BASE_DEVICES[0] as DeviceSummary),
      usageRetentionDays: 14,
      locationRetentionDays: 3,
    });
    const exportDeviceSpy = vi.spyOn(bffClient, 'exportDeviceData').mockResolvedValueOnce({
      exportedAt: '2026-12-06T15:00:00Z',
      device: BASE_DEVICES[0] as DeviceSummary,
      shares: [],
      consentEvents: [],
      usageDaily: [],
      locationHistory: [],
    });
    const deleteDeviceDataSpy = vi.spyOn(bffClient, 'deleteDeviceData').mockResolvedValueOnce({
      deviceId: 'dev-owned',
      usageDeletedCount: 2,
      locationDeletedCount: 4,
    });

    render(
      <UsageSectionView
        device={BASE_DEVICES[0] as DeviceSummary}
        initialSummaries={[
          {
            id: 'u1',
            deviceId: 'dev-owned',
            localDate: '2026-12-06',
            timezone: 'UTC',
            totalForegroundMinutes: 30,
            apps: [],
            collectedAt: '2026-12-06T12:00:00Z',
            uploadedAt: '2026-12-06T12:05:00Z',
          },
        ]}
        endpointAvailable={true}
        devFixturesAllowed={false}
        retentionDays={30}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Delete usage history/i }));
    expect(deleteUsageSpy).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete usage history' }),
    );
    await waitFor(() => {
      expect(deleteUsageSpy).toHaveBeenCalledWith('dev-owned');
    });

    const settingsRender = render(
      <DeviceSettingsPanel
        initialDevice={BASE_DEVICES[0] as DeviceSummary}
        initialShares={[]}
        initialEvents={[]}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Usage summary retention/i), {
      target: { value: '14' },
    });
    fireEvent.change(screen.getByLabelText(/Location history retention/i), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save retention settings/i }));
    await waitFor(() => {
      expect(updateDeviceSpy).toHaveBeenCalledWith('dev-owned', {
        usageRetentionDays: 14,
        locationRetentionDays: 3,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: /Export device data/i }));
    await waitFor(() => {
      expect(exportDeviceSpy).toHaveBeenCalledWith('dev-owned');
    });

    fireEvent.click(screen.getByRole('button', { name: /Delete all stored device data/i }));
    expect(deleteDeviceDataSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all device data' }));
    await waitFor(() => {
      expect(deleteDeviceDataSpy).toHaveBeenCalledWith('dev-owned');
    });

    settingsRender.unmount();

    const exportAccountSpy = vi.spyOn(bffClient, 'exportAccountData').mockResolvedValueOnce({
      exportedAt: '2026-12-06T15:00:00Z',
      user: {
        id: 'user-1',
        email: 'owner@example.com',
        roles: ['sharer', 'viewer'],
        createdAt: '2026-12-01T10:00:00Z',
      },
      devices: [],
      viewerShares: [],
    });
    const deleteAccountSpy = vi.spyOn(bffClient, 'deleteAccount').mockResolvedValueOnce({
      deleted: true,
      deletedDevicesCount: 1,
      deletedUsageRecordsCount: 0,
      deletedLocationPointsCount: 0,
      revokedSharesCount: 0,
    });

    render(
      <AccountPrivacyPanel
        user={{
          id: 'user-1',
          email: 'owner@example.com',
          roles: ['sharer', 'viewer'],
          createdAt: '2026-12-01T10:00:00Z',
        }}
        ownedDevicesCount={1}
        viewerDevicesCount={0}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Export all my data/i }));
    await waitFor(() => {
      expect(exportAccountSpy).toHaveBeenCalled();
    });

    fireEvent.change(screen.getByLabelText(/Confirm current password/i), {
      target: { value: 'StrongPrivacyPassword2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Delete my account/i }));
    expect(deleteAccountSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Erase account permanently/i }));
    await waitFor(() => {
      expect(deleteAccountSpy).toHaveBeenCalledWith({
        password: 'StrongPrivacyPassword2026!',
      });
      expect(pushMock).toHaveBeenCalledWith('/login');
    });
  });

  it('renders battery indicator states in BatteryBadge and DeviceOverviewSection', () => {
    render(
      <div>
        <BatteryBadge level={52} charging={false} />
        <BatteryBadge level={null} charging={null} />
        <DeviceOverviewSection
          device={BASE_DEVICES[0] as DeviceSummary}
          initialUsage={[]}
          initialLocations={[]}
          devFixturesAllowed={false}
        />
      </div>,
    );

    expect(screen.getByText('Battery: 52%')).toBeInTheDocument();
    expect(screen.getByText('Battery: Awaiting sync')).toBeInTheDocument();
    expect(screen.getByText('Battery: 81% (Charging)')).toBeInTheDocument();
    expect(screen.getByText(/Battery reported:/i)).toBeInTheDocument();
  });
});
