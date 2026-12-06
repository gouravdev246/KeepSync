import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ConsentControlsCard } from '../components/ConsentControlsCard';
import { LocalUsagePreviewCard } from '../components/LocalUsagePreviewCard';
import { LocationSharingCard } from '../components/LocationSharingCard';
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
  type UsageStatsBridge,
  defaultUsageStatsBridge,
  getLocalDayWindow,
} from '../services/usageStatsBridge';
import { UsageSyncCoordinator } from '../services/usageSyncService';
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

  const [consent, setConsent] = useState<MobileConsentState>(DEFAULT_MOBILE_CONSENT_STATE);
  const [usageAccess, setUsageAccess] = useState<UsageAccessCheckResult>(INITIAL_USAGE_ACCESS);
  const [summary, setSummary] = useState<LocalUsageSummaryResult | null>(null);
  const [syncStatus, setSyncStatus] = useState<UsageSyncStatusSnapshot>(INITIAL_SYNC_STATUS);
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

  const refreshPermissionAndPreview = useCallback(async () => {
    const [access, locPerm, locStatus, currentConsent] = await Promise.all([
      usageStatsBridge.getUsageAccessStatus(),
      locationSharingBridge.getPermissionStatus(),
      locationSharingBridge.getServiceStatus(),
      consentController.loadState(),
    ]);

    setUsageAccess(access);
    setLocationPermission(locPerm);
    setLocationServiceStatus(locStatus);
    setConsent(currentConsent);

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
      const storedConsent = await consentController.loadState();
      if (!active) return;
      setConsent(storedConsent);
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
  }, [consentController, refreshPermissionAndPreview]);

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
        if (!nextEnabled) {
          setSyncStatus(await syncCoordinator.stopAndClearSync());
        } else if (canCollectUsageData(next, usageAccess.status)) {
          setSyncStatus(await syncCoordinator.syncNow());
        }
      } finally {
        setBusyConsent(false);
      }
    },
    [consentController, syncCoordinator, usageAccess.status],
  );

  const handleToggleLocationSharing = useCallback(
    async (nextEnabled: boolean) => {
      setBusyConsent(true);
      try {
        const next = await consentController.setLocationSharingEnabled(nextEnabled);
        setConsent(next);
        if (!nextEnabled) {
          const stopped = await locationSharingBridge.stopLocationSharing();
          setLocationServiceStatus(stopped);
        }
      } finally {
        setBusyConsent(false);
      }
    },
    [consentController, locationSharingBridge],
  );

  const handleTogglePause = useCallback(
    async (nextPaused: boolean) => {
      setBusyConsent(true);
      try {
        const next = await consentController.setSharingPaused(nextPaused);
        setConsent(next);
        if (nextPaused) {
          const [clearedSync, stoppedLocation] = await Promise.all([
            syncCoordinator.stopAndClearSync(),
            locationSharingBridge.stopLocationSharing(),
          ]);
          setSyncStatus(clearedSync);
          setLocationServiceStatus(stoppedLocation);
        } else if (canCollectUsageData(next, usageAccess.status)) {
          setSyncStatus(await syncCoordinator.syncNow());
        }
      } finally {
        setBusyConsent(false);
      }
    },
    [consentController, syncCoordinator, locationSharingBridge, usageAccess.status],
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
    } finally {
      setBusyConsent(false);
    }
  }, [locationSharingBridge, consent.disclosureAcceptedAt]);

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
    } finally {
      setSyncing(false);
    }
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

  const statusSummary = describeSharingStatus(consent, usageAccess.status);
  const canCollectForSharing = canCollectUsageData(consent, usageAccess.status);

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
        canSync={canCollectForSharing}
        onClearQueue={handleClearQueue}
        onSyncNow={handleSyncNow}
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
