import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface NativeLocationPermissionStatus {
  state: string;
  foregroundGranted: boolean;
  coarseOnly: boolean;
  notificationGranted: boolean;
  canOpenSettings: boolean;
  canPrompt: boolean;
  serviceRunning: boolean;
  checkedAtIso: string;
  androidSdkInt: number;
  reason: string;
}

export interface NativeLocationSettingsResult {
  opened: boolean;
  message: string;
}

export interface NativeLocationServiceStatus {
  serviceRunning: boolean;
  intervalMinutes: number;
  pendingCount: number;
  lastRecordedAt: string | null;
  lastUploadedAt: string | null;
  lastError: string | null;
}

export interface Spec extends TurboModule {
  getLocationPermissionStatus(): Promise<NativeLocationPermissionStatus>;
  explainAndRequestForegroundPermission(): Promise<NativeLocationPermissionStatus>;
  openAppLocationSettings(): Promise<NativeLocationSettingsResult>;
  startLocationSharing(
    apiBaseUrl: string,
    deviceId: string,
    accessToken: string,
    refreshToken: string,
    intervalMinutes: number,
  ): Promise<NativeLocationServiceStatus>;
  stopLocationSharing(): Promise<NativeLocationServiceStatus>;
  getLocationSharingStatus(): Promise<NativeLocationServiceStatus>;
  flushPendingLocationPoints(): Promise<NativeLocationServiceStatus>;
}

export default TurboModuleRegistry.get<Spec>('TogetherTrackLocationSharing');
