import { AppShell } from '@/components/AppShell';
import { DeviceHeader } from '@/components/DeviceHeader';
import { StateNotice } from '@/components/StatusPrimitives';
import { UsageSectionView } from '@/components/UsageSectionView';
import { ApiClientError } from '@/lib/apiClient';
import { loadDeviceForPage } from '@/lib/devicePageLoader';
import { isDevelopmentFixturesEnabled } from '@/lib/env';
import { resolveDeviceViewerCapabilities } from '@/lib/freshness';

export const dynamic = 'force-dynamic';

export default async function DeviceUsagePage({
  params,
}: {
  params: Promise<{ deviceId: string }>;
}) {
  const { deviceId } = await params;
  const result = await loadDeviceForPage(deviceId, `/devices/${deviceId}/usage`);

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
  let summaries = [] as Awaited<ReturnType<typeof result.apiClient.getUsageDaily>>['summaries'];
  let endpointAvailable = false;
  let retentionDays: number | undefined;
  let fetchError: string | null = null;

  if (capabilities.canViewUsage) {
    try {
      const usageRes = await result.apiClient.getUsageDaily(result.accessToken, deviceId, {
        days: 30,
      });
      summaries = usageRes.summaries;
      endpointAvailable = usageRes.endpointAvailable;
      retentionDays = usageRes.retentionDays;
    } catch (err) {
      fetchError =
        err instanceof ApiClientError ? err.message : 'Unable to load screen-time summaries.';
    }
  }

  return (
    <AppShell user={result.user}>
      <div className="space-y-6">
        <DeviceHeader device={result.device} activeTab="usage" />
        {fetchError ? (
          <StateNotice
            variant="error"
            title="Could not load screen time"
            description={fetchError}
          />
        ) : (
          <UsageSectionView
            device={result.device}
            initialSummaries={summaries}
            endpointAvailable={endpointAvailable}
            devFixturesAllowed={isDevelopmentFixturesEnabled()}
            {...(retentionDays !== undefined ? { retentionDays } : {})}
          />
        )}
      </div>
    </AppShell>
  );
}
