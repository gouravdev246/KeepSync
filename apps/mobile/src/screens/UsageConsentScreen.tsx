import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import type {
  AuthSessionResponse,
  DeviceShareSummary,
  DeviceSummary,
  PairingCodeResponse,
  PublicUser,
  ShareScope,
} from '@togethertrack/shared-types';
import { ConsentControlsCard } from '../components/ConsentControlsCard';
import { LocalUsagePreviewCard } from '../components/LocalUsagePreviewCard';
import { LocationSharingCard } from '../components/LocationSharingCard';
import { PairingAccountCard } from '../components/PairingAccountCard';
import { ProminentDisclosureCard } from '../components/ProminentDisclosureCard';
import { SyncStatusCard } from '../components/SyncStatusCard';
import {
  ConsentController,
  DEFAULT_MOBILE_CONSENT_STATE,
  canCollectUsageData,
  describeSharingStatus,
} from '../services/consentController';
import {
  DEFAULT_LOCATION_CADENCE_MINUTES,
  type LocationSharingBridge,
  canCollectLocation,
  defaultLocationSharingBridge,
} from '../services/locationSharingService';
import {
  DEFAULT_MOBILE_API_BASE_URL,
  MobileApiClient,
  MobileApiError,
} from '../services/mobileApiClient';
import {
  type UsageStatsBridge,
  defaultUsageStatsBridge,
  getLocalDayWindow,
} from '../services/usageStatsBridge';
import { type StoredMobileSyncSession, UsageSyncCoordinator } from '../services/usageSyncService';
import type {
  LocationPermissionStatus,
  LocationServiceStatusSnapshot,
} from '../types/locationSharing';
import type {
  LocalUsageSummaryResult,
  MobileConsentState,
  UsageAccessCheckResult,
} from '../types/usageStats';
import type { UsageSyncStatusSnapshot } from '../types/usageSync';

export interface UsageConsentScreenProps {
  readonly usageStatsBridge?: UsageStatsBridge;
  readonly consentController?: ConsentController;
  readonly usageSyncCoordinator?: UsageSyncCoordinator;
  readonly locationSharingBridge?: LocationSharingBridge;
  readonly mobileApiClient?: MobileApiClient;
}

const APP_VERSION = '0.1.0';
const AUTO_SYNC_INTERVAL_MS = 15 * 60_000;

function consentToScopes(consent: MobileConsentState): ShareScope[] {
  const scopes: ShareScope[] = [];
  if (consent.usageSharingEnabled) {
    scopes.push('usage');
  }
  if (consent.locationSharingEnabled) {
    scopes.push('location');
  }
  return scopes;
}

function toFriendlyErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof MobileApiError) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

const INITIAL_USAGE_ACCESS: UsageAccessCheckResult = {
  status: 'unavailable',
  canOpenSettings: false,
  checkedAt: '',
  androidSdkInt: null,
  reason: 'Checking Android Usage Access permission...',
};

const INITIAL_SYNC_STATUS: UsageSyncStatusSnapshot = {
  configured: false,
  periodicScheduled: false,
  pendingCount: 0,
  lastSuccessfulSyncAt: null,
  lastSyncAttemptAt: null,
  lastSyncError: null,
  lastOutcomeStatus: null,
};

const INITIAL_LOCATION_PERMISSION: LocationPermissionStatus = {
  state: 'unavailable',
  foregroundGranted: false,
  coarseOnly: false,
  notificationGranted: false,
  canOpenSettings: false,
  canPrompt: false,
  serviceRunning: false,
  checkedAt: '',
  androidSdkInt: null,
  reason: 'Checking Android foreground location permission...',
};

const INITIAL_LOCATION_SERVICE_STATUS: LocationServiceStatusSnapshot = {
  serviceRunning: false,
  intervalMinutes: DEFAULT_LOCATION_CADENCE_MINUTES,
  pendingCount: 0,
  lastRecordedAt: null,
  lastUploadedAt: null,
  lastError: null,
};

