import { Pressable, StyleSheet, Text, View } from 'react-native';
import { computeLocationFreshness } from '../services/locationSharingService';
import type {
  LocationPermissionStatus,
  LocationServiceStatusSnapshot,
} from '../types/locationSharing';

export interface LocationSharingCardProps {
  readonly disclosureAccepted: boolean;
  readonly locationSharingEnabled: boolean;
  readonly sharingPaused: boolean;
  readonly permission: LocationPermissionStatus;
  readonly serviceStatus: LocationServiceStatusSnapshot;
  readonly settingsLaunchMessage: string | null;
  readonly busy?: boolean;
  readonly onRequestForegroundPermission: () => Promise<void> | void;
  readonly onOpenAppSettings: () => Promise<void> | void;
  readonly onStopLocationSharing: () => Promise<void> | void;
  readonly onFlushNow: () => Promise<void> | void;
}

function getPermissionLabel(state: LocationPermissionStatus['state']): string {
  switch (state) {
    case 'granted_fine':
      return 'Fine granted';
    case 'granted_coarse':
      return 'Approximate granted';
    case 'denied':
      return 'Denied';
    case 'unavailable':
      return 'Unavailable';
  }
}

export function LocationSharingCard({
  disclosureAccepted,
  locationSharingEnabled,
  sharingPaused,
  permission,
  serviceStatus,
  settingsLaunchMessage,
  busy = false,
  onRequestForegroundPermission,
  onOpenAppSettings,
  onStopLocationSharing,
  onFlushNow,
}: LocationSharingCardProps) {
  const freshness = computeLocationFreshness(serviceStatus.lastRecordedAt);

  return (
    <View style={styles.card} testID="location-sharing-card">
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>OPTIONAL LOCATION SHARING</Text>
          <Text style={styles.title}>Conservative foreground location</Text>
        </View>

        <View
          style={[
            styles.badge,
            serviceStatus.serviceRunning ? styles.badgeActive : styles.badgeStopped,
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              serviceStatus.serviceRunning ? styles.badgeActiveText : styles.badgeStoppedText,
            ]}
            testID="location-service-badge"
          >
            {serviceStatus.serviceRunning ? 'Active notification' : 'Stopped'}
          </Text>
        </View>
      </View>

      <Text style={styles.explanation}>
        Location stays off by default. We request foreground permission first (no hidden background
        tracking). While active, Android displays a persistent notification with an immediate Stop
        action, using a battery-aware {serviceStatus.intervalMinutes}-minute cadence and sending
        only coordinates, accuracy, and timestamp.
      </Text>

      <View style={styles.statusRow}>
        <Text style={styles.metaLabel}>OS Permission:</Text>
        <Text style={styles.metaValue} testID="location-permission-badge">
          {getPermissionLabel(permission.state)}
        </Text>
      </View>

      <Text style={styles.reasonText} testID="location-permission-reason">
        {permission.reason}
      </Text>

      <Text style={styles.freshnessText} testID="location-freshness-label">
        {freshness.label}
      </Text>

      {freshness.formattedTimestamp ? (
        <Text style={styles.timestampText} testID="location-last-timestamp">
          Last point recorded: {freshness.formattedTimestamp}
        </Text>
      ) : null}

      {sharingPaused ? (
        <Text style={styles.noticeAmber} testID="location-paused-notice">
          Location collection is stopped while all sharing is paused.
        </Text>
      ) : locationSharingEnabled && !permission.foregroundGranted ? (
        <Text style={styles.noticeRed} testID="location-revoked-notice">
          Location toggle is on, but Android permission is denied/revoked — collection is stopped.
        </Text>
      ) : null}

      {serviceStatus.lastError ? (
        <Text style={styles.noticeRed} testID="location-last-error">
          {serviceStatus.lastError}
        </Text>
      ) : null}

      {settingsLaunchMessage ? (
        <Text style={styles.noticeInfo} testID="location-settings-launch-message">
          {settingsLaunchMessage}
        </Text>
      ) : null}

      <View style={styles.actions}>
        {!permission.foregroundGranted && permission.canPrompt ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Allow foreground location permission"
            disabled={!disclosureAccepted || busy}
            onPress={() => void onRequestForegroundPermission()}
            style={[styles.primaryButton, (!disclosureAccepted || busy) && styles.disabledButton]}
            testID="request-location-permission-button"
          >
            <Text style={styles.primaryButtonText}>Allow foreground location</Text>
          </Pressable>
        ) : null}

        {!permission.foregroundGranted && permission.canOpenSettings ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Android App Location Settings"
            disabled={!disclosureAccepted || busy}
            onPress={() => void onOpenAppSettings()}
            style={[styles.secondaryButton, (!disclosureAccepted || busy) && styles.disabledButton]}
            testID="open-location-settings-button"
          >
            <Text style={styles.secondaryButtonText}>Open app settings</Text>
          </Pressable>
        ) : null}

        {serviceStatus.serviceRunning ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stop location sharing service"
            disabled={busy}
            onPress={() => void onStopLocationSharing()}
            style={styles.stopButton}
            testID="stop-location-sharing-button"
          >
            <Text style={styles.stopButtonText}>Stop location sharing</Text>
          </Pressable>
        ) : null}

        {serviceStatus.pendingCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Upload pending location checkpoints"
            disabled={
              busy || !permission.foregroundGranted || !locationSharingEnabled || sharingPaused
            }
            onPress={() => void onFlushNow()}
            style={styles.secondaryButton}
            testID="flush-location-button"
          >
            <Text style={styles.secondaryButtonText}>
              Upload pending ({serviceStatus.pendingCount})
            </Text>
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
  badgeActive: {
    backgroundColor: '#DCFCE7',
  },
  badgeActiveText: {
    color: '#166534',
  },
  badgeStopped: {
    backgroundColor: '#E2E8F0',
  },
  badgeStoppedText: {
    color: '#334155',
  },
  explanation: {
    fontSize: 12,
    lineHeight: 18,
    color: '#475569',
  },
  statusRow: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  metaLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  metaValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  reasonText: {
    fontSize: 12,
    color: '#475569',
  },
  freshnessText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  timestampText: {
    fontSize: 12,
    color: '#0F766E',
  },
  noticeAmber: {
    fontSize: 12,
    color: '#92400E',
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    padding: 8,
  },
  noticeRed: {
    fontSize: 12,
    color: '#991B1B',
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    padding: 8,
  },
  noticeInfo: {
    fontSize: 12,
    color: '#0F766E',
    backgroundColor: '#F0FDFA',
    borderRadius: 8,
    padding: 8,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
  stopButton: {
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  stopButtonText: {
    color: '#991B1B',
    fontSize: 13,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.5,
  },
});
