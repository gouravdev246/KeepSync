import nativeConsentPreferences, {
  type Spec as ConsentPreferencesSpec,
} from '../specs/NativeConsentPreferences';
import type { MobileConsentState, UsageAccessStatus } from '../types/usageStats';

export const DEFAULT_MOBILE_CONSENT_STATE: MobileConsentState = {
  disclosureAcceptedAt: null,
  usageSharingEnabled: false,
  locationSharingEnabled: false,
  sharingPaused: false,
  updatedAt: null,
};

export interface ConsentStorageAdapter {
  load(): Promise<MobileConsentState | null>;
  save(state: MobileConsentState): Promise<MobileConsentState>;
  clear(): Promise<void>;
}

export class InMemoryConsentStorageAdapter implements ConsentStorageAdapter {
  private current: MobileConsentState | null = null;

  constructor(initialState: MobileConsentState | null = null) {
    this.current = initialState ? { ...initialState } : null;
  }

  async load(): Promise<MobileConsentState | null> {
    return this.current ? { ...this.current } : null;
  }

  async save(state: MobileConsentState): Promise<MobileConsentState> {
    this.current = { ...state };
    return { ...this.current };
  }

  async clear(): Promise<void> {
    this.current = null;
  }
}

export class NativeConsentStorageAdapter implements ConsentStorageAdapter {
  private readonly nativeModule: ConsentPreferencesSpec | null;
  private readonly fallback = new InMemoryConsentStorageAdapter();

  constructor(nativeModule: ConsentPreferencesSpec | null | undefined = nativeConsentPreferences) {
    this.nativeModule = nativeModule ?? null;
  }

  async load(): Promise<MobileConsentState | null> {
    if (!this.nativeModule) {
      return this.fallback.load();
    }
    const raw = await this.nativeModule.getConsentState();
    return {
      disclosureAcceptedAt: raw.disclosureAcceptedAt ?? null,
      usageSharingEnabled: Boolean(raw.usageSharingEnabled),
      locationSharingEnabled: Boolean(raw.locationSharingEnabled),
      sharingPaused: Boolean(raw.sharingPaused),
      updatedAt: raw.updatedAt ?? null,
    };
  }

  async save(state: MobileConsentState): Promise<MobileConsentState> {
    if (!this.nativeModule) {
      return this.fallback.save(state);
    }
    const saved = await this.nativeModule.saveConsentState(
      state.disclosureAcceptedAt,
      state.usageSharingEnabled,
      state.locationSharingEnabled,
      state.sharingPaused,
      state.updatedAt,
    );
    return {
      disclosureAcceptedAt: saved.disclosureAcceptedAt ?? null,
      usageSharingEnabled: Boolean(saved.usageSharingEnabled),
      locationSharingEnabled: Boolean(saved.locationSharingEnabled),
      sharingPaused: Boolean(saved.sharingPaused),
      updatedAt: saved.updatedAt ?? null,
    };
  }

  async clear(): Promise<void> {
    if (!this.nativeModule) {
      return this.fallback.clear();
    }
    await this.nativeModule.clearConsentState();
  }
}

export function canCollectUsageData(
  consent: MobileConsentState,
  permissionStatus: UsageAccessStatus,
): boolean {
  return (
    consent.disclosureAcceptedAt !== null &&
    consent.usageSharingEnabled &&
    !consent.sharingPaused &&
    permissionStatus === 'granted'
  );
}

export interface SharingStatusSummary {
  readonly label: string;
  readonly detail: string;
  readonly tone: 'inactive' | 'paused' | 'attention' | 'ready';
}

