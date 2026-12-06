import { AppShell } from '@/components/AppShell';
import { DeviceHeader } from '@/components/DeviceHeader';
import { DeviceSettingsPanel } from '@/components/DeviceSettingsPanel';
import { StateNotice } from '@/components/StatusPrimitives';
import { loadDeviceForPage } from '@/lib/devicePageLoader';

export const dynamic = 'force-dynamic';

export default async function DeviceSettingsPage({
  params,
}: {
  params: Promise<{ deviceId: string }>;
}) {
  const { deviceId } = await params;
  const result = await loadDeviceForPage(deviceId, `/devices/${deviceId}/settings`);

  if (!result.ok) {
    return (
      <AppShell user={result.user}>
        <StateNotice
          variant={result.errorVariant}
          title={result.errorTitle}
          description={result.errorMessage}
        />
      </AppShell>
    );
  }

  const isOwner = result.device.accessRole === 'owner';
  const [shares, events] = isOwner
    ? await Promise.all([
        result.apiClient.listDeviceShares(result.accessToken, deviceId).catch(() => []),
        result.apiClient.listConsentEvents(result.accessToken, deviceId).catch(() => []),
      ])
    : [[], []];

  return (
    <AppShell user={result.user}>
      <div className="space-y-6">
        <DeviceHeader device={result.device} activeTab="settings" />
        <DeviceSettingsPanel
          initialDevice={result.device}
          initialShares={shares}
          initialEvents={events}
        />
      </div>
    </AppShell>
  );
}
