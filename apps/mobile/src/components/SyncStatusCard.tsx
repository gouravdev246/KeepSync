import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { computeSyncFreshness } from '../services/usageSyncService';
import type { UsageSyncStatusSnapshot } from '../types/usageSync';

export interface SyncStatusCardProps {
  readonly status: UsageSyncStatusSnapshot;
  readonly syncing: boolean;
  readonly canSync: boolean;
  readonly batteryOptimizationIgnored?: boolean;
  readonly onSyncNow: () => Promise<void> | void;
  readonly onClearQueue: () => Promise<void> | void;
  readonly onToggleAutoSync?: (enabled: boolean) => Promise<void> | void;
  readonly onOpenBatterySettings?: () => Promise<void> | void;
}

export function SyncStatusCard({
  status,
  syncing,
  canSync,
  batteryOptimizationIgnored = true,
  onSyncNow,
  onClearQueue,
  onToggleAutoSync,
  onOpenBatterySettings,
}: SyncStatusCardProps) {
  const freshness = computeSyncFreshness(status.lastSuccessfulSyncAt);
  const autoSyncEnabled = status.autoSyncEnabled ?? true;

  return (
    <View style={styles.card} testID="sync-status-card">
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>BACKGROUND SYNC & QUEUE</Text>
          <Text style={styles.title}>Usage upload status</Text>
        </View>
        <View
          style={[
            styles.badge,
            freshness.status === 'synced'
              ? styles.badgeSynced
              : freshness.status === 'stale'
                ? styles.badgeStale
                : styles.badgeNever,
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              freshness.status === 'synced'
                ? styles.badgeSyncedText
                : freshness.status === 'stale'
                  ? styles.badgeStaleText
                  : styles.badgeNeverText,
            ]}
            testID="sync-freshness-badge"
          >
            {freshness.status === 'synced'
              ? 'Synced'
              : freshness.status === 'stale'
                ? 'Stale sync'
                : 'Not synced'}
          </Text>
        </View>
      </View>

      <Text style={styles.freshnessLabel} testID="sync-freshness-label">
        {freshness.label}
      </Text>

      {freshness.formattedTimestamp ? (
        <Text style={styles.timestampText} testID="sync-last-timestamp">
          Last successful sync: {freshness.formattedTimestamp}
        </Text>
      ) : null}

      <Text style={styles.metaText} testID="sync-pending-count">
        Queued daily summaries awaiting upload: {status.pendingCount}
        {status.periodicScheduled ? ' · Auto-sync every 15 min active' : ''}
      </Text>

      <View style={styles.toggleRow}>
        <View style={styles.toggleCopy}>
          <Text style={styles.toggleTitle}>Auto-sync every 15 minutes</Text>
          <Text style={styles.toggleSubtitle}>
            Automatically uploads screen time and pending device activity to the dashboard.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Auto-sync every 15 minutes"
          disabled={syncing}
          onValueChange={(nextValue) => void onToggleAutoSync?.(nextValue)}
          testID="auto-sync-switch"
          value={autoSyncEnabled}
        />
      </View>

      {!batteryOptimizationIgnored ? (
        <View style={styles.batteryNotice} testID="battery-optimization-notice">
          <Text style={styles.batteryNoticeText}>
            Battery optimization is currently active for TogetherTrack, which may delay 15-minute
            background syncs on some phones.
          </Text>
          {onOpenBatterySettings ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Android battery optimization settings"
              onPress={() => void onOpenBatterySettings()}
              style={styles.secondaryButton}
              testID="open-battery-settings-button"
            >
              <Text style={styles.secondaryButtonText}>Allow unrestricted background sync</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {status.lastSyncError ? (
        <Text style={styles.errorText} testID="sync-last-error">
          Sync notice: {status.lastSyncError}
        </Text>
      ) : null}

      <Text style={styles.cadenceNote}>
        Uploads run automatically every 15 minutes when connected, on app open, and via Android
        WorkManager. Doze and strict OEM battery savers can still defer idle background runs.
      </Text>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sync usage summary now"
          disabled={!canSync || syncing}
          onPress={() => void onSyncNow()}
          style={[styles.primaryButton, (!canSync || syncing) && styles.disabledButton]}
          testID="sync-now-button"
        >
          <Text style={styles.primaryButtonText}>{syncing ? 'Syncing...' : 'Sync now'}</Text>
        </Pressable>

        {status.pendingCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear queued local usage summaries"
            disabled={syncing}
            onPress={() => void onClearQueue()}
            style={styles.secondaryButton}
            testID="clear-sync-queue-button"
          >
            <Text style={styles.secondaryButtonText}>Clear queue</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 16,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#0F766E',
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  badgeSynced: {
    backgroundColor: '#DCFCE7',
  },
  badgeSyncedText: {
    color: '#166534',
  },
  badgeStale: {
    backgroundColor: '#FEF3C7',
  },
  badgeStaleText: {
    color: '#92400E',
  },
  badgeNever: {
    backgroundColor: '#E2E8F0',
  },
  badgeNeverText: {
    color: '#334155',
  },
  freshnessLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  timestampText: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '500',
  },
  metaText: {
    fontSize: 12,
    color: '#475569',
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },
  toggleCopy: {
    flex: 1,
    gap: 2,
  },
  toggleTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  toggleSubtitle: {
    fontSize: 12,
    color: '#64748B',
  },
  batteryNotice: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  batteryNoticeText: {
    fontSize: 12,
    lineHeight: 17,
    color: '#92400E',
  },
  errorText: {
    fontSize: 12,
    color: '#991B1B',
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    padding: 8,
  },
  cadenceNote: {
    fontSize: 12,
    lineHeight: 17,
    color: '#64748B',
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  primaryButton: {
    backgroundColor: '#0F766E',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#94A3B8',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  secondaryButtonText: {
    color: '#1E293B',
    fontSize: 13,
    fontWeight: '600',
  },
  disabledButton: {
    opacity: 0.5,
  },
});
