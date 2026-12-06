import nativeUsageStats, {
  type NativeUsageAccessResult,
  type NativeUsageSummaryResult,
  type Spec as UsageStatsSpec,
} from '../specs/NativeUsageStats';
import type {
  LocalAppUsageEntry,
  LocalUsageSummaryResult,
  OpenUsageSettingsResult,
  UsageAccessCheckResult,
  UsageAccessStatus,
  UsageStatsDataStatus,
} from '../types/usageStats';

const MAX_WINDOW_DAYS = 31;
const MAX_WINDOW_MS = MAX_WINDOW_DAYS * 24 * 60 * 60 * 1000;
const MAX_NORMALIZED_APPS = 100;

export interface LocalDayWindow {
  readonly startTimeMs: number;
  readonly endTimeMs: number;
  readonly localDate: string;
}

export function formatLocalDateIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalDayWindow(referenceDate: Date = new Date()): LocalDayWindow {
  const startOfDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0,
  );
  const startTimeMs = startOfDay.getTime();
  // Ensure endTimeMs is strictly greater than startTimeMs right at 00:00:00.000
  const endTimeMs = Math.max(startTimeMs + 1, referenceDate.getTime());

  return {
    startTimeMs,
    endTimeMs,
    localDate: formatLocalDateIso(startOfDay),
  };
}

function normalizePermissionStatus(rawStatus: string): UsageAccessStatus {
  if (rawStatus === 'granted' || rawStatus === 'denied' || rawStatus === 'unavailable') {
    return rawStatus;
  }
  return 'unavailable';
}

function normalizeDataStatus(rawStatus: string, appCount: number): UsageStatsDataStatus {
  if (
    rawStatus === 'partial' ||
    rawStatus === 'permission_required' ||
    rawStatus === 'unavailable'
  ) {
    return rawStatus;
  }
  if (rawStatus === 'empty' || appCount === 0) {
    return 'empty';
  }
  return 'available';
}

function sanitizeAccessResult(raw: NativeUsageAccessResult): UsageAccessCheckResult {
  const status = normalizePermissionStatus(raw.status);
  return {
    status,
    canOpenSettings: Boolean(raw.canOpenSettings),
    checkedAt: raw.checkedAtIso || new Date().toISOString(),
    androidSdkInt:
      typeof raw.androidSdkInt === 'number' && raw.androidSdkInt > 0 ? raw.androidSdkInt : null,
    reason: raw.reason || 'Usage Access status checked.',
  };
}

export function normalizeUsageSummary(
  raw: NativeUsageSummaryResult,
  requestedStartMs: number,
  requestedEndMs: number,
): LocalUsageSummaryResult {
  const permissionStatus = normalizePermissionStatus(raw.permissionStatus);
  const sanitizedApps: LocalAppUsageEntry[] = [];

  for (const item of raw.apps ?? []) {
    if (!item || typeof item.packageName !== 'string' || item.packageName.trim().length === 0) {
      continue;
    }
    const durationMs =
      typeof item.foregroundDurationMs === 'number' && Number.isFinite(item.foregroundDurationMs)
        ? Math.max(0, Math.round(item.foregroundDurationMs))
        : 0;
    if (durationMs <= 0) {
      continue;
    }

    const minutes =
      typeof item.foregroundMinutes === 'number' && Number.isFinite(item.foregroundMinutes)
        ? Math.max(0, Math.round(item.foregroundMinutes))
        : Math.round(durationMs / 60_000);

    sanitizedApps.push({
      packageName: item.packageName.trim(),
      displayName: item.displayName?.trim() || item.packageName.trim(),
      foregroundDurationMs: durationMs,
      foregroundMinutes: minutes,
    });
  }

  sanitizedApps.sort((left, right) => right.foregroundDurationMs - left.foregroundDurationMs);
  const boundedApps = sanitizedApps.slice(0, MAX_NORMALIZED_APPS);

  const computedTotalMs =
    typeof raw.totalForegroundMs === 'number' &&
    Number.isFinite(raw.totalForegroundMs) &&
    raw.totalForegroundMs >= 0
      ? Math.round(raw.totalForegroundMs)
      : boundedApps.reduce((acc, item) => acc + item.foregroundDurationMs, 0);

  const computedTotalMinutes =
    typeof raw.totalForegroundMinutes === 'number' &&
    Number.isFinite(raw.totalForegroundMinutes) &&
    raw.totalForegroundMinutes >= 0
      ? Math.round(raw.totalForegroundMinutes)
      : Math.round(computedTotalMs / 60_000);

  const startMs = Number.isFinite(raw.startTimeMs) ? raw.startTimeMs : requestedStartMs;
  const endMs = Number.isFinite(raw.endTimeMs) ? raw.endTimeMs : requestedEndMs;
  const timezone =
    raw.timezone && raw.timezone.trim().length > 0
      ? raw.timezone.trim()
      : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  return {
    status: normalizeDataStatus(raw.status, boundedApps.length),
    permissionStatus,
    startTimeMs: startMs,
    endTimeMs: endMs,
    localDate: formatLocalDateIso(new Date(startMs)),
    timezone,
    collectedAt: raw.collectedAt || new Date().toISOString(),
    totalForegroundMs: computedTotalMs,
    totalForegroundMinutes: computedTotalMinutes,
    appCount: boundedApps.length,
    apps: boundedApps,
    warningMessage: raw.warningMessage ?? null,
  };
}

