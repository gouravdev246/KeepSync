import { describe, expect, it } from 'vitest';
import {
  acceptPairingRequestSchema,
  objectIdSchema,
  registerDeviceRequestSchema,
  updateDeviceBatteryRequestSchema,
  updateDeviceRequestSchema,
  updateDeviceShareRequestSchema,
} from '../src/index.js';

describe('device and pairing validation schemas', () => {
  it('validates device registration and rejects non-android platforms or blank labels', () => {
    expect(
      registerDeviceRequestSchema.safeParse({
        platform: 'android',
        deviceLabel: 'Pixel 9a',
        appVersion: '0.1.0',
      }).success,
    ).toBe(true);

    expect(
      registerDeviceRequestSchema.safeParse({
        platform: 'ios',
        deviceLabel: 'iPhone',
        appVersion: '0.1.0',
      }).success,
    ).toBe(false);

    expect(
      registerDeviceRequestSchema.safeParse({
        platform: 'android',
        deviceLabel: '   ',
        appVersion: '0.1.0',
      }).success,
    ).toBe(false);
  });

  it('normalizes pairing codes and rejects malformed characters', () => {
    const parsed = acceptPairingRequestSchema.safeParse({
      code: '  ab34-cd56 ',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.code).toBe('AB34CD56');
    }

    expect(
      acceptPairingRequestSchema.safeParse({
        code: 'ab_cd$12',
      }).success,
    ).toBe(false);
  });

  it('requires non-empty updates on device and share patch requests', () => {
    expect(updateDeviceRequestSchema.safeParse({}).success).toBe(false);
    expect(updateDeviceRequestSchema.safeParse({ sharingPaused: true }).success).toBe(true);
    expect(
      updateDeviceRequestSchema.safeParse({ usageRetentionDays: 14, locationRetentionDays: 3 })
        .success,
    ).toBe(true);
    expect(updateDeviceRequestSchema.safeParse({ usageRetentionDays: 0 }).success).toBe(false);
    expect(updateDeviceRequestSchema.safeParse({ locationRetentionDays: 91 }).success).toBe(false);

    expect(updateDeviceShareRequestSchema.safeParse({}).success).toBe(false);
    expect(
      updateDeviceShareRequestSchema.safeParse({
        status: 'active',
        scopes: ['usage'],
      }).success,
    ).toBe(true);
    expect(
      updateDeviceShareRequestSchema.safeParse({
        status: 'pending',
      }).success,
    ).toBe(false);
  });

  it('validates 24-character hex ObjectIds', () => {
    expect(objectIdSchema.safeParse('65f1a2b3c4d5e6f7a8b9c0d1').success).toBe(true);
    expect(objectIdSchema.safeParse('not-an-object-id').success).toBe(false);
  });

  it('validates device battery upload payloads within 0..100 integers', () => {
    expect(
      updateDeviceBatteryRequestSchema.safeParse({ batteryLevel: 81, batteryCharging: true })
        .success,
    ).toBe(true);
    expect(updateDeviceBatteryRequestSchema.safeParse({ batteryLevel: 0 }).success).toBe(true);
    expect(updateDeviceBatteryRequestSchema.safeParse({ batteryLevel: 100 }).success).toBe(true);
    expect(updateDeviceBatteryRequestSchema.safeParse({ batteryLevel: -1 }).success).toBe(false);
    expect(updateDeviceBatteryRequestSchema.safeParse({ batteryLevel: 101 }).success).toBe(false);
    expect(updateDeviceBatteryRequestSchema.safeParse({ batteryLevel: 50.5 }).success).toBe(false);
    expect(
      updateDeviceBatteryRequestSchema.safeParse({ batteryLevel: 50, extraField: true }).success,
    ).toBe(false);
  });
});
