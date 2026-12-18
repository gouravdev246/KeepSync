import type { ConsentEventType, DevicePlatform, DeviceShareStatus, ShareScope } from './domain.js';

export interface DeviceSummary {
  id: string;
  ownerUserId: string;
  platform: DevicePlatform;
  deviceLabel: string;
  appVersion: string;
  sharingPaused: boolean;
  enabledScopes: readonly ShareScope[];
  usageRetentionDays?: number;
  locationRetentionDays?: number;
  batteryLevel?: number | null;
  batteryCharging?: boolean | null;
  batteryUpdatedAt?: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  unlinkedAt: string | null;
  accessRole: 'owner' | 'viewer';
  viewerShare?: {
    shareId: string;
    status: DeviceShareStatus;
    scopes: readonly ShareScope[];
    consentedAt: string | null;
  };
}

export interface DeviceShareSummary {
  id: string;
  deviceId: string;
  viewerUserId: string;
  viewerEmail?: string;
  status: DeviceShareStatus;
  scopes: readonly ShareScope[];
  requestedAt: string;
  consentedAt: string | null;
  revokedAt: string | null;
}

export interface PairingCodeResponse {
  deviceId: string;
  pairingCode: string;
  qrPayload: string;
  expiresAt: string;
  expiresInSeconds: number;
}

export interface PairingAcceptResponse {
  share: DeviceShareSummary;
  device: {
    id: string;
    deviceLabel: string;
    platform: DevicePlatform;
  };
  awaitingOwnerConfirmation: boolean;
}

export interface ConsentEventRecord {
  id: string;
  deviceId: string;
  shareId: string | null;
  actorUserId: string;
  targetViewerUserId: string | null;
  eventType: ConsentEventType;
  scopes: readonly ShareScope[];
  createdAt: string;
}

export interface RegisterDeviceRequest {
  platform: DevicePlatform;
  deviceLabel: string;
  appVersion: string;
}

export interface UpdateDeviceRequest {
  deviceLabel?: string;
  appVersion?: string;
  sharingPaused?: boolean;
  enabledScopes?: readonly ShareScope[];
  usageRetentionDays?: number;
  locationRetentionDays?: number;
}

export interface UpdateDeviceBatteryRequest {
  batteryLevel: number;
  batteryCharging?: boolean;
}

export interface AcceptPairingRequest {
  code: string;
}

export interface UpdateDeviceShareRequest {
  status?: 'active' | 'revoked';
  scopes?: readonly ShareScope[];
}
