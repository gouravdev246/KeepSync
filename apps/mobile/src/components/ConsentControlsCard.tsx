import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { MobileConsentState, UsageAccessCheckResult } from '../types/usageStats';

export interface ConsentControlsCardProps {
  readonly consent: MobileConsentState;
  readonly usageAccess: UsageAccessCheckResult;
  readonly settingsLaunchMessage: string | null;
  readonly onToggleUsageSharing: (nextValue: boolean) => Promise<void> | void;
  readonly onToggleLocationSharing: (nextValue: boolean) => Promise<void> | void;
  readonly onTogglePause: (nextPaused: boolean) => Promise<void> | void;
  readonly onOpenUsageAccessSettings: () => Promise<void> | void;
  readonly onRecheckUsageAccess: () => Promise<void> | void;
  readonly busy?: boolean;
}

function permissionBadgeStyle(status: UsageAccessCheckResult['status']) {
  switch (status) {
    case 'granted':
      return {
        container: styles.badgeGranted,
        text: styles.badgeGrantedText,
        label: 'Granted',
      };
    case 'denied':
      return {
        container: styles.badgeDenied,
        text: styles.badgeDeniedText,
        label: 'Denied in Android Settings',
      };
    case 'unavailable':
      return {
        container: styles.badgeUnavailable,
        text: styles.badgeUnavailableText,
        label: 'Unavailable',
      };
  }
}

