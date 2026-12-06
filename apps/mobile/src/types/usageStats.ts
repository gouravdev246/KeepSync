export type UsageAccessStatus = 'granted' | 'denied' | 'unavailable';

export interface UsageAccessCheckResult {
  readonly status: UsageAccessStatus;
  readonly canOpenSettings: boolean;
  readonly checkedAt: string;
  readonly androidSdkInt: number | null;
  readonly reason: string;
}

export interface OpenUsageSettingsResult {
  readonly opened: boolean;
  readonly usedPackageSpecificIntent: boolean;
  readonly message: string;
}

export type UsageStatsDataStatus =
  'available' | 'empty' | 'partial' | 'permission_required' | 'unavailable';

export interface LocalAppUsageEntry {
  readonly packageName: string;
  readonly displayName: string;
  readonly foregroundDurationMs: number;
  readonly foregroundMinutes: number;
}

export interface LocalUsageSummaryResult {
  readonly status: UsageStatsDataStatus;
  readonly permissionStatus: UsageAccessStatus;
  readonly startTimeMs: number;
  readonly endTimeMs: number;
  readonly localDate: string;
  readonly timezone: string;
  readonly collectedAt: string;
  readonly totalForegroundMs: number;
  readonly totalForegroundMinutes: number;
  readonly appCount: number;
  readonly apps: readonly LocalAppUsageEntry[];
  readonly warningMessage: string | null;
}

export interface MobileConsentState {
  readonly disclosureAcceptedAt: string | null;
  readonly usageSharingEnabled: boolean;
  readonly locationSharingEnabled: boolean;
  readonly sharingPaused: boolean;
  readonly updatedAt: string | null;
}
