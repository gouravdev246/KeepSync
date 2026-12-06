import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LocalUsageSummaryResult, UsageAccessStatus } from '../types/usageStats';

export interface LocalUsagePreviewCardProps {
  readonly summary: LocalUsageSummaryResult | null;
  readonly permissionStatus: UsageAccessStatus;
  readonly loading: boolean;
  readonly errorMessage: string | null;
  readonly canCollectForSharing: boolean;
  readonly onRefreshPreview: () => Promise<void> | void;
}

function formatDuration(durationMs: number): string {
  const totalMinutes = Math.round(durationMs / 60_000);
  if (totalMinutes < 1 && durationMs > 0) {
    return `${Math.round(durationMs / 1000)}s`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  return `${hours}h ${minutes}m`;
}

export function LocalUsagePreviewCard({
  summary,
  permissionStatus,
  loading,
  errorMessage,
  canCollectForSharing,
  onRefreshPreview,
}: LocalUsagePreviewCardProps) {
  return (
    <View style={styles.card} testID="local-usage-preview-card">
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>LOCAL DEVICE PREVIEW</Text>
          <Text style={styles.title}>Today&apos;s app-usage summary</Text>
        </View>
        {permissionStatus === 'granted' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh local usage preview"
            disabled={loading}
            onPress={() => void onRefreshPreview()}
            style={[styles.refreshButton, loading && styles.disabledButton]}
            testID="refresh-preview-button"
          >
            <Text style={styles.refreshButtonText}>{loading ? 'Reading...' : 'Refresh'}</Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.privacyNote}>
        Previewed privately on this device.{' '}
        {canCollectForSharing
          ? 'Usage sharing is opted in; automatic server upload begins in Milestone 5.'
          : 'No data is leaving this phone.'}
      </Text>

      {loading ? (
        <View style={styles.stateBox} testID="usage-preview-loading">
          <ActivityIndicator color="#0F766E" />
          <Text style={styles.stateText}>Reading local UsageStatsManager events...</Text>
        </View>
      ) : errorMessage ? (
        <View style={styles.errorBox} testID="usage-preview-error">
          <Text style={styles.errorTitle}>Could not load local usage preview</Text>
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : permissionStatus !== 'granted' ? (
        <View style={styles.stateBox} testID="usage-preview-permission-required">
          <Text style={styles.stateTitle}>
            {permissionStatus === 'denied'
              ? 'Usage Access is currently denied'
              : 'Usage Access is unavailable'}
          </Text>
          <Text style={styles.stateText}>
            {permissionStatus === 'denied'
              ? 'Grant Usage Access in Android Settings when you are ready to preview local daily screen time.'
              : 'Local screen-time queries require an Android runtime with UsageStatsManager support.'}
          </Text>
        </View>
      ) : !summary || summary.status === 'empty' ? (
        <View style={styles.stateBox} testID="usage-preview-empty">
          <Text style={styles.stateTitle}>No usage recorded in this window</Text>
          <Text style={styles.stateText}>
            No foreground app sessions were emitted for {summary?.localDate ?? 'today'} yet.
          </Text>
        </View>
      ) : summary.status === 'permission_required' || summary.status === 'unavailable' ? (
        <View style={styles.stateBox} testID="usage-preview-unavailable">
          <Text style={styles.stateTitle}>Usage summary unavailable</Text>
          <Text style={styles.stateText}>
            {summary.warningMessage ?? 'Android returned no usage summary for this range.'}
          </Text>
        </View>
      ) : (
        <View style={styles.dataBlock} testID="usage-preview-data">
          {summary.status === 'partial' && summary.warningMessage ? (
            <View style={styles.partialBanner} testID="usage-preview-partial-banner">
              <Text style={styles.partialTitle}>Partial event window</Text>
              <Text style={styles.partialText}>{summary.warningMessage}</Text>
            </View>
          ) : null}

          <View style={styles.summaryRow}>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>Total screen time ({summary.localDate})</Text>
              <Text style={styles.metricValue} testID="usage-preview-total">
                {formatDuration(summary.totalForegroundMs)}
              </Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>Apps recorded</Text>
              <Text style={styles.metricValue} testID="usage-preview-app-count">
                {summary.appCount}
              </Text>
            </View>
          </View>

          <Text style={styles.freshnessText} testID="usage-preview-freshness">
            Last read: {new Date(summary.collectedAt).toLocaleTimeString()} ({summary.timezone})
          </Text>

          <View style={styles.appList}>
            {summary.apps.slice(0, 10).map((app) => {
              const widthPercent =
                summary.totalForegroundMs > 0
                  ? Math.max(
                      4,
                      Math.round((app.foregroundDurationMs / summary.totalForegroundMs) * 100),
                    )
                  : 0;
              return (
                <View
                  key={app.packageName}
                  style={styles.appRow}
                  testID={`usage-app-${app.packageName}`}
                >
                  <View style={styles.appMetaRow}>
                    <View style={styles.appNameBlock}>
                      <Text style={styles.appDisplayName}>{app.displayName}</Text>
                      <Text style={styles.appPackageName}>{app.packageName}</Text>
                    </View>
                    <Text style={styles.appDuration}>
                      {formatDuration(app.foregroundDurationMs)}
                    </Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${widthPercent}%` }]} />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}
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
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  refreshButton: {
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  refreshButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  disabledButton: {
    opacity: 0.5,
  },
  privacyNote: {
    fontSize: 12,
    lineHeight: 18,
    color: '#475569',
  },
  stateBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 14,
    gap: 6,
    alignItems: 'flex-start',
  },
  stateTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  stateText: {
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 14,
    gap: 4,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#991B1B',
  },
  errorText: {
    fontSize: 13,
    color: '#B91C1C',
  },
  dataBlock: {
    gap: 12,
  },
  partialBanner: {
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FCD34D',
    padding: 10,
    gap: 4,
  },
  partialTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  partialText: {
    fontSize: 12,
    lineHeight: 17,
    color: '#78350F',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metricCard: {
    flex: 1,
    backgroundColor: '#F0FDFA',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  metricLabel: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '600',
  },
  metricValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  freshnessText: {
    fontSize: 12,
    color: '#64748B',
  },
  appList: {
    gap: 10,
  },
  appRow: {
    gap: 6,
  },
  appMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  appNameBlock: {
    flex: 1,
  },
  appDisplayName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  appPackageName: {
    fontSize: 11,
    color: '#64748B',
  },
  appDuration: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  barTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: '#0F766E',
    borderRadius: 999,
  },
});
