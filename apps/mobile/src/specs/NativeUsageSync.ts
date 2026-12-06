import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface NativeSyncStatus {
  configured: boolean;
  periodicScheduled: boolean;
  pendingCount: number;
  lastSuccessfulSyncAt: string | null;
  lastSyncAttemptAt: string | null;
  lastSyncError: string | null;
}

export interface Spec extends TurboModule {
  configureSyncSession(
    apiBaseUrl: string,
    deviceId: string,
    accessToken: string,
    refreshToken: string,
  ): Promise<NativeSyncStatus>;
  triggerOpportunisticSync(): Promise<NativeSyncStatus>;
  getSyncStatus(): Promise<NativeSyncStatus>;
  clearSyncState(): Promise<NativeSyncStatus>;
}

export default TurboModuleRegistry.get<Spec>('TogetherTrackUsageSync');
