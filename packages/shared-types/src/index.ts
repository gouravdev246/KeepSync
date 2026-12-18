export {
  API_ERROR_CODES,
  isApiErrorResponse,
  type ApiError,
  type ApiErrorCode,
  type ApiErrorResponse,
  type ApiResponse,
  type ApiSuccessResponse,
  type HealthStatus,
} from './api.js';

export {
  ANDROID_COMPATIBILITY_TARGET,
  CONSENT_EVENT_TYPES,
  DEVICE_PLATFORMS,
  DEVICE_SHARE_STATUSES,
  RETENTION_BOUNDS,
  RETENTION_DEFAULTS,
  SHARE_SCOPES,
  USER_ROLES,
  type ConsentEventType,
  type DevicePlatform,
  type DeviceShareStatus,
  type ShareScope,
  type UserRole,
} from './domain.js';

export type {
  AuthSessionResponse,
  AuthTokenPair,
  LoginRequest,
  LogoutRequest,
  LogoutResponse,
  PublicUser,
  RefreshTokenRequest,
  RegisterRequest,
} from './auth.js';

export type {
  AcceptPairingRequest,
  ConsentEventRecord,
  DeviceShareSummary,
  DeviceSummary,
  PairingAcceptResponse,
  PairingCodeResponse,
  RegisterDeviceRequest,
  UpdateDeviceBatteryRequest,
  UpdateDeviceRequest,
  UpdateDeviceShareRequest,
} from './device.js';

export type {
  CreateLocationPointRequest,
  DeleteLocationHistoryResponse,
  LocationHistoryQueryParams,
  LocationPointRecord,
  UpsertUsageDailyRequest,
  UsageAppEntry,
  UsageDailyQueryParams,
  UsageDailyRecord,
} from './telemetry.js';

export type {
  AccountExportBundle,
  DeleteAccountRequest,
  DeleteAccountResponse,
  DeleteDeviceDataResponse,
  DeleteUsageHistoryResponse,
  DeviceExportBundle,
  ViewerShareExportEntry,
} from './privacy.js';
