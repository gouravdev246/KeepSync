import { AppShell } from '@/components/AppShell';
import { DevicesWorkspace } from '@/components/DevicesWorkspace';
import { StateNotice } from '@/components/StatusPrimitives';
import { ApiClientError } from '@/lib/apiClient';
import { requireServerSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function DevicesPage() {
  const { user, accessToken, apiClient } = await requireServerSession('/devices');

  let devicesError: string | null = null;
  let devices = [] as Awaited<ReturnType<typeof apiClient.listDevices>>;

  try {
    devices = await apiClient.listDevices(accessToken);
  } catch (err) {
    devicesError =
      err instanceof ApiClientError ? err.message : 'Unable to load devices from the API.';
  }

  return (
    <AppShell user={user}>
      {devicesError ? (
        <StateNotice variant="error" title="Could not load devices" description={devicesError} />
      ) : (
        <DevicesWorkspace
          initialDevices={devices}
          canRegisterDevice={user.roles.includes('sharer')}
          canAcceptPairing={user.roles.includes('viewer')}
        />
      )}
    </AppShell>
  );
}
