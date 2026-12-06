export interface UsageAppEntry {
  packageName: string;
  displayName: string;
  foregroundMinutes: number;
}

export interface UsageDailyRecord {
  id: string;
  deviceId: string;
  localDate: string;
  timezone: string;
  totalForegroundMinutes: number;
  apps: readonly UsageAppEntry[];
  collectedAt: string;
  uploadedAt: string;
}

export interface UpsertUsageDailyRequest {
  localDate: string;
  timezone: string;
  totalForegroundMinutes: number;
  apps: readonly UsageAppEntry[];
  collectedAt: string;
}

export interface UsageDailyQueryParams {
  from?: string;
  to?: string;
  days?: number;
}

export interface LocationPointRecord {
  id: string;
  deviceId: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  recordedAt: string;
  uploadedAt: string;
}

export interface CreateLocationPointRequest {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  recordedAt: string;
}

export interface LocationHistoryQueryParams {
  from?: string;
  to?: string;
  limit?: number;
}

export interface DeleteLocationHistoryResponse {
  deletedCount: number;
}