export function UsageConsentScreen({
  usageStatsBridge = defaultUsageStatsBridge,
  consentController: injectedConsentController,
  usageSyncCoordinator: injectedSyncCoordinator,
  locationSharingBridge = defaultLocationSharingBridge,
  mobileApiClient: injectedMobileApiClient,
}: UsageConsentScreenProps) {
  const consentController = useMemo(
    () => injectedConsentController ?? new ConsentController(),
    [injectedConsentController],
  );
  const syncCoordinator = useMemo(
    () =>
      injectedSyncCoordinator ??
      new UsageSyncCoordinator({
        usageStatsBridge,
        consentController,
      }),
    [injectedSyncCoordinator, usageStatsBridge, consentController],
  );
  const apiClient = useMemo(
    () =>
      injectedMobileApiClient ??
      new MobileApiClient({
        nativeRefreshHandler: async (currentSession) => {
          const refreshed = await syncCoordinator.refreshStoredSession();
          if (!refreshed) {
            return null;
          }
          const updated: StoredMobileSyncSession = {
            apiBaseUrl: currentSession.apiBaseUrl,
            deviceId: refreshed.deviceId,
            accessToken: refreshed.accessToken,
            refreshToken: refreshed.refreshToken,
          };
          setAuthSession(updated);
          return updated;
        },
      }),
    [injectedMobileApiClient, syncCoordinator],
  );

  const [consent, setConsent] = useState<MobileConsentState>(DEFAULT_MOBILE_CONSENT_STATE);
  const [usageAccess, setUsageAccess] = useState<UsageAccessCheckResult>(INITIAL_USAGE_ACCESS);
  const [summary, setSummary] = useState<LocalUsageSummaryResult | null>(null);
  const [syncStatus, setSyncStatus] = useState<UsageSyncStatusSnapshot>(INITIAL_SYNC_STATUS);
  const [batteryOptimizationIgnored, setBatteryOptimizationIgnored] = useState(true);
  const [locationPermission, setLocationPermission] = useState<LocationPermissionStatus>(
    INITIAL_LOCATION_PERMISSION,
  );
  const [locationServiceStatus, setLocationServiceStatus] = useState<LocationServiceStatusSnapshot>(
    INITIAL_LOCATION_SERVICE_STATUS,
  );
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [busyConsent, setBusyConsent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [settingsLaunchMessage, setSettingsLaunchMessage] = useState<string | null>(null);
  const [locationSettingsMessage, setLocationSettingsMessage] = useState<string | null>(null);

  const [authSession, setAuthSession] = useState<StoredMobileSyncSession | null>(null);
  const [accountUser, setAccountUser] = useState<PublicUser | null>(null);
  const [ownedDevices, setOwnedDevices] = useState<DeviceSummary[]>([]);
  const [activeDevice, setActiveDevice] = useState<DeviceSummary | null>(null);
  const [pairingCode, setPairingCode] = useState<PairingCodeResponse | null>(null);
  const [deviceShares, setDeviceShares] = useState<DeviceShareSummary[]>([]);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [pairingStatus, setPairingStatus] = useState<string | null>(null);

  const persistRefreshedTokens = useCallback(
    async (baseSession: StoredMobileSyncSession, refreshed: AuthSessionResponse) => {
      const updated: StoredMobileSyncSession = {
        apiBaseUrl: baseSession.apiBaseUrl,
        deviceId: baseSession.deviceId,
        accessToken: refreshed.tokens.accessToken,
        refreshToken: refreshed.tokens.refreshToken,
      };
      setAuthSession(updated);
      setAccountUser(refreshed.user);
      await syncCoordinator.saveSession(updated);
      return updated;
    },
    [syncCoordinator],
  );

  const syncServerDeviceConsent = useCallback(
    async (
      session: StoredMobileSyncSession | null,
      deviceId: string | null,
      nextConsent: MobileConsentState,
    ) => {
      if (!session || !deviceId) {
        return;
      }
      try {
        const updatedDevice = await apiClient.updateDevice(
          session,
          deviceId,
          {
            enabledScopes: consentToScopes(nextConsent),
            sharingPaused: nextConsent.sharingPaused,
          },
          async (refreshed) => {
            await persistRefreshedTokens(session, refreshed);
          },
        );
        setActiveDevice(updatedDevice);
      } catch {
        // Offline or transient errors should not block local consent updates.
      }
    },
    [apiClient, persistRefreshedTokens],
  );

  const bindDeviceSession = useCallback(
    async (
      baseSession: StoredMobileSyncSession,
      device: DeviceSummary,
      currentConsent: MobileConsentState,
      currentAccessStatus: UsageAccessCheckResult['status'],
      currentLocationPerm: LocationPermissionStatus,
    ) => {
      const boundSession: StoredMobileSyncSession = {
        ...baseSession,
        deviceId: device.id,
      };
      setAuthSession(boundSession);
      setActiveDevice(device);
      setPairingCode(null);

      await syncCoordinator.saveSession(boundSession);
      await syncServerDeviceConsent(boundSession, device.id, currentConsent);

      if (canCollectUsageData(currentConsent, currentAccessStatus)) {
        setSyncStatus(
          await syncCoordinator.configureSession({
            apiBaseUrl: boundSession.apiBaseUrl,
            deviceId: device.id,
            accessToken: boundSession.accessToken,
            refreshToken: boundSession.refreshToken,
          }),
        );
      }

      if (canCollectLocation(currentConsent, currentLocationPerm)) {
        setLocationServiceStatus(
          await locationSharingBridge.startLocationSharing({
            apiBaseUrl: boundSession.apiBaseUrl,
            deviceId: device.id,
            accessToken: boundSession.accessToken,
            refreshToken: boundSession.refreshToken,
          }),
        );
      }

      const shares = await apiClient.listDeviceShares(
        boundSession,
        device.id,
        async (refreshed) => {
          await persistRefreshedTokens(boundSession, refreshed);
        },
      );
      setDeviceShares(shares);
    },
    [
      apiClient,
      locationSharingBridge,
      persistRefreshedTokens,
      syncCoordinator,
      syncServerDeviceConsent,
    ],
  );

  const restoreStoredAccountSession = useCallback(
    async (
      currentConsent: MobileConsentState,
      currentAccessStatus: UsageAccessCheckResult['status'],
      currentLocationPerm: LocationPermissionStatus,
    ) => {
      const stored = await syncCoordinator.getStoredSession();
      if (!stored) {
        return;
      }

      let activeSession = stored;
      const onRefresh = async (refreshed: AuthSessionResponse) => {
        activeSession = await persistRefreshedTokens(activeSession, refreshed);
      };

      try {
        const user = await apiClient.getMe(activeSession, onRefresh);
        const devices = await apiClient.listDevices(activeSession, onRefresh);
        const ownedAndroid = devices.filter(
          (item) =>
            item.accessRole === 'owner' && item.platform === 'android' && item.unlinkedAt === null,
        );
        setAuthSession(activeSession);
        setAccountUser(user);
        setOwnedDevices(ownedAndroid);

        const matchedDevice = activeSession.deviceId
          ? (ownedAndroid.find((item) => item.id === activeSession.deviceId) ?? null)
          : null;
        if (matchedDevice) {
          await bindDeviceSession(
            activeSession,
            matchedDevice,
            currentConsent,
            currentAccessStatus,
            currentLocationPerm,
          );
        }
      } catch (err) {
        if (err instanceof MobileApiError && err.status === 401) {
          await syncCoordinator.clearAccountSession();
          setAuthSession(null);
          setAccountUser(null);
          setActiveDevice(null);
          setOwnedDevices([]);
          setDeviceShares([]);
        }
      }
    },
    [apiClient, bindDeviceSession, persistRefreshedTokens, syncCoordinator],
  );

  const refreshPermissionAndPreview = useCallback(async () => {
    const [access, locPerm, locStatus, currentConsent, batteryIgnored] = await Promise.all([
      usageStatsBridge.getUsageAccessStatus(),
      locationSharingBridge.getPermissionStatus(),
      locationSharingBridge.getServiceStatus(),
      consentController.loadState(),
      syncCoordinator.isBatteryOptimizationIgnored(),
    ]);

    setUsageAccess(access);
    setLocationPermission(locPerm);
    setLocationServiceStatus(locStatus);
    setConsent(currentConsent);
    setBatteryOptimizationIgnored(batteryIgnored);

    if (locStatus.serviceRunning && !canCollectLocation(currentConsent, locPerm)) {
      const stopped = await locationSharingBridge.stopLocationSharing();
      setLocationServiceStatus(stopped);
    }

    if (access.status !== 'granted') {
      setSummary(null);
      setErrorMessage(null);
      setSyncStatus(await syncCoordinator.getStatus());
      return;
    }

    setLoadingPreview(true);
    setErrorMessage(null);
    try {
      const window = getLocalDayWindow();
      const result = await usageStatsBridge.queryUsageSummary(window.startTimeMs, window.endTimeMs);
      setSummary(result);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to query local usage statistics.',
      );
    } finally {
      setLoadingPreview(false);
    }

    if (canCollectUsageData(currentConsent, access.status)) {
      const latestSync = await syncCoordinator.syncNow();
      setSyncStatus(latestSync);
    } else {
      setSyncStatus(await syncCoordinator.getStatus());
    }
  }, [usageStatsBridge, locationSharingBridge, consentController, syncCoordinator]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      const [storedConsent, access, locPerm] = await Promise.all([
        consentController.loadState(),
        usageStatsBridge.getUsageAccessStatus(),
        locationSharingBridge.getPermissionStatus(),
      ]);
      if (!active) return;
      setConsent(storedConsent);
      await restoreStoredAccountSession(storedConsent, access.status, locPerm);
      if (!active) return;
      await refreshPermissionAndPreview();
    }

    void initialize();

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshPermissionAndPreview();
      }
    });

    return () => {
      active = false;
      appStateSubscription.remove();
    };
  }, [
    consentController,
    locationSharingBridge,
    refreshPermissionAndPreview,
    restoreStoredAccountSession,
    usageStatsBridge,
  ]);

  const handleAcceptDisclosure = useCallback(async () => {
    setBusyConsent(true);
    try {
      const next = await consentController.acceptDisclosure();
      setConsent(next);
    } finally {
      setBusyConsent(false);
    }
  }, [consentController]);

  const handleToggleUsageSharing = useCallback(
    async (nextEnabled: boolean) => {
      setBusyConsent(true);
      try {
        const next = await consentController.setUsageSharingEnabled(nextEnabled);
        setConsent(next);
        await syncServerDeviceConsent(authSession, activeDevice?.id ?? null, next);
        if (!nextEnabled) {
          setSyncStatus(await syncCoordinator.stopAndClearSync());
        } else if (canCollectUsageData(next, usageAccess.status)) {
          if (authSession && activeDevice) {
            await syncCoordinator.configureSession({
              apiBaseUrl: authSession.apiBaseUrl,
              deviceId: activeDevice.id,
              accessToken: authSession.accessToken,
              refreshToken: authSession.refreshToken,
            });
          }
          setSyncStatus(await syncCoordinator.syncNow());
        }
      } finally {
        setBusyConsent(false);
      }
    },
    [
      activeDevice,
      authSession,
      consentController,
      syncCoordinator,
      syncServerDeviceConsent,
      usageAccess.status,
    ],
  );

  const handleToggleLocationSharing = useCallback(
    async (nextEnabled: boolean) => {
      setBusyConsent(true);
      try {
        const next = await consentController.setLocationSharingEnabled(nextEnabled);
        setConsent(next);
        await syncServerDeviceConsent(authSession, activeDevice?.id ?? null, next);
        if (!nextEnabled) {
          const stopped = await locationSharingBridge.stopLocationSharing();
          setLocationServiceStatus(stopped);
        } else if (authSession && activeDevice && canCollectLocation(next, locationPermission)) {
          const started = await locationSharingBridge.startLocationSharing({
            apiBaseUrl: authSession.apiBaseUrl,
            deviceId: activeDevice.id,
            accessToken: authSession.accessToken,
            refreshToken: authSession.refreshToken,
          });
          setLocationServiceStatus(started);
        }
      } finally {
        setBusyConsent(false);
      }
    },
    [
      activeDevice,
      authSession,
      consentController,
      locationPermission,
      locationSharingBridge,
      syncServerDeviceConsent,
    ],
  );

  const handleTogglePause = useCallback(
    async (nextPaused: boolean) => {
      setBusyConsent(true);
      try {
        const next = await consentController.setSharingPaused(nextPaused);
        setConsent(next);
        await syncServerDeviceConsent(authSession, activeDevice?.id ?? null, next);
        if (nextPaused) {
          const [clearedSync, stoppedLocation] = await Promise.all([
            syncCoordinator.stopAndClearSync(),
            locationSharingBridge.stopLocationSharing(),
          ]);
          setSyncStatus(clearedSync);
          setLocationServiceStatus(stoppedLocation);
        } else {
          if (canCollectUsageData(next, usageAccess.status)) {
            if (authSession && activeDevice) {
              await syncCoordinator.configureSession({
                apiBaseUrl: authSession.apiBaseUrl,
                deviceId: activeDevice.id,
                accessToken: authSession.accessToken,
                refreshToken: authSession.refreshToken,
              });
            }
            setSyncStatus(await syncCoordinator.syncNow());
          }
          if (authSession && activeDevice && canCollectLocation(next, locationPermission)) {
            setLocationServiceStatus(
              await locationSharingBridge.startLocationSharing({
                apiBaseUrl: authSession.apiBaseUrl,
                deviceId: activeDevice.id,
                accessToken: authSession.accessToken,
                refreshToken: authSession.refreshToken,
              }),
            );
          }
        }
      } finally {
        setBusyConsent(false);
      }
    },
    [
      activeDevice,
      authSession,
      consentController,
      locationPermission,
      locationSharingBridge,
      syncCoordinator,
      syncServerDeviceConsent,
      usageAccess.status,
    ],
  );

  const handleOpenUsageAccessSettings = useCallback(async () => {
    const result = await usageStatsBridge.openUsageAccessSettings();
    setSettingsLaunchMessage(result.message);
  }, [usageStatsBridge]);

  const handleRequestLocationPermission = useCallback(async () => {
    setBusyConsent(true);
    try {
      const updatedPerm = await locationSharingBridge.requestForegroundPermissionAfterDisclosure(
        consent.disclosureAcceptedAt,
      );
      setLocationPermission(updatedPerm);
      if (authSession && activeDevice && canCollectLocation(consent, updatedPerm)) {
        const started = await locationSharingBridge.startLocationSharing({
          apiBaseUrl: authSession.apiBaseUrl,
          deviceId: activeDevice.id,
          accessToken: authSession.accessToken,
          refreshToken: authSession.refreshToken,
        });
        setLocationServiceStatus(started);
      }
    } finally {
      setBusyConsent(false);
    }
  }, [activeDevice, authSession, consent, locationSharingBridge]);

  const handleOpenLocationSettings = useCallback(async () => {
    const result = await locationSharingBridge.openAppLocationSettings();
    setLocationSettingsMessage(result.message);
  }, [locationSharingBridge]);

  const handleStopLocationSharing = useCallback(async () => {
    setBusyConsent(true);
    try {
      const [nextConsent, stopped] = await Promise.all([
        consentController.setLocationSharingEnabled(false),
        locationSharingBridge.stopLocationSharing(),
      ]);
      setConsent(nextConsent);
      setLocationServiceStatus(stopped);
    } finally {
      setBusyConsent(false);
    }
  }, [consentController, locationSharingBridge]);

  const handleFlushLocation = useCallback(async () => {
    setBusyConsent(true);
    try {
      const updated = await locationSharingBridge.flushPendingLocationPoints();
      setLocationServiceStatus(updated);
    } finally {
      setBusyConsent(false);
    }
  }, [locationSharingBridge]);

  const handleSyncNow = useCallback(async () => {
    setSyncing(true);
    try {
      const updated = await syncCoordinator.syncNow();
      setSyncStatus(updated);
      if (authSession && activeDevice && canCollectLocation(consent, locationPermission)) {
        setLocationServiceStatus(await locationSharingBridge.flushPendingLocationPoints());
      }
    } finally {
      setSyncing(false);
    }
  }, [
    activeDevice,
    authSession,
    consent,
    locationPermission,
    locationSharingBridge,
    syncCoordinator,
  ]);

  const handleToggleAutoSync = useCallback(
    async (enabled: boolean) => {
      setSyncing(true);
      try {
        const updated = await syncCoordinator.setAutoSyncEnabled(enabled);
        setSyncStatus(updated);
      } finally {
        setSyncing(false);
      }
    },
    [syncCoordinator],
  );

  const handleOpenBatterySettings = useCallback(async () => {
    await syncCoordinator.openBatteryOptimizationSettings();
  }, [syncCoordinator]);

  const handleClearQueue = useCallback(async () => {
    setSyncing(true);
    try {
      const cleared = await syncCoordinator.stopAndClearSync();
      setSyncStatus(cleared);
    } finally {
      setSyncing(false);
    }
  }, [syncCoordinator]);

  const handleAuthenticate = useCallback(
    async (
      mode: 'login' | 'register',
      params: { apiBaseUrl: string; email: string; password: string },
    ) => {
      setPairingBusy(true);
      setPairingError(null);
      setPairingStatus(null);
      try {
        const authResult =
          mode === 'login'
            ? await apiClient.login(params.apiBaseUrl, {
                email: params.email,
                password: params.password,
              })
            : await apiClient.register(params.apiBaseUrl, {
                email: params.email,
                password: params.password,
              });

        const baseSession: StoredMobileSyncSession = {
          apiBaseUrl: params.apiBaseUrl.trim().replace(/\/+$/, ''),
          deviceId: null,
          accessToken: authResult.tokens.accessToken,
          refreshToken: authResult.tokens.refreshToken,
        };
        setAuthSession(baseSession);
        setAccountUser(authResult.user);
        await syncCoordinator.saveSession(baseSession);

        const devices = await apiClient.listDevices(baseSession, async (refreshed) => {
          await persistRefreshedTokens(baseSession, refreshed);
        });
        const ownedAndroid = devices.filter(
          (item) =>
            item.accessRole === 'owner' && item.platform === 'android' && item.unlinkedAt === null,
        );
        setOwnedDevices(ownedAndroid);

        if (ownedAndroid.length === 1 && ownedAndroid[0]) {
          await bindDeviceSession(
            baseSession,
            ownedAndroid[0],
            consent,
            usageAccess.status,
            locationPermission,
          );
          setPairingStatus(`Connected to ${ownedAndroid[0].deviceLabel}.`);
        } else {
          setPairingStatus(
            ownedAndroid.length > 1
              ? 'Select an existing Android device or register this phone.'
              : 'Signed in. Register this phone below to generate pairing codes.',
          );
        }
      } catch (error) {
        setPairingError(toFriendlyErrorMessage(error, 'Unable to sign in to TogetherTrack.'));
      } finally {
        setPairingBusy(false);
      }
    },
    [
      apiClient,
      bindDeviceSession,
      consent,
      locationPermission,
      persistRefreshedTokens,
      syncCoordinator,
      usageAccess.status,
    ],
  );

  const handleSignOut = useCallback(async () => {
    setPairingBusy(true);
    setPairingError(null);
    setPairingStatus(null);
    try {
      if (authSession) {
        try {
          await apiClient.logout(authSession.apiBaseUrl, authSession.refreshToken);
        } catch {
          // Proceed with local session erasure even if server logout fails offline.
        }
      }
      await Promise.all([
        syncCoordinator.clearAccountSession(),
        locationSharingBridge.stopLocationSharing(),
      ]);
      setAuthSession(null);
      setAccountUser(null);
      setOwnedDevices([]);
      setActiveDevice(null);
      setPairingCode(null);
      setDeviceShares([]);
      setSyncStatus(await syncCoordinator.getStatus());
      setLocationServiceStatus(await locationSharingBridge.getServiceStatus());
      setPairingStatus('Signed out and cleared device credentials.');
    } finally {
      setPairingBusy(false);
    }
  }, [apiClient, authSession, locationSharingBridge, syncCoordinator]);

  const handleSelectDevice = useCallback(
    async (device: DeviceSummary) => {
      if (!authSession) {
        return;
      }
      setPairingBusy(true);
      setPairingError(null);
      setPairingStatus(null);
      try {
        await bindDeviceSession(
          authSession,
          device,
          consent,
          usageAccess.status,
          locationPermission,
        );
        setPairingStatus(`Linked this phone to ${device.deviceLabel}.`);
      } catch (error) {
        setPairingError(toFriendlyErrorMessage(error, 'Unable to link selected device.'));
      } finally {
        setPairingBusy(false);
      }
    },
    [authSession, bindDeviceSession, consent, locationPermission, usageAccess.status],
  );

  const handleSwitchDevice = useCallback(() => {
    setActiveDevice(null);
    setPairingCode(null);
    setDeviceShares([]);
    setPairingError(null);
    setPairingStatus('Choose another device or register a new Android device.');
  }, []);

  const handleRegisterDevice = useCallback(
    async (deviceLabel: string) => {
      if (!authSession) {
        return;
      }
      setPairingBusy(true);
      setPairingError(null);
      setPairingStatus(null);
      try {
        let currentSession = authSession;
        const created = await apiClient.registerDevice(
          currentSession,
          {
            platform: 'android',
            deviceLabel,
            appVersion: APP_VERSION,
          },
          async (refreshed) => {
            currentSession = await persistRefreshedTokens(currentSession, refreshed);
          },
        );
        setOwnedDevices((prev) => [created, ...prev]);
        await bindDeviceSession(
          currentSession,
          created,
          consent,
          usageAccess.status,
          locationPermission,
        );
        setPairingStatus(`Registered ${created.deviceLabel}. You can now generate a pairing code.`);
      } catch (error) {
        setPairingError(toFriendlyErrorMessage(error, 'Unable to register Android device.'));
      } finally {
        setPairingBusy(false);
      }
    },
    [
      apiClient,
      authSession,
      bindDeviceSession,
      consent,
      locationPermission,
      persistRefreshedTokens,
      usageAccess.status,
    ],
  );

  const handleGeneratePairingCode = useCallback(async () => {
    if (!authSession || !activeDevice) {
      return;
    }
    setPairingBusy(true);
    setPairingError(null);
    setPairingStatus(null);
    try {
      let currentSession = authSession;
      const generated = await apiClient.createPairingCode(
        currentSession,
        activeDevice.id,
        async (refreshed) => {
          currentSession = await persistRefreshedTokens(currentSession, refreshed);
        },
      );
      setPairingCode(generated);
      const shares = await apiClient.listDeviceShares(
        currentSession,
        activeDevice.id,
        async (refreshed) => {
          currentSession = await persistRefreshedTokens(currentSession, refreshed);
        },
      );
      setDeviceShares(shares);
    } catch (error) {
      setPairingError(toFriendlyErrorMessage(error, 'Unable to generate pairing code.'));
    } finally {
      setPairingBusy(false);
    }
  }, [activeDevice, apiClient, authSession, persistRefreshedTokens]);

  const handleRefreshShares = useCallback(async () => {
    if (!authSession || !activeDevice) {
      return;
    }
    setPairingBusy(true);
    setPairingError(null);
    try {
      let currentSession = authSession;
      const shares = await apiClient.listDeviceShares(
        currentSession,
        activeDevice.id,
        async (refreshed) => {
          currentSession = await persistRefreshedTokens(currentSession, refreshed);
        },
      );
      setDeviceShares(shares);
    } catch (error) {
      setPairingError(toFriendlyErrorMessage(error, 'Unable to refresh viewer requests.'));
    } finally {
      setPairingBusy(false);
    }
  }, [activeDevice, apiClient, authSession, persistRefreshedTokens]);

  const handleConfirmShare = useCallback(
    async (share: DeviceShareSummary) => {
      if (!authSession || !activeDevice) {
        return;
      }
      setPairingBusy(true);
      setPairingError(null);
      setPairingStatus(null);
      try {
        let currentSession = authSession;
        const enabledScopes = consentToScopes(consent);
        const scopesToGrant: ShareScope[] = enabledScopes.length > 0 ? enabledScopes : ['usage'];
        const updated = await apiClient.updateDeviceShare(
          currentSession,
          activeDevice.id,
          share.id,
          { status: 'active', scopes: scopesToGrant },
          async (refreshed) => {
            currentSession = await persistRefreshedTokens(currentSession, refreshed);
          },
        );
        setDeviceShares((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setPairingStatus(`Confirmed viewer access (${scopesToGrant.join(', ')}).`);
      } catch (error) {
        setPairingError(toFriendlyErrorMessage(error, 'Unable to confirm viewer share.'));
      } finally {
        setPairingBusy(false);
      }
    },
    [activeDevice, apiClient, authSession, consent, persistRefreshedTokens],
  );

  const handleRevokeShare = useCallback(
    async (share: DeviceShareSummary) => {
      if (!authSession || !activeDevice) {
        return;
      }
      setPairingBusy(true);
      setPairingError(null);
      setPairingStatus(null);
      try {
        let currentSession = authSession;
        const revoked = await apiClient.revokeDeviceShare(
          currentSession,
          activeDevice.id,
          share.id,
          async (refreshed) => {
            currentSession = await persistRefreshedTokens(currentSession, refreshed);
          },
        );
        setDeviceShares((prev) => prev.map((item) => (item.id === revoked.id ? revoked : item)));
        setPairingStatus('Viewer access revoked.');
      } catch (error) {
        setPairingError(toFriendlyErrorMessage(error, 'Unable to revoke viewer access.'));
      } finally {
        setPairingBusy(false);
      }
    },
    [activeDevice, apiClient, authSession, persistRefreshedTokens],
  );

  const statusSummary = describeSharingStatus(consent, usageAccess.status);
  const canCollectForSharing = canCollectUsageData(consent, usageAccess.status);
  const canAutoSyncWhileActive =
    (syncStatus.autoSyncEnabled ?? true) &&
    Boolean(activeDevice) &&
    !consent.sharingPaused &&
    (canCollectForSharing || canCollectLocation(consent, locationPermission));

  useEffect(() => {
    if (!canAutoSyncWhileActive) {
      return;
    }

    const timer = setInterval(() => {
      void syncCoordinator.syncNow().then((updated) => {
        setSyncStatus(updated);
      });
      if (canCollectLocation(consent, locationPermission)) {
        void locationSharingBridge.flushPendingLocationPoints().then((locUpdated) => {
          setLocationServiceStatus(locUpdated);
        });
      }
    }, AUTO_SYNC_INTERVAL_MS);

    return () => {
      clearInterval(timer);
    };
  }, [canAutoSyncWhileActive, consent, locationPermission, locationSharingBridge, syncCoordinator]);

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      style={styles.screen}
      testID="usage-consent-screen"
    >
      <View
        style={[
          styles.statusBanner,
          statusSummary.tone === 'ready'
            ? styles.bannerReady
            : statusSummary.tone === 'paused'
              ? styles.bannerPaused
              : statusSummary.tone === 'attention'
                ? styles.bannerAttention
                : styles.bannerInactive,
        ]}
        testID="persistent-sharing-status"
      >
        <Text style={styles.bannerLabel}>{statusSummary.label}</Text>
        <Text style={styles.bannerDetail}>{statusSummary.detail}</Text>
      </View>

      <PairingAccountCard
        activeDevice={activeDevice}
        apiBaseUrl={authSession?.apiBaseUrl ?? DEFAULT_MOBILE_API_BASE_URL}
        busy={pairingBusy}
        errorMessage={pairingError}
        onConfirmShare={handleConfirmShare}
        onGeneratePairingCode={handleGeneratePairingCode}
        onRefreshShares={handleRefreshShares}
        onRegisterAccount={(params) => handleAuthenticate('register', params)}
        onRegisterDevice={handleRegisterDevice}
        onRevokeShare={handleRevokeShare}
        onSelectDevice={handleSelectDevice}
        onSignIn={(params) => handleAuthenticate('login', params)}
        onSignOut={handleSignOut}
        onSwitchDevice={handleSwitchDevice}
        ownedDevices={ownedDevices}
        pairingCode={pairingCode}
        shares={deviceShares}
        statusMessage={pairingStatus}
        user={accountUser}
      />

      <ProminentDisclosureCard
        busy={busyConsent}
        disclosureAcceptedAt={consent.disclosureAcceptedAt}
        onAcceptDisclosure={handleAcceptDisclosure}
      />

      <ConsentControlsCard
        busy={busyConsent}
        consent={consent}
        onOpenUsageAccessSettings={handleOpenUsageAccessSettings}
        onRecheckUsageAccess={refreshPermissionAndPreview}
        onToggleLocationSharing={handleToggleLocationSharing}
        onTogglePause={handleTogglePause}
        onToggleUsageSharing={handleToggleUsageSharing}
        settingsLaunchMessage={settingsLaunchMessage}
        usageAccess={usageAccess}
      />

      <LocationSharingCard
        busy={busyConsent}
        disclosureAccepted={consent.disclosureAcceptedAt !== null}
        locationSharingEnabled={consent.locationSharingEnabled}
        onFlushNow={handleFlushLocation}
        onOpenAppSettings={handleOpenLocationSettings}
        onRequestForegroundPermission={handleRequestLocationPermission}
        onStopLocationSharing={handleStopLocationSharing}
        permission={locationPermission}
        serviceStatus={locationServiceStatus}
        settingsLaunchMessage={locationSettingsMessage}
        sharingPaused={consent.sharingPaused}
      />

      <SyncStatusCard
        batteryOptimizationIgnored={batteryOptimizationIgnored}
        canSync={canCollectForSharing}
        onClearQueue={handleClearQueue}
        onOpenBatterySettings={handleOpenBatterySettings}
        onSyncNow={handleSyncNow}
        onToggleAutoSync={handleToggleAutoSync}
        status={syncStatus}
        syncing={syncing}
      />

      <LocalUsagePreviewCard
        canCollectForSharing={canCollectForSharing}
        errorMessage={errorMessage}
        loading={loadingPreview}
        onRefreshPreview={refreshPermissionAndPreview}
        permissionStatus={usageAccess.status}
        summary={summary}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  container: {
    padding: 16,
    gap: 16,
  },
  statusBanner: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    gap: 4,
  },
  bannerReady: {
    backgroundColor: '#ECFDF5',
    borderColor: '#6EE7B7',
  },
  bannerPaused: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
  },
  bannerAttention: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
  },
  bannerInactive: {
    backgroundColor: '#E2E8F0',
    borderColor: '#CBD5E1',
  },
  bannerLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  bannerDetail: {
    fontSize: 13,
    lineHeight: 18,
    color: '#334155',
  },
});
