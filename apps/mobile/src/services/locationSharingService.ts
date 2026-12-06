import nativeLocationSharing, {
  type NativeLocationPermissionStatus,
  type NativeLocationServiceStatus,
  type Spec as NativeLocationSpec,
} from '../specs/NativeLocationSharing';
import type {
  LocationFreshnessEvaluation,
  LocationPermissionState,
  LocationPermissionStatus,
  LocationServiceStatusSnapshot,
  LocationSettingsLaunchResult,
} from '../types/locationSharing';
import type { MobileConsentState } from '../types/usageStats';
import { assertSecureApiBaseUrl } from './usageSyncService';

export const MIN_LOCATION_CADENCE_MINUTES = 15;
export const DEFAULT_LOCATION_CADENCE_MINUTES = 20;
export const MAX_LOCATION_CADENCE_MINUTES = 60;
const STALE_LOCATION_THRESHOLD_MINUTES = 60;

export function clampLocationIntervalMinutes(rawMinutes?: number): number {
  if (rawMinutes === undefined || !Number.isFinite(rawMinutes)) {
    return DEFAULT_LOCATION_CADENCE_MINUTES;
  }
  const rounded = Math.round(rawMinutes);
  return Math.min(MAX_LOCATION_CADENCE_MINUTES, Math.max(MIN_LOCATION_CADENCE_MINUTES, rounded));
}

export function canCollectLocation(
  consent: MobileConsentState,
  permission: Pick<LocationPermissionStatus, 'foregroundGranted'>,
): boolean {
  return (
    consent.disclosureAcceptedAt !== null &&
    consent.locationSharingEnabled &&
    !consent.sharingPaused &&
    permission.foregroundGranted
  );
}

export function computeLocationFreshness(
  lastRecordedAt: string | null,
  now: Date = new Date(),
  timeZone?: string,
): LocationFreshnessEvaluation {
  if (!lastRecordedAt) {
    return {
      status: 'never_shared',
      label: 'Location sharing off / awaiting first shared point',
      ageMinutes: null,
      formattedTimestamp: null,
    };
  }

  const parsed = new Date(lastRecordedAt);
  if (Number.isNaN(parsed.getTime())) {
    return {
      status: 'never_shared',
      label: 'Location sharing off / awaiting first shared point',
      ageMinutes: null,
      formattedTimestamp: null,
    };
  }

  const formattedTimestamp = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(parsed);

  const ageMinutes = Math.max(0, Math.floor((now.getTime() - parsed.getTime()) / 60_000));
  if (ageMinutes > STALE_LOCATION_THRESHOLD_MINUTES) {
    const hours = Math.floor(ageMinutes / 60);
    return {
      status: 'stale',
      label: `Last-known location stale (${hours}h ago) — do not treat as live`,
      ageMinutes,
      formattedTimestamp,
    };
  }

  const ageText = ageMinutes === 0 ? 'just now' : `${ageMinutes}m ago`;
  return {
    status: 'recent',
    label: `Last shared ${ageText}`,
    ageMinutes,
    formattedTimestamp,
  };
}

function normalizePermissionState(raw: string): LocationPermissionState {
  if (raw === 'granted_fine' || raw === 'granted_coarse' || raw === 'denied') {
    return raw;
  }
  return 'unavailable';
}

function mapPermissionStatus(raw: NativeLocationPermissionStatus): LocationPermissionStatus {
  const state = normalizePermissionState(raw.state);
  return {
    state,
    foregroundGranted: Boolean(raw.foregroundGranted),
    coarseOnly: Boolean(raw.coarseOnly),
    notificationGranted: Boolean(raw.notificationGranted),
    canOpenSettings: Boolean(raw.canOpenSettings),
    canPrompt: Boolean(raw.canPrompt),
    serviceRunning: Boolean(raw.serviceRunning),
    checkedAt: raw.checkedAtIso || new Date().toISOString(),
    androidSdkInt:
      typeof raw.androidSdkInt === 'number' && raw.androidSdkInt > 0 ? raw.androidSdkInt : null,
    reason: raw.reason || 'Location permission status checked.',
  };
}

function mapServiceStatus(raw: NativeLocationServiceStatus): LocationServiceStatusSnapshot {
  return {
    serviceRunning: Boolean(raw.serviceRunning),
    intervalMinutes: clampLocationIntervalMinutes(raw.intervalMinutes),
    pendingCount: Math.max(0, Math.round(raw.pendingCount ?? 0)),
    lastRecordedAt: raw.lastRecordedAt ?? null,
    lastUploadedAt: raw.lastUploadedAt ?? null,
    lastError: raw.lastError ?? null,
  };
}

