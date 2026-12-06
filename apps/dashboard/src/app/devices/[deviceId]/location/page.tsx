import { AppShell } from '@/components/AppShell';
import { DeviceHeader } from '@/components/DeviceHeader';
import { LocationSectionView } from '@/components/LocationSectionView';
import { StateNotice } from '@/components/StatusPrimitives';
import { ApiClientError } from '@/lib/apiClient';
import { loadDeviceForPage } from '@/lib/devicePageLoader';
import { isDevelopmentFixturesEnabled } from '@/lib/env';
import { resolveDeviceViewerCapabilities } from '@/lib/freshness';

export const dynamic = 'force-dynamic';

export default async function DeviceLocationPage({
  params,
}: {
  params: Promise<{ deviceId: string }>;
}) {
  const { deviceId } = await params;
  const result = await loadDeviceForPage(deviceId, `/devices/${deviceId}/location`);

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
  let points = [] as Awaited<ReturnType<typeof result.apiClient.getLocationHistory>>['points'];
  let endpointAvailable = false;
  let retentionDays: number | undefined;
  let fetchError: string | null = null;

  if (capabilities.canViewLocation) {
    try {
      const locationRes = await result.apiClient.getLocationHistory(result.accessToken, deviceId);
      points = locationRes.points;
      endpointAvailable = locationRes.endpointAvailable;
      retentionDays = locationRes.retentionDays;
    } catch (err) {
      fetchError = err instanceof ApiClientError ? err.message : 'Unable to load location history.';
    }
  }

  return (
    <AppShell user={result.user}>
      <div className="space-y-6">
        <DeviceHeader device={result.device} activeTab="location" />
        {fetchError ? (
          <StateNotice variant="error" title="Could not load location" description={fetchError} />
        ) : (
          <LocationSectionView
            device={result.device}
            initialPoints={points}
            endpointAvailable={endpointAvailable}
            devFixturesAllowed={isDevelopmentFixturesEnabled()}
            {...(retentionDays !== undefined ? { retentionDays } : {})}
          />
        )}
      </div>
    </AppShell>
  );
}
