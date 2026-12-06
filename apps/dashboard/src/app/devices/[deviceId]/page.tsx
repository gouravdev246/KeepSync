import { AppShell } from '@/components/AppShell';
import { DeviceHeader } from '@/components/DeviceHeader';
import { DeviceOverviewSection } from '@/components/DeviceOverviewSection';
import { StateNotice } from '@/components/StatusPrimitives';
import { loadDeviceForPage } from '@/lib/devicePageLoader';
import { isDevelopmentFixturesEnabled } from '@/lib/env';
import { resolveDeviceViewerCapabilities } from '@/lib/freshness';

export const dynamic = 'force-dynamic';

export default async function DeviceOverviewPage({
  params,
}: {
  params: Promise<{ deviceId: string }>;
}) {
  const { deviceId } = await params;
  const result = await loadDeviceForPage(deviceId, `/devices/${deviceId}`);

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

  const capabilities = resolveDeviceViewerCapabilities(result.device);
  const [usageRes, locationRes] = await Promise.all([
    capabilities.canViewUsage
      ? result.apiClient.getUsageDaily(result.accessToken, deviceId).catch(() => ({
          summaries: [],
          endpointAvailable: false,
        }))
      : Promise.resolve({ summaries: [], endpointAvailable: false }),
    capabilities.canViewLocation
      ? result.apiClient.getLocationHistory(result.accessToken, deviceId).catch(() => ({
          points: [],
          endpointAvailable: false,
        }))
      : Promise.resolve({ points: [], endpointAvailable: false }),
  ]);

  return (
    <AppShell user={result.user}>
      <div className="space-y-6">
        <DeviceHeader device={result.device} activeTab="overview" />
        <DeviceOverviewSection
          device={result.device}
          initialUsage={usageRes.summaries}
          initialLocations={locationRes.points}
          devFixturesAllowed={isDevelopmentFixturesEnabled()}
        />
      </div>
    </AppShell>
  );
}
