export type LocationPermissionState = 'granted_fine' | 'granted_coarse' | 'denied' | 'unavailable';

export interface LocationPermissionStatus {
  readonly state: LocationPermissionState;
  readonly foregroundGranted: boolean;
  readonly coarseOnly: boolean;
  readonly notificationGranted: boolean;
  readonly canOpenSettings: boolean;
  readonly canPrompt: boolean;
  readonly serviceRunning: boolean;
  readonly checkedAt: string;
  readonly androidSdkInt: number | null;
  readonly reason: string;
}

export interface LocationSettingsLaunchResult {
  readonly opened: boolean;
  readonly message: string;
}

export interface LocationServiceStatusSnapshot {
  readonly serviceRunning: boolean;
  readonly intervalMinutes: number;
  readonly pendingCount: number;
  readonly lastRecordedAt: string | null;
  readonly lastUploadedAt: string | null;
  readonly lastError: string | null;
}

export type LocationFreshnessStatus = 'never_shared' | 'recent' | 'stale';

export interface LocationFreshnessEvaluation {
  readonly status: LocationFreshnessStatus;
  readonly label: string;
  readonly ageMinutes: number | null;
  readonly formattedTimestamp: string | null;
}