export class UsageStatsBridge {
  private readonly nativeModule: UsageStatsSpec | null;

  constructor(nativeModule: UsageStatsSpec | null | undefined = nativeUsageStats) {
    this.nativeModule = nativeModule ?? null;
  }

  isNativeModuleAvailable(): boolean {
    return this.nativeModule !== null;
  }

  async getUsageAccessStatus(): Promise<UsageAccessCheckResult> {
    const nowIso = new Date().toISOString();
    if (!this.nativeModule) {
      return {
        status: 'unavailable',
        canOpenSettings: false,
        checkedAt: nowIso,
        androidSdkInt: null,
        reason: 'Android UsageStats native module is not available in this runtime.',
      };
    }

    try {
      const result = await this.nativeModule.getUsageAccessStatus();
      return sanitizeAccessResult(result);
    } catch {
      return {
        status: 'unavailable',
        canOpenSettings: false,
        checkedAt: nowIso,
        androidSdkInt: null,
        reason: 'Unable to check Android Usage Access permission status.',
      };
    }
  }

  async openUsageAccessSettings(): Promise<OpenUsageSettingsResult> {
    if (!this.nativeModule) {
      return {
        opened: false,
        usedPackageSpecificIntent: false,
        message:
          'Android system settings can only be opened on a physical or emulated Android device.',
      };
    }

    try {
      const result = await this.nativeModule.openUsageAccessSettings();
      return {
        opened: Boolean(result.opened),
        usedPackageSpecificIntent: Boolean(result.usedPackageSpecificIntent),
        message:
          result.message ||
          (result.opened
            ? 'Opened Android Usage Access settings. Enable TogetherTrack there and return to re-check.'
            : 'Could not open Android Usage Access settings automatically.'),
      };
    } catch {
      return {
        opened: false,
        usedPackageSpecificIntent: false,
        message:
          'Could not open Android Usage Access settings. Open Settings > Apps > Special app access > Usage access manually.',
      };
    }
  }

  async queryUsageSummary(
    startTimeMs: number,
    endTimeMs: number,
  ): Promise<LocalUsageSummaryResult> {
    if (
      !Number.isFinite(startTimeMs) ||
      !Number.isFinite(endTimeMs) ||
      startTimeMs < 0 ||
      endTimeMs <= startTimeMs
    ) {
      throw new Error('Usage query requires a valid positive range with endTimeMs > startTimeMs.');
    }

    if (endTimeMs - startTimeMs > MAX_WINDOW_MS) {
      throw new Error(`Usage query range cannot exceed ${MAX_WINDOW_DAYS} days.`);
    }

    const fallbackTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const nowIso = new Date().toISOString();

    if (!this.nativeModule) {
      return {
        status: 'unavailable',
        permissionStatus: 'unavailable',
        startTimeMs,
        endTimeMs,
        localDate: formatLocalDateIso(new Date(startTimeMs)),
        timezone: fallbackTimezone,
        collectedAt: nowIso,
        totalForegroundMs: 0,
        totalForegroundMinutes: 0,
        appCount: 0,
        apps: [],
        warningMessage: 'Usage statistics require the Android native module.',
      };
    }

    try {
      const raw = await this.nativeModule.queryUsageSummary(startTimeMs, endTimeMs);
      return normalizeUsageSummary(raw, startTimeMs, endTimeMs);
    } catch {
      const currentAccess = await this.getUsageAccessStatus();
      const revoked = currentAccess.status === 'denied';
      return {
        status: revoked ? 'permission_required' : 'unavailable',
        permissionStatus: currentAccess.status,
        startTimeMs,
        endTimeMs,
        localDate: formatLocalDateIso(new Date(startTimeMs)),
        timezone: fallbackTimezone,
        collectedAt: nowIso,
        totalForegroundMs: 0,
        totalForegroundMinutes: 0,
        appCount: 0,
        apps: [],
        warningMessage: revoked
          ? 'Usage Access permission is not currently granted.'
          : 'Android did not return usage events for this time range.',
      };
    }
  }
}

export const defaultUsageStatsBridge = new UsageStatsBridge();
