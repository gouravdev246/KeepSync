import { z } from 'zod';
import { DEVICE_PLATFORMS, RETENTION_BOUNDS } from '@togethertrack/shared-types';
import { shareScopesSchema } from './common.js';

export const objectIdSchema = z
  .string({ error: 'Identifier is required.' })
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, { error: 'Invalid resource identifier format.' });

export const devicePlatformSchema = z.enum(DEVICE_PLATFORMS);

export const deviceLabelSchema = z
  .string({ error: 'Device label is required.' })
  .trim()
  .min(1, { error: 'Device label cannot be empty.' })
  .max(80, { error: 'Device label must not exceed 80 characters.' });

export const appVersionSchema = z
  .string({ error: 'App version is required.' })
  .trim()
  .min(1, { error: 'App version cannot be empty.' })
  .max(32, { error: 'App version must not exceed 32 characters.' });

export const registerDeviceRequestSchema = z.strictObject({
  platform: devicePlatformSchema,
  deviceLabel: deviceLabelSchema,
  appVersion: appVersionSchema,
});

export const usageRetentionDaysSchema = z
  .number({ error: 'Usage retention days must be an integer.' })
  .int({ error: 'Usage retention days must be a whole number.' })
  .min(RETENTION_BOUNDS.usageMinDays, {
    error: `Usage retention days must be at least ${RETENTION_BOUNDS.usageMinDays}.`,
  })
  .max(RETENTION_BOUNDS.usageMaxDays, {
    error: `Usage retention days must not exceed ${RETENTION_BOUNDS.usageMaxDays}.`,
  });

export const locationRetentionDaysSchema = z
  .number({ error: 'Location retention days must be an integer.' })
  .int({ error: 'Location retention days must be a whole number.' })
  .min(RETENTION_BOUNDS.locationMinDays, {
    error: `Location retention days must be at least ${RETENTION_BOUNDS.locationMinDays}.`,
  })
  .max(RETENTION_BOUNDS.locationMaxDays, {
    error: `Location retention days must not exceed ${RETENTION_BOUNDS.locationMaxDays}.`,
  });

export const updateDeviceRequestSchema = z
  .strictObject({
    deviceLabel: deviceLabelSchema.optional(),
    appVersion: appVersionSchema.optional(),
    sharingPaused: z.boolean().optional(),
    enabledScopes: shareScopesSchema.optional(),
    usageRetentionDays: usageRetentionDaysSchema.optional(),
    locationRetentionDays: locationRetentionDaysSchema.optional(),
  })
  .refine(
    (value) =>
      value.deviceLabel !== undefined ||
      value.appVersion !== undefined ||
      value.sharingPaused !== undefined ||
      value.enabledScopes !== undefined ||
      value.usageRetentionDays !== undefined ||
      value.locationRetentionDays !== undefined,
    { error: 'At least one device field must be provided.' },
  );

export const batteryLevelSchema = z
  .number({ error: 'Battery level must be a number.' })
  .int({ error: 'Battery level must be a whole percentage.' })
  .min(0, { error: 'Battery level cannot be negative.' })
  .max(100, { error: 'Battery level cannot exceed 100.' });

export const updateDeviceBatteryRequestSchema = z.strictObject({
  batteryLevel: batteryLevelSchema,
  batteryCharging: z.boolean().optional(),
});

export const pairingCodeInputSchema = z
  .string({ error: 'Pairing code is required.' })
  .trim()
  .transform((raw) => raw.replace(/[\s-]+/g, '').toUpperCase())
  .pipe(
    z
      .string()
      .min(6, { error: 'Pairing code is too short.' })
      .max(32, { error: 'Pairing code is too long.' })
      .regex(/^[A-Z0-9]+$/, { error: 'Pairing code must be alphanumeric.' }),
  );

export const acceptPairingRequestSchema = z.strictObject({
  code: pairingCodeInputSchema,
});

export const updateDeviceShareRequestSchema = z
  .strictObject({
    status: z.enum(['active', 'revoked']).optional(),
    scopes: shareScopesSchema.optional(),
  })
  .refine((value) => value.status !== undefined || value.scopes !== undefined, {
    error: 'At least one of status or scopes must be provided.',
  });
