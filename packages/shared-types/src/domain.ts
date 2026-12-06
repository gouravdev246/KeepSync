export const USER_ROLES = ['sharer', 'viewer'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const DEVICE_PLATFORMS = ['android'] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

export const SHARE_SCOPES = ['usage', 'location'] as const;
export type ShareScope = (typeof SHARE_SCOPES)[number];

export const DEVICE_SHARE_STATUSES = ['pending', 'active', 'revoked'] as const;
export type DeviceShareStatus = (typeof DEVICE_SHARE_STATUSES)[number];

export const CONSENT_EVENT_TYPES = [
  'share_requested',
  'share_confirmed',
  'scopes_updated',
  'share_revoked',
  'device_unlinked',
  'sharing_paused',
  'sharing_resumed',
  'retention_updated',
  'data_deleted',
  'data_exported',
] as const;
export type ConsentEventType = (typeof CONSENT_EVENT_TYPES)[number];

export const RETENTION_DEFAULTS = {
  usageDays: 30,
  locationDays: 7,
} as const;

export const RETENTION_BOUNDS = {
  usageMinDays: 1,
  usageMaxDays: 365,
  locationMinDays: 1,
  locationMaxDays: 90,
} as const;

export const ANDROID_COMPATIBILITY_TARGET = {
  minSdkVersion: 24,
  recommendedMinSdkVersion: 26,
  targetSdkVersion: 36,
  compileSdkVersion: 36,
} as const;
