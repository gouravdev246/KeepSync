import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface NativeSyncStatus {
  configured: boolean;
  periodicScheduled: boolean;
  autoSyncEnabled: boolean;
  pendingCount: number;
  lastSuccessfulSyncAt: string | null;
  lastSyncAttemptAt: string | null;
  lastSyncError: string | null;
}

export interface NativeSyncSession {
  configured: boolean;
  apiBaseUrl: string | null;
  deviceId: string | null;
  accessToken: string | null;
  refreshToken: string | null;
}

export interface Spec extends TurboModule {
  configureSyncSession(
    apiBaseUrl: string,
    deviceId: string,
    accessToken: string,
    refreshToken: string,
  ): Promise<NativeSyncStatus>;
  saveSyncSession(
    apiBaseUrl: string,
    deviceId: string,
    accessToken: string,
    refreshToken: string,
  ): Promise<NativeSyncStatus>;
  getSyncSession(): Promise<NativeSyncSession>;
  refreshSyncSession(): Promise<NativeSyncSession>;
  setAutoSyncEnabled(enabled: boolean): Promise<NativeSyncStatus>;
  isBatteryOptimizationIgnored(): Promise<boolean>;
  openBatteryOptimizationSettings(): Promise<boolean>;
  triggerOpportunisticSync(): Promise<NativeSyncStatus>;
  getSyncStatus(): Promise<NativeSyncStatus>;
  clearSyncState(): Promise<NativeSyncStatus>;
  clearAccountSession(): Promise<NativeSyncStatus>;
}

export default TurboModuleRegistry.get<Spec>('TogetherTrackUsageSync');