export function ConsentControlsCard({
  consent,
  usageAccess,
  settingsLaunchMessage,
  onToggleUsageSharing,
  onToggleLocationSharing,
  onTogglePause,
  onOpenUsageAccessSettings,
  onRecheckUsageAccess,
  busy = false,
}: ConsentControlsCardProps) {
  const disclosureReviewed = consent.disclosureAcceptedAt !== null;
  const badge = permissionBadgeStyle(usageAccess.status);

  return (
    <View style={styles.card} testID="consent-controls-card">
      <Text style={styles.sectionTitle}>Sharing Controls & OS Permissions</Text>

      <View style={styles.controlRow}>
        <View style={styles.controlTextBlock}>
          <Text style={styles.controlLabel}>Screen-time & app-usage summaries</Text>
          <Text style={styles.controlDescription}>
            {disclosureReviewed
              ? 'Opt in to allow reading daily foreground totals for local preview and future confirmed viewer sync.'
              : 'Review and accept the Prominent Disclosure above before enabling.'}
          </Text>
        </View>
        <Switch
          accessibilityLabel="Screen-time and app-usage summaries sharing"
          disabled={!disclosureReviewed || busy}
          onValueChange={(value) => void onToggleUsageSharing(value)}
          value={consent.usageSharingEnabled}
          testID="usage-sharing-switch"
        />
      </View>

      <View style={styles.divider} />

      <View style={styles.controlRow}>
        <View style={styles.controlTextBlock}>
          <Text style={styles.controlLabel}>Optional location sharing</Text>
          <Text style={styles.controlDescription}>
            Off by default. Dedicated foreground-service location permissions and cadence controls
            are added in Milestone 6.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Optional location sharing"
          disabled={!disclosureReviewed || busy}
          onValueChange={(value) => void onToggleLocationSharing(value)}
          value={consent.locationSharingEnabled}
          testID="location-sharing-switch"
        />
      </View>

      <View style={styles.pauseRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={consent.sharingPaused ? 'Resume sharing' : 'Pause sharing'}
          disabled={busy}
          onPress={() => void onTogglePause(!consent.sharingPaused)}
          style={[
            styles.pauseButton,
            consent.sharingPaused ? styles.resumeButton : styles.pauseActiveButton,
            busy && styles.disabledButton,
          ]}
          testID="pause-sharing-button"
        >
          <Text
            style={consent.sharingPaused ? styles.resumeButtonText : styles.pauseActiveButtonText}
          >
            {consent.sharingPaused ? 'Resume sharing' : 'Pause all sharing'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.permissionBox} testID="usage-access-box">
        <View style={styles.permissionHeader}>
          <Text style={styles.permissionTitle}>Android Usage Access Permission</Text>
          <View style={[styles.badgeBase, badge.container]}>
            <Text style={[styles.badgeBaseText, badge.text]} testID="usage-access-badge">
              {badge.label}
            </Text>
          </View>
        </View>

        <Text style={styles.permissionReason} testID="usage-access-reason">
          {usageAccess.reason}
        </Text>

        {usageAccess.status === 'denied' ? (
          <Text style={styles.guidanceText}>
            Android requires you to enable Usage Access manually: Settings &gt; Apps &gt; Special
            app access &gt; Usage access &gt; TogetherTrack. We never bypass OS permission prompts.
          </Text>
        ) : null}

        {settingsLaunchMessage ? (
          <Text style={styles.launchNotice} testID="settings-launch-message">
            {settingsLaunchMessage}
          </Text>
        ) : null}

        <View style={styles.permissionActions}>
          {usageAccess.status !== 'granted' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Android Usage Access Settings"
              disabled={!disclosureReviewed || !usageAccess.canOpenSettings || busy}
              onPress={() => void onOpenUsageAccessSettings()}
              style={[
                styles.settingsButton,
                (!disclosureReviewed || !usageAccess.canOpenSettings || busy) &&
                  styles.disabledButton,
              ]}
              testID="open-usage-settings-button"
            >
              <Text style={styles.settingsButtonText}>Open Usage Access Settings</Text>
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Re-check Android Usage Access permission"
            disabled={busy}
            onPress={() => void onRecheckUsageAccess()}
            style={styles.recheckButton}
            testID="recheck-usage-access-button"
          >
            <Text style={styles.recheckButtonText}>Re-check permission</Text>
          </Pressable>
        </View>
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
    gap: 14,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  controlTextBlock: {
    flex: 1,
    gap: 4,
  },
  controlLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  controlDescription: {
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
  },
  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  pauseRow: {
    paddingTop: 2,
  },
  pauseButton: {
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
    borderWidth: 1,
  },
  pauseActiveButton: {
    backgroundColor: '#FFFBEB',
    borderColor: '#F59E0B',
  },
  pauseActiveButtonText: {
    color: '#92400E',
    fontSize: 14,
    fontWeight: '700',
  },
  resumeButton: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  resumeButtonText: {
    color: '#065F46',
    fontSize: 14,
    fontWeight: '700',
  },
  permissionBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  permissionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  permissionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  badgeBase: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeBaseText: {
    fontSize: 12,
    fontWeight: '700',
  },
  badgeGranted: {
    backgroundColor: '#DCFCE7',
  },
  badgeGrantedText: {
    color: '#166534',
  },
  badgeDenied: {
    backgroundColor: '#FEE2E2',
  },
  badgeDeniedText: {
    color: '#991B1B',
  },
  badgeUnavailable: {
    backgroundColor: '#E2E8F0',
  },
  badgeUnavailableText: {
    color: '#334155',
  },
  permissionReason: {
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
  },
  guidanceText: {
    fontSize: 12,
    lineHeight: 18,
    color: '#78350F',
    backgroundColor: '#FEF3C7',
    borderRadius: 8,
    padding: 10,
  },
  launchNotice: {
    fontSize: 12,
    lineHeight: 18,
    color: '#0F766E',
    backgroundColor: '#F0FDFA',
    borderRadius: 8,
    padding: 10,
  },
  permissionActions: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  settingsButton: {
    backgroundColor: '#0F766E',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  settingsButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  recheckButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#94A3B8',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  recheckButtonText: {
    color: '#1E293B',
    fontSize: 13,
    fontWeight: '600',
  },
  disabledButton: {
    opacity: 0.5,
  },
});
