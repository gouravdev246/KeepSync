import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type {
  DeviceShareSummary,
  DeviceSummary,
  PairingCodeResponse,
  PublicUser,
} from '@togethertrack/shared-types';
import { DEFAULT_MOBILE_API_BASE_URL } from '../services/mobileApiClient';

export interface PairingAccountCardProps {
  readonly apiBaseUrl: string;
  readonly user: PublicUser | null;
  readonly activeDevice: DeviceSummary | null;
  readonly ownedDevices: readonly DeviceSummary[];
  readonly pairingCode: PairingCodeResponse | null;
  readonly shares: readonly DeviceShareSummary[];
  readonly busy: boolean;
  readonly errorMessage: string | null;
  readonly statusMessage: string | null;
  readonly onSignIn: (params: {
    apiBaseUrl: string;
    email: string;
    password: string;
  }) => Promise<void> | void;
  readonly onRegisterAccount: (params: {
    apiBaseUrl: string;
    email: string;
    password: string;
  }) => Promise<void> | void;
  readonly onSignOut: () => Promise<void> | void;
  readonly onSelectDevice: (device: DeviceSummary) => Promise<void> | void;
  readonly onSwitchDevice: () => void;
  readonly onRegisterDevice: (deviceLabel: string) => Promise<void> | void;
  readonly onGeneratePairingCode: () => Promise<void> | void;
  readonly onRefreshShares: () => Promise<void> | void;
  readonly onConfirmShare: (share: DeviceShareSummary) => Promise<void> | void;
  readonly onRevokeShare: (share: DeviceShareSummary) => Promise<void> | void;
}

