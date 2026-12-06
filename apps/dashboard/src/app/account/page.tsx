import { AccountPrivacyPanel } from '@/components/AccountPrivacyPanel';
import { AppShell } from '@/components/AppShell';
import { requireServerSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function AccountPrivacyPage() {
  const { user, accessToken, apiClient } = await requireServerSession('/account');

  const devices = await apiClient.listDevices(accessToken).catch(() => []);
  const ownedDevicesCount = devices.filter((d) => d.accessRole === 'owner').length;
  const viewerDevicesCount = devices.filter((d) => d.accessRole === 'viewer').length;

  return (
    <AppShell user={user}>
      <AccountPrivacyPanel
        user={user}
        ownedDevicesCount={ownedDevicesCount}
        viewerDevicesCount={viewerDevicesCount}
      />
    </AppShell>
  );
}
