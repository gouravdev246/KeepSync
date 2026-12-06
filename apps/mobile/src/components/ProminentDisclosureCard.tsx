import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export interface ProminentDisclosureCardProps {
  readonly disclosureAcceptedAt: string | null;
  readonly onAcceptDisclosure: () => Promise<void> | void;
  readonly busy?: boolean;
}

export function ProminentDisclosureCard({
  disclosureAcceptedAt,
  onAcceptDisclosure,
  busy = false,
}: ProminentDisclosureCardProps) {
  const [expanded, setExpanded] = useState(disclosureAcceptedAt === null);
  const accepted = disclosureAcceptedAt !== null;

  return (
    <View style={styles.card} testID="prominent-disclosure-card">
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <Text style={styles.eyebrow}>PROMINENT DISCLOSURE</Text>
          <Text style={styles.title}>How TogetherTrack collects & shares activity</Text>
        </View>
        {accepted ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'Hide disclosure details' : 'Review disclosure details'}
            onPress={() => setExpanded((prev) => !prev)}
            style={styles.toggleLink}
            testID="toggle-disclosure-details"
          >
            <Text style={styles.toggleLinkText}>{expanded ? 'Hide' : 'Review'}</Text>
          </Pressable>
        ) : null}
      </View>

      {accepted && !expanded ? (
        <Text style={styles.acceptedSummary} testID="disclosure-accepted-badge">
          Reviewed & accepted ({new Date(disclosureAcceptedAt).toLocaleString()}). You remain in
          control and can pause or revoke sharing below at any time.
        </Text>
      ) : (
        <View style={styles.body}>
          <View style={styles.item}>
            <Text style={styles.itemHeading}>What is read from this Android device</Text>
            <Text style={styles.itemText}>
              Daily app foreground durations, package identifiers, display names, local date, and
              timezone using Android UsageStatsManager.
            </Text>
          </View>

          <View style={styles.item}>
            <Text style={styles.itemHeading}>What is NEVER collected</Text>
            <Text style={styles.itemText}>
              No message contents, screen captures, keystrokes, passwords, calls, photos, or
              notification contents.
            </Text>
          </View>

          <View style={styles.item}>
            <Text style={styles.itemHeading}>Who sees your summaries & how sync works</Text>
            <Text style={styles.itemText}>
              Everything stays off by default. Only viewers you explicitly confirm receive enabled
              categories. Sync runs on app open and deferrable Android WorkManager schedules (added
              in Milestone 5); Android OS battery rules may delay background uploads.
            </Text>
          </View>

          {!accepted ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="I understand and review sharing controls"
              disabled={busy}
              onPress={() => void onAcceptDisclosure()}
              style={[styles.acceptButton, busy && styles.disabledButton]}
              testID="accept-disclosure-button"
            >
              <Text style={styles.acceptButtonText}>
                {busy ? 'Saving consent...' : 'I understand — unlock sharing controls'}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.acceptedSummary} testID="disclosure-accepted-badge">
              Reviewed & accepted ({new Date(disclosureAcceptedAt).toLocaleString()}).
            </Text>
          )}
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
    alignItems: 'flex-start',
    gap: 12,
  },
  titleBlock: {
    flex: 1,
    gap: 4,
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
  toggleLink: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  toggleLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  body: {
    gap: 10,
  },
  item: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  itemHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  itemText: {
    fontSize: 13,
    lineHeight: 19,
    color: '#475569',
  },
  acceptButton: {
    backgroundColor: '#0F766E',
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  disabledButton: {
    opacity: 0.6,
  },
  acceptButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  acceptedSummary: {
    fontSize: 13,
    lineHeight: 18,
    color: '#0F766E',
    fontWeight: '500',
  },
});