function formatExpiry(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function PairingAccountCard({
  apiBaseUrl,
  user,
  activeDevice,
  ownedDevices,
  pairingCode,
  shares,
  busy,
  errorMessage,
  statusMessage,
  onSignIn,
  onRegisterAccount,
  onSignOut,
  onSelectDevice,
  onSwitchDevice,
  onRegisterDevice,
  onGeneratePairingCode,
  onRefreshShares,
  onConfirmShare,
  onRevokeShare,
}: PairingAccountCardProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [serverUrlInput, setServerUrlInput] = useState(apiBaseUrl || DEFAULT_MOBILE_API_BASE_URL);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [deviceLabelInput, setDeviceLabelInput] = useState('My Android Phone');

  const visibleShares = shares.filter((share) => share.status !== 'revoked');

  const handleAuthSubmit = () => {
    const payload = {
      apiBaseUrl: serverUrlInput.trim(),
      email: emailInput.trim(),
      password: passwordInput,
    };
    if (authMode === 'login') {
      void onSignIn(payload);
    } else {
      void onRegisterAccount(payload);
    }
  };

  return (
    <View style={styles.card} testID="pairing-account-card">
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>ACCOUNT & PAIRING</Text>
          <Text style={styles.title}>
            {!user
              ? 'Sign in to connect this phone'
              : activeDevice
                ? 'Pairing code & viewer access'
                : 'Link or register this Android device'}
          </Text>
        </View>
        {user ? (
          <View style={[styles.badge, activeDevice ? styles.badgeConnected : styles.badgePending]}>
            <Text
              style={[
                styles.badgeText,
                activeDevice ? styles.badgeConnectedText : styles.badgePendingText,
              ]}
              testID="account-connection-badge"
            >
              {activeDevice ? 'Device linked' : 'Choose device'}
            </Text>
          </View>
        ) : null}
      </View>

      {!user ? (
        <View style={styles.section}>
          <Text style={styles.helperText}>
            Sign in with your TogetherTrack owner account (or create one) to sync this phone and
            generate single-use pairing codes for viewers.
          </Text>

          <View style={styles.modeRow}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => setAuthMode('login')}
              style={[styles.modeButton, authMode === 'login' && styles.modeButtonActive]}
              testID="auth-mode-login"
            >
              <Text
                style={[styles.modeButtonText, authMode === 'login' && styles.modeButtonTextActive]}
              >
                Sign in
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => setAuthMode('register')}
              style={[styles.modeButton, authMode === 'register' && styles.modeButtonActive]}
              testID="auth-mode-register"
            >
              <Text
                style={[
                  styles.modeButtonText,
                  authMode === 'register' && styles.modeButtonTextActive,
                ]}
              >
                Create account
              </Text>
            </Pressable>
          </View>

          <Text style={styles.fieldLabel}>Server API URL</Text>
          <TextInput
            accessibilityLabel="Server API URL"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            keyboardType="url"
            onChangeText={setServerUrlInput}
            placeholder={DEFAULT_MOBILE_API_BASE_URL}
            style={styles.input}
            testID="server-url-input"
            value={serverUrlInput}
          />

          <Text style={styles.fieldLabel}>Email</Text>
          <TextInput
            accessibilityLabel="Email"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            keyboardType="email-address"
            onChangeText={setEmailInput}
            placeholder="owner@example.com"
            style={styles.input}
            testID="auth-email-input"
            value={emailInput}
          />

          <Text style={styles.fieldLabel}>
            Password{authMode === 'register' ? ' (minimum 12 characters)' : ''}
          </Text>
          <TextInput
            accessibilityLabel="Password"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            onChangeText={setPasswordInput}
            placeholder="••••••••••••"
            secureTextEntry
            style={styles.input}
            testID="auth-password-input"
            value={passwordInput}
          />

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={handleAuthSubmit}
            style={[styles.primaryButton, busy && styles.disabledButton]}
            testID="auth-submit-button"
          >
            <Text style={styles.primaryButtonText}>
              {busy ? 'Connecting...' : authMode === 'login' ? 'Sign in' : 'Create account'}
            </Text>
          </Pressable>
        </View>
      ) : !activeDevice ? (
        <View style={styles.section}>
          <View style={styles.accountRow}>
            <Text style={styles.accountMeta} testID="signed-in-email">
              Signed in as {user.email}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void onSignOut()}
              style={styles.linkButton}
              testID="sign-out-button"
            >
              <Text style={styles.linkButtonText}>Sign out</Text>
            </Pressable>
          </View>

          {ownedDevices.length > 0 ? (
            <View style={styles.deviceList}>
              <Text style={styles.subHeading}>Use an existing Android device</Text>
              {ownedDevices.map((device) => (
                <View key={device.id} style={styles.itemRow}>
                  <View style={styles.itemInfo}>
                    <Text style={styles.itemTitle}>{device.deviceLabel}</Text>
                    <Text style={styles.itemMeta}>ID: {device.id}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => void onSelectDevice(device)}
                    style={[styles.secondaryButton, busy && styles.disabledButton]}
                    testID={`select-device-${device.id}`}
                  >
                    <Text style={styles.secondaryButtonText}>Use</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          <Text style={styles.subHeading}>Register this phone as a new device</Text>
          <TextInput
            accessibilityLabel="Device label"
            editable={!busy}
            onChangeText={setDeviceLabelInput}
            placeholder="My Android Phone"
            style={styles.input}
            testID="device-label-input"
            value={deviceLabelInput}
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy || !deviceLabelInput.trim()}
            onPress={() => void onRegisterDevice(deviceLabelInput.trim())}
            style={[
              styles.primaryButton,
              (busy || !deviceLabelInput.trim()) && styles.disabledButton,
            ]}
            testID="register-device-button"
          >
            <Text style={styles.primaryButtonText}>
              {busy ? 'Registering...' : 'Register this Android device'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.section}>
          <View style={styles.accountRow}>
            <View style={styles.itemInfo}>
              <Text style={styles.accountMeta} testID="signed-in-email">
                Account: {user.email}
              </Text>
              <Text style={styles.deviceMeta} testID="linked-device-label">
                Device: {activeDevice.deviceLabel}
              </Text>
            </View>
            <View style={styles.inlineActions}>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={onSwitchDevice}
                style={styles.linkButton}
                testID="switch-device-button"
              >
                <Text style={styles.linkButtonText}>Switch</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void onSignOut()}
                style={styles.linkButton}
                testID="sign-out-button"
              >
                <Text style={styles.linkButtonText}>Sign out</Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void onGeneratePairingCode()}
            style={[styles.primaryButton, busy && styles.disabledButton]}
            testID="generate-pairing-code-button"
          >
            <Text style={styles.primaryButtonText}>
              {busy ? 'Working...' : 'Generate pairing code'}
            </Text>
          </Pressable>

          {pairingCode ? (
            <View style={styles.codeBox} testID="pairing-code-box">
              <Text style={styles.codeCaption}>ONE-TIME PAIRING CODE</Text>
              <Text selectable style={styles.codeValue} testID="pairing-code-value">
                {pairingCode.pairingCode}
              </Text>
              <Text style={styles.codeExpiry} testID="pairing-code-expiry">
                Expires around {formatExpiry(pairingCode.expiresAt)} · Enter this on the web
                dashboard (&ldquo;Accept a Pairing Code&rdquo;), then confirm below.
              </Text>
            </View>
          ) : null}

          <View style={styles.sharesSection}>
            <View style={styles.sharesHeader}>
              <Text style={styles.subHeading}>Viewer access ({visibleShares.length})</Text>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void onRefreshShares()}
                style={styles.linkButton}
                testID="refresh-shares-button"
              >
                <Text style={styles.linkButtonText}>Refresh</Text>
              </Pressable>
            </View>

            {visibleShares.length === 0 ? (
              <Text style={styles.helperText} testID="no-shares-text">
                No viewers connected yet. Generate a pairing code above and tap Refresh after a
                viewer submits it on the dashboard.
              </Text>
            ) : (
              visibleShares.map((share) => (
                <View key={share.id} style={styles.itemRow} testID={`share-row-${share.id}`}>
                  <View style={styles.itemInfo}>
                    <Text style={styles.itemTitle}>
                      {share.viewerEmail ?? `Viewer ${share.viewerUserId.slice(-6)}`}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {share.status === 'pending' ? 'Pending owner confirmation' : 'Active'} ·{' '}
                      {share.scopes.length > 0 ? share.scopes.join(', ') : 'no scopes yet'}
                    </Text>
                  </View>
                  <View style={styles.inlineActions}>
                    {share.status === 'pending' ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void onConfirmShare(share)}
                        style={[styles.secondaryButton, busy && styles.disabledButton]}
                        testID={`confirm-share-${share.id}`}
                      >
                        <Text style={styles.secondaryButtonText}>Confirm</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => void onRevokeShare(share)}
                      style={[styles.dangerButton, busy && styles.disabledButton]}
                      testID={`revoke-share-${share.id}`}
                    >
                      <Text style={styles.dangerButtonText}>Revoke</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        </View>
      )}

      {errorMessage ? (
        <Text style={styles.errorText} testID="pairing-error-text">
          {errorMessage}
        </Text>
      ) : null}

      {statusMessage ? (
        <Text style={styles.statusText} testID="pairing-status-text">
          {statusMessage}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
    letterSpacing: 0.7,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeConnected: {
    backgroundColor: '#DCFCE7',
  },
  badgePending: {
    backgroundColor: '#FEF3C7',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  badgeConnectedText: {
    color: '#166534',
  },
  badgePendingText: {
    color: '#92400E',
  },
  section: {
    gap: 10,
  },
  helperText: {
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeButton: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  modeButtonActive: {
    borderColor: '#0F766E',
    backgroundColor: '#CCFBF1',
  },
  modeButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  modeButtonTextActive: {
    color: '#0F766E',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  primaryButton: {
    backgroundColor: '#0F766E',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#0F766E',
    backgroundColor: '#CCFBF1',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  secondaryButtonText: {
    color: '#0F766E',
    fontSize: 12,
    fontWeight: '700',
  },
  dangerButton: {
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  dangerButtonText: {
    color: '#B91C1C',
    fontSize: 12,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.45,
  },
  accountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  accountMeta: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  deviceMeta: {
    fontSize: 12,
    color: '#475569',
  },
  inlineActions: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  linkButton: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  linkButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F766E',
  },
  deviceList: {
    gap: 8,
  },
  subHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  itemInfo: {
    flex: 1,
    gap: 2,
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  itemMeta: {
    fontSize: 12,
    color: '#475569',
  },
  codeBox: {
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#5EEAD4',
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    gap: 6,
  },
  codeCaption: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
    letterSpacing: 0.8,
  },
  codeValue: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 2,
  },
  codeExpiry: {
    fontSize: 12,
    lineHeight: 16,
    color: '#334155',
    textAlign: 'center',
  },
  sharesSection: {
    gap: 8,
    paddingTop: 4,
  },
  sharesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorText: {
    fontSize: 13,
    color: '#B91C1C',
    fontWeight: '600',
  },
  statusText: {
    fontSize: 13,
    color: '#0F766E',
    fontWeight: '600',
  },
});
