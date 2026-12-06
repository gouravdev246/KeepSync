import { describe, expect, it } from 'vitest';
import {
  ConsentController,
  InMemoryConsentStorageAdapter,
  canCollectUsageData,
  describeSharingStatus,
} from '../src/services/consentController';

describe('ConsentController', () => {
  it('starts with disclosure unaccepted and all sharing disabled by default', async () => {
    const storage = new InMemoryConsentStorageAdapter();
    const controller = new ConsentController(storage);

    const state = await controller.loadState();
    expect(state.disclosureAcceptedAt).toBeNull();
    expect(state.usageSharingEnabled).toBe(false);
    expect(state.locationSharingEnabled).toBe(false);
    expect(state.sharingPaused).toBe(false);
    expect(canCollectUsageData(state, 'granted')).toBe(false);

    await expect(controller.setUsageSharingEnabled(true)).rejects.toThrow(/disclosure/i);
  });

  it('persists consent toggles cleanly across recreated controller instances', async () => {
    const sharedStorage = new InMemoryConsentStorageAdapter();
    const writer = new ConsentController(sharedStorage);

    await writer.acceptDisclosure(new Date('2026-12-06T10:00:00.000Z'));
    await writer.setUsageSharingEnabled(true, new Date('2026-12-06T10:01:00.000Z'));

    const reloaded = await new ConsentController(sharedStorage).loadState();
    expect(reloaded.disclosureAcceptedAt).toBe('2026-12-06T10:00:00.000Z');
    expect(reloaded.usageSharingEnabled).toBe(true);
    expect(reloaded.locationSharingEnabled).toBe(false);
    expect(canCollectUsageData(reloaded, 'granted')).toBe(true);
  });

  it('stops collection immediately when disabled, paused, or OS permission is revoked', async () => {
    const sharedStorage = new InMemoryConsentStorageAdapter();
    const controller = new ConsentController(sharedStorage);

    await controller.acceptDisclosure();
    const enabled = await controller.setUsageSharingEnabled(true);
    expect(canCollectUsageData(enabled, 'granted')).toBe(true);

    // Revoking Usage Access in Android Settings immediately blocks collection
    expect(canCollectUsageData(enabled, 'denied')).toBe(false);
    expect(describeSharingStatus(enabled, 'denied').tone).toBe('attention');

    // Pausing sharing immediately halts collection even while OS permission remains granted
    const paused = await controller.setSharingPaused(true);
    expect(canCollectUsageData(paused, 'granted')).toBe(false);
    expect(describeSharingStatus(paused, 'granted').tone).toBe('paused');

    // Disabling usage sharing stops collection cleanly
    await controller.setSharingPaused(false);
    const disabled = await controller.setUsageSharingEnabled(false);
    expect(canCollectUsageData(disabled, 'granted')).toBe(false);

    const cleared = await controller.disableAllSharing();
    expect(cleared.usageSharingEnabled).toBe(false);
    expect(cleared.locationSharingEnabled).toBe(false);
    expect(cleared.sharingPaused).toBe(false);
  });
});
