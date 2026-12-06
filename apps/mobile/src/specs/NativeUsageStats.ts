import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface NativeUsageAccessResult {
  status: string;
  canOpenSettings: boolean;
  checkedAtIso: string;
  androidSdkInt: number;
  reason: string;
}

export interface NativeOpenSettingsResult {
  opened: boolean;
  usedPackageSpecificIntent: boolean;
  message: string;
}

export interface NativeUsageAppItem {
  packageName: string;
  displayName: string;
  foregroundDurationMs: number;
  foregroundMinutes: number;
}

export interface NativeUsageSummaryResult {
  status: string;
  permissionStatus: string;
  startTimeMs: number;
  endTimeMs: number;
  timezone: string;
  collectedAt: string;
  totalForegroundMs: number;
  totalForegroundMinutes: number;
  appCount: number;
  apps: Array<NativeUsageAppItem>;
  warningMessage: string | null;
}

export interface Spec extends TurboModule {
  getUsageAccessStatus(): Promise<NativeUsageAccessResult>;
  openUsageAccessSettings(): Promise<NativeOpenSettingsResult>;
  queryUsageSummary(startTimeMs: number, endTimeMs: number): Promise<NativeUsageSummaryResult>;
}

export default TurboModuleRegistry.get<Spec>('TogetherTrackUsageStats');
