import type { UpsertUsageDailyRequest } from '@togethertrack/shared-types';
import nativeUsageSync, { type Spec as NativeUsageSyncSpec } from '../specs/NativeUsageSync';
import type { LocalUsageSummaryResult } from '../types/usageStats';
import type {
  QueuedUsageSummary,
  SyncFreshnessEvaluation,
  SyncMetadataStorageAdapter,
  SyncRunOutcomeStatus,
  UsageQueueStorageAdapter,
  UsageSyncStatusSnapshot,
  UsageUploadTransport,
} from '../types/usageSync';
import { type ConsentController, canCollectUsageData } from './consentController';
import { type UsageStatsBridge, getLocalDayWindow } from './usageStatsBridge';

const DEFAULT_MAX_QUEUE_ITEMS = 30;
const DEFAULT_BASE_BACKOFF_MS = 30_000;
const DEFAULT_MAX_BACKOFF_MS = 3_600_000;
const STALE_SYNC_THRESHOLD_MINUTES = 360; // 6h window aligned with deferrable WorkManager sync.
const LOCAL_DEV_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);

export function assertSecureApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('API base URL is invalid.');
  }

  const isLocalHttp = parsed.protocol === 'http:' && LOCAL_DEV_HOSTS.has(parsed.hostname);
  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('HTTPS is required for non-local TogetherTrack API communication.');
  }
  return trimmed;
}

export function computeExponentialBackoffMs(
  attemptNumber: number,
  baseDelayMs: number = DEFAULT_BASE_BACKOFF_MS,
  maxDelayMs: number = DEFAULT_MAX_BACKOFF_MS,
): number {
  const safeAttempt = Math.max(1, Math.floor(attemptNumber));
  const multiplier = Math.pow(2, safeAttempt - 1);
  return Math.min(maxDelayMs, baseDelayMs * multiplier);
}