export class LocationSharingBridge {
  private readonly nativeModule: NativeLocationSpec | null;

  constructor(nativeModule: NativeLocationSpec | null | undefined = nativeLocationSharing) {
    this.nativeModule = nativeModule ?? null;
  }

  isNativeModuleAvailable(): boolean {
    return this.nativeModule !== null;
  }

  async getPermissionStatus(): Promise<LocationPermissionStatus> {
    const nowIso = new Date().toISOString();
    if (!this.nativeModule) {
      return {
        state: 'unavailable',
        foregroundGranted: false,
        coarseOnly: false,
        notificationGranted: false,
        canOpenSettings: false,
        canPrompt: false,
        serviceRunning: false,
        checkedAt: nowIso,
        androidSdkInt: null,
        reason: 'Android LocationSharing native module is unavailable in this runtime.',
      };
    }

    try {
      const res = await this.nativeModule.getLocationPermissionStatus();
      return mapPermissionStatus(res);
    } catch {
      return {
        state: 'unavailable',
        foregroundGranted: false,
        coarseOnly: false,
        notificationGranted: false,
        canOpenSettings: false,
        canPrompt: false,
        serviceRunning: false,
        checkedAt: nowIso,
        androidSdkInt: null,
        reason: 'Unable to check Android foreground location permission status.',
      };
    }
  }

  async requestForegroundPermissionAfterDisclosure(
    disclosureAcceptedAt: string | null,
  ): Promise<LocationPermissionStatus> {
    if (!disclosureAcceptedAt) {
      throw new Error(
        'Review and accept the Prominent Disclosure before requesting Android location permission.',
      );
    }

    if (!this.nativeModule) {
      return this.getPermissionStatus();
    }

    try {
      const res = await this.nativeModule.explainAndRequestForegroundPermission();
      return mapPermissionStatus(res);
    } catch {
      return this.getPermissionStatus();
    }
  }

  async openAppLocationSettings(): Promise<LocationSettingsLaunchResult> {
    if (!this.nativeModule) {
      return {
        opened: false,
        message: 'App Settings can only be opened on an Android device.',
      };
    }

    try {
      const res = await this.nativeModule.openAppLocationSettings();
      return {
        opened: Boolean(res.opened),
        message:
          res.message ||
          'Opened TogetherTrack app permissions settings. Grant Location there and return.',
      };
    } catch {
      return {
        opened: false,
        message: 'Could not open Android App Settings automatically.',
      };
    }
  }

  async startLocationSharing(params: {
    apiBaseUrl: string;
    deviceId: string;
    accessToken: string;
    refreshToken: string;
    intervalMinutes?: number;
  }): Promise<LocationServiceStatusSnapshot> {
    const validatedUrl = assertSecureApiBaseUrl(params.apiBaseUrl);
    const interval = clampLocationIntervalMinutes(params.intervalMinutes);
    if (!this.nativeModule) {
      return {
        serviceRunning: false,
        intervalMinutes: interval,
        pendingCount: 0,
        lastRecordedAt: null,
        lastUploadedAt: null,
        lastError: 'Location foreground service requires an Android runtime.',
      };
    }

    const res = await this.nativeModule.startLocationSharing(
      validatedUrl,
      params.deviceId,
      params.accessToken,
      params.refreshToken,
      interval,
    );
    return mapServiceStatus(res);
  }

  async stopLocationSharing(): Promise<LocationServiceStatusSnapshot> {
    if (!this.nativeModule) {
      return {
        serviceRunning: false,
        intervalMinutes: DEFAULT_LOCATION_CADENCE_MINUTES,
        pendingCount: 0,
        lastRecordedAt: null,
        lastUploadedAt: null,
        lastError: null,
      };
    }

    const res = await this.nativeModule.stopLocationSharing();
    return mapServiceStatus(res);
  }

  async getServiceStatus(): Promise<LocationServiceStatusSnapshot> {
    if (!this.nativeModule) {
      return {
        serviceRunning: false,
        intervalMinutes: DEFAULT_LOCATION_CADENCE_MINUTES,
        pendingCount: 0,
        lastRecordedAt: null,
        lastUploadedAt: null,
        lastError: null,
      };
    }

    const res = await this.nativeModule.getLocationSharingStatus();
    return mapServiceStatus(res);
  }

  async flushPendingLocationPoints(): Promise<LocationServiceStatusSnapshot> {
    if (!this.nativeModule) {
      return this.getServiceStatus();
    }
    const res = await this.nativeModule.flushPendingLocationPoints();
    return mapServiceStatus(res);
  }
}

export const defaultLocationSharingBridge = new LocationSharingBridge();
