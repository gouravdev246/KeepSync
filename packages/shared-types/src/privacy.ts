import type { PublicUser } from './auth.js';
import type { ConsentEventRecord, DeviceShareSummary, DeviceSummary } from './device.js';
import type { DevicePlatform } from './domain.js';
import type { LocationPointRecord, UsageDailyRecord } from './telemetry.js';

export interface DeleteUsageHistoryResponse {
  deletedCount: number;
}

export interface DeleteDeviceDataResponse {
  deviceId: string;
  usageDeletedCount: number;
  locationDeletedCount: number;
}

export interface DeviceExportBundle {
  exportedAt: string;
  device: DeviceSummary;
  shares: readonly DeviceShareSummary[];
  consentEvents: readonly ConsentEventRecord[];
  usageDaily: readonly UsageDailyRecord[];
  locationHistory: readonly LocationPointRecord[];
}

export interface ViewerShareExportEntry {
  deviceId: string;
  deviceLabel: string;
  platform: DevicePlatform;
  share: DeviceShareSummary;
}

export interface AccountExportBundle {
  exportedAt: string;
  user: PublicUser;
  devices: readonly DeviceExportBundle[];
  viewerShares: readonly ViewerShareExportEntry[];
}

export interface DeleteAccountRequest {
  password: string;
}

export interface DeleteAccountResponse {
  deleted: boolean;
  deletedDevicesCount: number;
  deletedUsageRecordsCount: number;
  deletedLocationPointsCount: number;
  revokedSharesCount: number;
}