export function computeSyncFreshness(
  lastSuccessfulSyncAt: string | null,
  now: Date = new Date(),
  timeZone?: string,
): SyncFreshnessEvaluation {
  if (!lastSuccessfulSyncAt) {
    return {
      status: 'never_synced',
      label: 'Never synced — awaiting first upload',
      ageMinutes: null,
      formattedTimestamp: null,
    };
  }

  const parsed = new Date(lastSuccessfulSyncAt);
  if (Number.isNaN(parsed.getTime())) {
    return {
      status: 'never_synced',
      label: 'Never synced — awaiting first upload',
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
  if (ageMinutes > STALE_SYNC_THRESHOLD_MINUTES) {
    const hours = Math.floor(ageMinutes / 60);
    return {
      status: 'stale',
      label: `Sync stale (${hours}h ago) — WorkManager syncs opportunistically and Doze/battery settings may delay background runs`,
      ageMinutes,
      formattedTimestamp,
    };
  }

  const ageText = ageMinutes === 0 ? 'just now' : `${ageMinutes}m ago`;
  return {
    status: 'synced',
    label: `Last synced ${ageText}`,
    ageMinutes,
    formattedTimestamp,
  };
}

export function toUpsertUsageDailyPayload(
  summary: LocalUsageSummaryResult,
): UpsertUsageDailyRequest {
  return {
    localDate: summary.localDate,
    timezone: summary.timezone,
    totalForegroundMinutes: summary.totalForegroundMinutes,
    apps: summary.apps.map((entry) => ({
      packageName: entry.packageName,
      displayName: entry.displayName,
      foregroundMinutes: entry.foregroundMinutes,
    })),
    collectedAt: summary.collectedAt,
  };
}

export class InMemoryUsageQueueStorage implements UsageQueueStorageAdapter {
  private items: QueuedUsageSummary[] = [];

  async loadAll(): Promise<readonly QueuedUsageSummary[]> {
    return this.items.map((item) => ({ ...item }));
  }

  async saveAll(items: readonly QueuedUsageSummary[]): Promise<void> {
    this.items = items.map((item) => ({ ...item }));
  }

  async clear(): Promise<void> {
    this.items = [];
  }
}

export class InMemorySyncMetadataStorage implements SyncMetadataStorageAdapter {
  private current: {
    lastSuccessfulSyncAt: string | null;
    lastSyncAttemptAt: string | null;
    lastSyncError: string | null;
    lastOutcomeStatus: SyncRunOutcomeStatus | null;
  } | null = null;

  async load() {
    return this.current ? { ...this.current } : null;
  }

  async save(meta: {
    lastSuccessfulSyncAt: string | null;
    lastSyncAttemptAt: string | null;
    lastSyncError: string | null;
    lastOutcomeStatus: SyncRunOutcomeStatus | null;
  }): Promise<void> {
    this.current = { ...meta };
  }

  async clear(): Promise<void> {
    this.current = null;
  }
}

export class UsageSyncQueue {
  private readonly storage: UsageQueueStorageAdapter;
  private readonly maxItems: number;

  constructor(
    storage: UsageQueueStorageAdapter = new InMemoryUsageQueueStorage(),
    maxItems: number = DEFAULT_MAX_QUEUE_ITEMS,
  ) {
    this.storage = storage;
    this.maxItems = maxItems;
  }

  async enqueueOrDeduplicate(
    deviceId: string,
    payload: UpsertUsageDailyRequest,
    now: Date = new Date(),
  ): Promise<readonly QueuedUsageSummary[]> {
    const existing = [...(await this.storage.loadAll())];
    const index = existing.findIndex(
      (item) => item.deviceId === deviceId && item.payload.localDate === payload.localDate,
    );

    if (index >= 0) {
      const current = existing[index];
      if (current && current.payload.collectedAt > payload.collectedAt) {
        // Monotonic guard: keep newer snapshot on out-of-order enqueue.
        return existing;
      }
      existing[index] = {
        deviceId,
        payload,
        enqueuedAt: now.toISOString(),
        attempts: current?.attempts ?? 0,
        nextAttemptAtMs: current?.nextAttemptAtMs ?? now.getTime(),
        lastError: current?.lastError ?? null,
      };
    } else {
      existing.push({
        deviceId,
        payload,
        enqueuedAt: now.toISOString(),
        attempts: 0,
        nextAttemptAtMs: now.getTime(),
        lastError: null,
      });
    }

    existing.sort((left, right) => left.payload.localDate.localeCompare(right.payload.localDate));
    const trimmed =
      existing.length > this.maxItems ? existing.slice(existing.length - this.maxItems) : existing;

    await this.storage.saveAll(trimmed);
    return trimmed;
  }

  async markAttemptFailed(
    deviceId: string,
    localDate: string,
    errorMessage: string,
    now: Date = new Date(),
  ): Promise<void> {
    const items = [...(await this.storage.loadAll())];
    const index = items.findIndex(
      (item) => item.deviceId === deviceId && item.payload.localDate === localDate,
    );
    const current = items[index];
    if (index < 0 || !current) {
      return;
    }

    const nextAttempts = current.attempts + 1;
    const delayMs = computeExponentialBackoffMs(nextAttempts);
    items[index] = {
      ...current,
      attempts: nextAttempts,
      nextAttemptAtMs: now.getTime() + delayMs,
      lastError: errorMessage,
    };

    await this.storage.saveAll(items);
  }

  async remove(deviceId: string, localDate: string): Promise<void> {
    const items = await this.storage.loadAll();
    const remaining = items.filter(
      (item) => !(item.deviceId === deviceId && item.payload.localDate === localDate),
    );
    await this.storage.saveAll(remaining);
  }

  async listDue(now: Date = new Date()): Promise<QueuedUsageSummary[]> {
    const items = await this.storage.loadAll();
    const nowMs = now.getTime();
    return items.filter((item) => item.nextAttemptAtMs <= nowMs);
  }

  async listAll(): Promise<readonly QueuedUsageSummary[]> {
    return this.storage.loadAll();
  }

  async clear(): Promise<void> {
    await this.storage.clear();
  }
}

export interface UsageSyncCoordinatorOptions {
  usageStatsBridge: UsageStatsBridge;
  consentController: ConsentController;
  queue?: UsageSyncQueue;
  metadataStorage?: SyncMetadataStorageAdapter;
  transport?: UsageUploadTransport;
  nativeSyncModule?: NativeUsageSyncSpec | null;
  deviceId?: string | null;
}

export interface StoredMobileSyncSession {
  apiBaseUrl: string;
  deviceId: string | null;
  accessToken: string;
  refreshToken: string;
}

export class UsageSyncCoordinator {
  private readonly usageStatsBridge: UsageStatsBridge;
  private readonly consentController: ConsentController;
  private readonly queue: UsageSyncQueue;
  private readonly metadataStorage: SyncMetadataStorageAdapter;
  private readonly transport: UsageUploadTransport | null;
  private readonly nativeSyncModule: NativeUsageSyncSpec | null;
  private configuredDeviceId: string | null;
  private storedSession: StoredMobileSyncSession | null = null;
  private autoSyncEnabledState = true;

  constructor(options: UsageSyncCoordinatorOptions) {
    this.usageStatsBridge = options.usageStatsBridge;
    this.consentController = options.consentController;
    this.queue = options.queue ?? new UsageSyncQueue();
    this.metadataStorage = options.metadataStorage ?? new InMemorySyncMetadataStorage();
    this.transport = options.transport ?? null;
    this.nativeSyncModule =
      options.nativeSyncModule !== undefined ? options.nativeSyncModule : (nativeUsageSync ?? null);
    this.configuredDeviceId = options.deviceId ?? null;
  }

  setDeviceId(deviceId: string | null): void {
    this.configuredDeviceId = deviceId;
  }

  async saveSession(session: StoredMobileSyncSession): Promise<UsageSyncStatusSnapshot> {
    const validatedUrl = assertSecureApiBaseUrl(session.apiBaseUrl);
    const normalized: StoredMobileSyncSession = {
      apiBaseUrl: validatedUrl,
      deviceId: session.deviceId ? session.deviceId.trim() : null,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
    };
    this.configuredDeviceId = normalized.deviceId;
    this.storedSession = normalized;

    if (this.nativeSyncModule) {
      const nativeStatus = await this.nativeSyncModule.saveSyncSession(
        normalized.apiBaseUrl,
        normalized.deviceId ?? '',
        normalized.accessToken,
        normalized.refreshToken,
      );
      return {
        ...nativeStatus,
        lastOutcomeStatus: null,
      };
    }

    return this.getStatus();
  }

  async getStoredSession(): Promise<StoredMobileSyncSession | null> {
    if (this.nativeSyncModule) {
      const session = await this.nativeSyncModule.getSyncSession();
      if (
        !session.configured ||
        !session.apiBaseUrl ||
        !session.accessToken ||
        !session.refreshToken
      ) {
        return null;
      }
      const restored: StoredMobileSyncSession = {
        apiBaseUrl: session.apiBaseUrl,
        deviceId: session.deviceId || null,
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
      };
      this.configuredDeviceId = restored.deviceId;
      this.storedSession = restored;
      return restored;
    }

    return this.storedSession;
  }

  async refreshStoredSession(): Promise<StoredMobileSyncSession | null> {
    if (!this.nativeSyncModule) {
      return null;
    }
    const refreshed = await this.nativeSyncModule.refreshSyncSession();
    if (
      !refreshed.configured ||
      !refreshed.apiBaseUrl ||
      !refreshed.accessToken ||
      !refreshed.refreshToken
    ) {
      return null;
    }
    const updated: StoredMobileSyncSession = {
      apiBaseUrl: refreshed.apiBaseUrl,
      deviceId: refreshed.deviceId || null,
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
    };
    this.configuredDeviceId = updated.deviceId;
    this.storedSession = updated;
    return updated;
  }

  async setAutoSyncEnabled(enabled: boolean): Promise<UsageSyncStatusSnapshot> {
    this.autoSyncEnabledState = enabled;
    if (this.nativeSyncModule) {
      const status = await this.nativeSyncModule.setAutoSyncEnabled(enabled);
      return {
        ...status,
        lastOutcomeStatus: null,
      };
    }
    return this.getStatus();
  }

  async isBatteryOptimizationIgnored(): Promise<boolean> {
    if (!this.nativeSyncModule) {
      return true;
    }
    return this.nativeSyncModule.isBatteryOptimizationIgnored();
  }

  async openBatteryOptimizationSettings(): Promise<boolean> {
    if (!this.nativeSyncModule) {
      return false;
    }
    return this.nativeSyncModule.openBatteryOptimizationSettings();
  }

  async clearAccountSession(): Promise<UsageSyncStatusSnapshot> {
    this.storedSession = null;
    this.configuredDeviceId = null;

    if (this.nativeSyncModule) {
      const cleared = await this.nativeSyncModule.clearAccountSession();
      return {
        ...cleared,
        lastOutcomeStatus: null,
      };
    }

    await Promise.all([this.queue.clear(), this.metadataStorage.clear()]);
    return {
      configured: false,
      periodicScheduled: false,
      autoSyncEnabled: this.autoSyncEnabledState,
      pendingCount: 0,
      lastSuccessfulSyncAt: null,
      lastSyncAttemptAt: null,
      lastSyncError: null,
      lastOutcomeStatus: null,
    };
  }

  async configureSession(params: {
    apiBaseUrl: string;
    deviceId: string;
    accessToken: string;
    refreshToken: string;
  }): Promise<UsageSyncStatusSnapshot> {
    const validatedUrl = assertSecureApiBaseUrl(params.apiBaseUrl);
    this.configuredDeviceId = params.deviceId;
    this.storedSession = {
      apiBaseUrl: validatedUrl,
      deviceId: params.deviceId,
      accessToken: params.accessToken,
      refreshToken: params.refreshToken,
    };
    if (this.nativeSyncModule) {
      const nativeStatus = await this.nativeSyncModule.configureSyncSession(
        validatedUrl,
        params.deviceId,
        params.accessToken,
        params.refreshToken,
      );
      return {
        ...nativeStatus,
        lastOutcomeStatus: null,
      };
    }
    return this.getStatus();
  }

  async getStatus(): Promise<UsageSyncStatusSnapshot> {
    if (this.nativeSyncModule) {
      const status = await this.nativeSyncModule.getSyncStatus();
      return {
        configured: status.configured,
        periodicScheduled: status.periodicScheduled,
        autoSyncEnabled: status.autoSyncEnabled,
        pendingCount: status.pendingCount,
        lastSuccessfulSyncAt: status.lastSuccessfulSyncAt,
        lastSyncAttemptAt: status.lastSyncAttemptAt,
        lastSyncError: status.lastSyncError,
        lastOutcomeStatus: null,
      };
    }

    const [items, meta] = await Promise.all([this.queue.listAll(), this.metadataStorage.load()]);
    return {
      configured: Boolean(this.configuredDeviceId && this.transport),
      periodicScheduled: this.autoSyncEnabledState && Boolean(this.configuredDeviceId),
      autoSyncEnabled: this.autoSyncEnabledState,
      pendingCount: items.length,
      lastSuccessfulSyncAt: meta?.lastSuccessfulSyncAt ?? null,
      lastSyncAttemptAt: meta?.lastSyncAttemptAt ?? null,
      lastSyncError: meta?.lastSyncError ?? null,
      lastOutcomeStatus: meta?.lastOutcomeStatus ?? null,
    };
  }

  async syncNow(now: Date = new Date()): Promise<UsageSyncStatusSnapshot> {
    const [consent, access] = await Promise.all([
      this.consentController.loadState(),
      this.usageStatsBridge.getUsageAccessStatus(),
    ]);

    if (!canCollectUsageData(consent, access.status)) {
      const prev = await this.metadataStorage.load();
      await this.metadataStorage.save({
        lastSuccessfulSyncAt: prev?.lastSuccessfulSyncAt ?? null,
        lastSyncAttemptAt: now.toISOString(),
        lastSyncError: null,
        lastOutcomeStatus: 'skipped_consent_or_permission',
      });
      return this.getStatus();
    }

    if (this.nativeSyncModule && !this.transport) {
      const nativeStatus = await this.nativeSyncModule.triggerOpportunisticSync();
      return {
        ...nativeStatus,
        lastOutcomeStatus: nativeStatus.lastSyncError ? 'partial_retry' : 'synced',
      };
    }

    if (!this.configuredDeviceId || !this.transport) {
      const prev = await this.metadataStorage.load();
      await this.metadataStorage.save({
        lastSuccessfulSyncAt: prev?.lastSuccessfulSyncAt ?? null,
        lastSyncAttemptAt: now.toISOString(),
        lastSyncError: null,
        lastOutcomeStatus: 'skipped_unconfigured',
      });
      return this.getStatus();
    }

    const window = getLocalDayWindow(now);
    const localSummary = await this.usageStatsBridge.queryUsageSummary(
      window.startTimeMs,
      window.endTimeMs,
    );

    if (
      localSummary.status === 'available' ||
      localSummary.status === 'empty' ||
      localSummary.status === 'partial'
    ) {
      await this.queue.enqueueOrDeduplicate(
        this.configuredDeviceId,
        toUpsertUsageDailyPayload(localSummary),
        now,
      );
    }

    return this.flushDueQueue(now);
  }

  async flushDueQueue(now: Date = new Date()): Promise<UsageSyncStatusSnapshot> {
    if (!this.transport) {
      return this.getStatus();
    }

    const dueItems = await this.queue.listDue(now);
    const previousMeta = await this.metadataStorage.load();
    let lastSuccessfulSyncAt = previousMeta?.lastSuccessfulSyncAt ?? null;
    let lastSyncError: string | null = null;
    let lastOutcomeStatus: SyncRunOutcomeStatus = 'synced';

    for (const item of dueItems) {
      const result = await this.transport.uploadDailyUsage(item.deviceId, item.payload);
      if (result.ok) {
        await this.queue.remove(item.deviceId, item.payload.localDate);
        lastSuccessfulSyncAt = result.uploadedAt;
        continue;
      }

      if (!result.retryable) {
        // Non-retryable (401/403/404): halt sync immediately without removing device credentials blindly or spinning retries.
        lastSyncError = result.message;
        lastOutcomeStatus = 'unauthorized_stopped';
        await this.queue.remove(item.deviceId, item.payload.localDate);
        break;
      }

      await this.queue.markAttemptFailed(
        item.deviceId,
        item.payload.localDate,
        result.message,
        now,
      );
      lastSyncError = result.message;
      lastOutcomeStatus = 'partial_retry';
    }

    await this.metadataStorage.save({
      lastSuccessfulSyncAt,
      lastSyncAttemptAt: now.toISOString(),
      lastSyncError,
      lastOutcomeStatus,
    });

    return this.getStatus();
  }

  async stopAndClearSync(): Promise<UsageSyncStatusSnapshot> {
    if (this.nativeSyncModule) {
      const cleared = await this.nativeSyncModule.clearSyncState();
      return {
        ...cleared,
        lastOutcomeStatus: 'skipped_consent_or_permission',
      };
    }

    await Promise.all([this.queue.clear(), this.metadataStorage.clear()]);
    this.configuredDeviceId = null;
    return {
      configured: false,
      periodicScheduled: false,
      autoSyncEnabled: this.autoSyncEnabledState,
      pendingCount: 0,
      lastSuccessfulSyncAt: null,
      lastSyncAttemptAt: null,
      lastSyncError: null,
      lastOutcomeStatus: null,
    };
  }
}
