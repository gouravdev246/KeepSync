import { ANDROID_COMPATIBILITY_TARGET } from '@togethertrack/shared-types';

export interface ConsentToggleState {
  readonly usageSharingEnabled: boolean;
  readonly locationSharingEnabled: boolean;
}

/**
 * Per PRD 5.2, all sharing categories remain disabled by default until
 * the device owner reads the disclosure and explicitly opts in.
 */
export const DEFAULT_CONSENT_STATE: ConsentToggleState = {
  usageSharingEnabled: false,
  locationSharingEnabled: false,
} as const;

export const MOBILE_APP_META = {
  name: 'togethertrack-mobile',
  platform: 'android' as const,
  androidSdk: ANDROID_COMPATIBILITY_TARGET,
} as const;

export {
  ConsentController,
  DEFAULT_MOBILE_CONSENT_STATE,
  InMemoryConsentStorageAdapter,
  NativeConsentStorageAdapter,
  canCollectUsageData,
  describeSharingStatus,
} from './services/consentController';
export type { ConsentStorageAdapter, SharingStatusSummary } from './services/consentController';

export {
  UsageStatsBridge,
  defaultUsageStatsBridge,
  formatLocalDateIso,
  getLocalDayWindow,
  normalizeUsageSummary,
} from './services/usageStatsBridge';
export type { LocalDayWindow } from './services/usageStatsBridge';

export {
  InMemorySyncMetadataStorage,
  InMemoryUsageQueueStorage,
  UsageSyncCoordinator,
  UsageSyncQueue,
  assertSecureApiBaseUrl,
  computeExponentialBackoffMs,
  computeSyncFreshness,
  toUpsertUsageDailyPayload,
} from './services/usageSyncService';
export type {
  StoredMobileSyncSession,
  UsageSyncCoordinatorOptions,
} from './services/usageSyncService';

export {
  DEFAULT_MOBILE_API_BASE_URL,
  MobileApiClient,
  MobileApiError,
} from './services/mobileApiClient';
export type {
  MobileApiClientOptions,
  MobileApiSessionAuth,
  TokensRefreshedHandler,
} from './services/mobileApiClient';

export {
  DEFAULT_LOCATION_CADENCE_MINUTES,
  LocationSharingBridge,
  MAX_LOCATION_CADENCE_MINUTES,
  MIN_LOCATION_CADENCE_MINUTES,
  canCollectLocation,
  clampLocationIntervalMinutes,
  computeLocationFreshness,
  defaultLocationSharingBridge,
} from './services/locationSharingService';

export { UsageConsentScreen } from './screens/UsageConsentScreen';
export type { UsageConsentScreenProps } from './screens/UsageConsentScreen';

export type {
  LocationFreshnessEvaluation,
  LocationFreshnessStatus,
  LocationPermissionState,
  LocationPermissionStatus,
  LocationServiceStatusSnapshot,
  LocationSettingsLaunchResult,
} from './types/locationSharing';

export type {
  LocalAppUsageEntry,
  LocalUsageSummaryResult,
  MobileConsentState,
  OpenUsageSettingsResult,
  UsageAccessCheckResult,
  UsageAccessStatus,
  UsageStatsDataStatus,
} from './types/usageStats';

export type {
  QueuedUsageSummary,
  SyncFreshnessEvaluation,
  SyncFreshnessStatus,
  SyncMetadataStorageAdapter,
  SyncRunOutcomeStatus,
  TransportUploadResponse,
  UsageQueueStorageAdapter,
  UsageSyncStatusSnapshot,
  UsageUploadTransport,
} from './types/usageSync';
