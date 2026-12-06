import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface NativeConsentState {
  disclosureAcceptedAt: string | null;
  usageSharingEnabled: boolean;
  locationSharingEnabled: boolean;
  sharingPaused: boolean;
  updatedAt: string | null;
}

export interface Spec extends TurboModule {
  getConsentState(): Promise<NativeConsentState>;
  saveConsentState(
    disclosureAcceptedAt: string | null,
    usageSharingEnabled: boolean,
    locationSharingEnabled: boolean,
    sharingPaused: boolean,
    updatedAt: string | null,
  ): Promise<NativeConsentState>;
  clearConsentState(): Promise<void>;
}

export default TurboModuleRegistry.get<Spec>('TogetherTrackConsentPreferences');