export function describeSharingStatus(
  consent: MobileConsentState,
  permissionStatus: UsageAccessStatus,
): SharingStatusSummary {
  if (!consent.disclosureAcceptedAt) {
    return {
      label: 'Off by default — Review disclosure first',
      detail: 'No screen-time or location data is collected until you review and opt in.',
      tone: 'inactive',
    };
  }

  if (consent.sharingPaused) {
    return {
      label: 'Paused by device owner',
      detail: 'All activity collection and uploads are paused until you resume.',
      tone: 'paused',
    };
  }

  if (!consent.usageSharingEnabled && !consent.locationSharingEnabled) {
    return {
      label: 'Sharing turned off',
      detail: 'Toggles are off. You can still inspect your own device preview privately.',
      tone: 'inactive',
    };
  }

  if (consent.usageSharingEnabled && permissionStatus === 'denied') {
    return {
      label: 'Usage Access required in Android Settings',
      detail: 'Screen-time sharing is opted in, but Android Usage Access is currently denied.',
      tone: 'attention',
    };
  }

  if (consent.usageSharingEnabled && permissionStatus === 'unavailable') {
    return {
      label: 'Usage Access unavailable on this runtime',
      detail: 'Open TogetherTrack on an Android device with Usage Access support to read stats.',
      tone: 'attention',
    };
  }

  return {
    label: 'Screen-time collection opted in (Local preview ready)',
    detail:
      'Usage summaries are readable locally via Android Usage Access. Automatic background upload to paired viewers is added in Milestone 5.',
    tone: 'ready',
  };
}

export class ConsentController {
  private readonly storage: ConsentStorageAdapter;

  constructor(storage: ConsentStorageAdapter = new NativeConsentStorageAdapter()) {
    this.storage = storage;
  }

  async loadState(): Promise<MobileConsentState> {
    const stored = await this.storage.load();
    if (!stored) {
      return { ...DEFAULT_MOBILE_CONSENT_STATE };
    }
    // Safety invariant: sharing toggles cannot remain true without disclosure acceptance.
    if (!stored.disclosureAcceptedAt) {
      return {
        ...DEFAULT_MOBILE_CONSENT_STATE,
        updatedAt: stored.updatedAt,
      };
    }
    return stored;
  }

  async acceptDisclosure(now: Date = new Date()): Promise<MobileConsentState> {
    const current = await this.loadState();
    const nowIso = now.toISOString();
    const next: MobileConsentState = {
      ...current,
      disclosureAcceptedAt: current.disclosureAcceptedAt ?? nowIso,
      updatedAt: nowIso,
    };
    return this.storage.save(next);
  }

  async setUsageSharingEnabled(
    enabled: boolean,
    now: Date = new Date(),
  ): Promise<MobileConsentState> {
    const current = await this.loadState();
    if (enabled && !current.disclosureAcceptedAt) {
      throw new Error('Review and accept the data disclosure before enabling usage sharing.');
    }
    const next: MobileConsentState = {
      ...current,
      usageSharingEnabled: enabled,
      updatedAt: now.toISOString(),
    };
    return this.storage.save(next);
  }

  async setLocationSharingEnabled(
    enabled: boolean,
    now: Date = new Date(),
  ): Promise<MobileConsentState> {
    const current = await this.loadState();
    if (enabled && !current.disclosureAcceptedAt) {
      throw new Error('Review and accept the data disclosure before enabling location sharing.');
    }
    const next: MobileConsentState = {
      ...current,
      locationSharingEnabled: enabled,
      updatedAt: now.toISOString(),
    };
    return this.storage.save(next);
  }

  async setSharingPaused(paused: boolean, now: Date = new Date()): Promise<MobileConsentState> {
    const current = await this.loadState();
    const next: MobileConsentState = {
      ...current,
      sharingPaused: paused,
      updatedAt: now.toISOString(),
    };
    return this.storage.save(next);
  }

  async disableAllSharing(now: Date = new Date()): Promise<MobileConsentState> {
    const current = await this.loadState();
    const next: MobileConsentState = {
      ...current,
      usageSharingEnabled: false,
      locationSharingEnabled: false,
      sharingPaused: false,
      updatedAt: now.toISOString(),
    };
    return this.storage.save(next);
  }
}
