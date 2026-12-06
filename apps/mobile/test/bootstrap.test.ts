import { describe, expect, it } from 'vitest';
import { DEFAULT_CONSENT_STATE, MOBILE_APP_META } from '../src/index';

describe('mobile workspace bootstrap', () => {
  it('keeps all sharing toggles off by default', () => {
    expect(DEFAULT_CONSENT_STATE.usageSharingEnabled).toBe(false);
    expect(DEFAULT_CONSENT_STATE.locationSharingEnabled).toBe(false);
  });

  it('targets Android-first compatibility levels', () => {
    expect(MOBILE_APP_META.platform).toBe('android');
    expect(MOBILE_APP_META.androidSdk.minSdkVersion).toBeGreaterThanOrEqual(24);
    expect(MOBILE_APP_META.androidSdk.targetSdkVersion).toBeGreaterThanOrEqual(35);
  });
});
