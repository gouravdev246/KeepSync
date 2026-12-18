import type { UpsertUsageDailyRequest } from '@togethertrack/shared-types';

export type SyncFreshnessStatus = 'never_synced' | 'synced' | 'stale';

export interface SyncFreshnessEvaluation {
  readonly status: SyncFreshnessStatus;
  readonly label: string;
  readonly ageMinutes: number | null;
  readonly formattedTimestamp: string | null;
}

export interface QueuedUsageSummary {
  readonly deviceId: string;
  readonly payload: UpsertUsageDailyRequest;
  readonly enqueuedAt: string;
  readonly attempts: number;
  readonly nextAttemptAtMs: number;
  readonly lastError: string | null;
}

export type SyncRunOutcomeStatus =
  | 'synced'
  | 'partial_retry'
  | 'skipped_consent_or_permission'
  | 'skipped_unconfigured'
  | 'unauthorized_stopped';

export interface UsageSyncStatusSnapshot {
  readonly configured: boolean;
  readonly periodicScheduled: boolean;
  readonly autoSyncEnabled?: boolean;
  readonly pendingCount: number;
  readonly lastSuccessfulSyncAt: string | null;
  readonly lastSyncAttemptAt: string | null;
  readonly lastSyncError: string | null;
  readonly lastOutcomeStatus: SyncRunOutcomeStatus | null;
}

export type TransportUploadResponse =
  | { readonly ok: true; readonly uploadedAt: string }
  | {
      readonly ok: false;
      readonly retryable: boolean;
      readonly statusCode?: number;
      readonly message: string;
    };

export interface UsageUploadTransport {
  uploadDailyUsage(
    deviceId: string,
    payload: UpsertUsageDailyRequest,
  ): Promise<TransportUploadResponse>;
}

export interface UsageQueueStorageAdapter {
  loadAll(): Promise<readonly QueuedUsageSummary[]>;
  saveAll(items: readonly QueuedUsageSummary[]): Promise<void>;
  clear(): Promise<void>;
}

export interface SyncMetadataStorageAdapter {
  load(): Promise<{
    lastSuccessfulSyncAt: string | null;
    lastSyncAttemptAt: string | null;
    lastSyncError: string | null;
    lastOutcomeStatus: SyncRunOutcomeStatus | null;
  } | null>;
  save(meta: {
    lastSuccessfulSyncAt: string | null;
    lastSyncAttemptAt: string | null;
    lastSyncError: string | null;
    lastOutcomeStatus: SyncRunOutcomeStatus | null;
  }): Promise<void>;
  clear(): Promise<void>;
}
