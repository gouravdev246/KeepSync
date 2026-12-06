import { z } from 'zod';
import { coordinatesSchema, isoDateSchema, isoTimestampSchema } from './common.js';

export const MAX_USAGE_APPS_PER_DAY = 100;
export const MAX_DAILY_FOREGROUND_MINUTES = 1500; // Accounts for 25h DST fall-back days.
export const MAX_LOCATION_HISTORY_LIMIT = 200;

export function isValidIanaTimezone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export const ianaTimezoneSchema = z
  .string({ error: 'Timezone is required.' })
  .trim()
  .min(1, { error: 'Timezone cannot be empty.' })
  .max(64, { error: 'Timezone identifier is too long.' })
  .refine(isValidIanaTimezone, { error: 'Invalid IANA timezone identifier.' });

export const usageAppEntrySchema = z.strictObject({
  packageName: z
    .string({ error: 'App packageName is required.' })
    .trim()
    .min(1, { error: 'App packageName cannot be empty.' })
    .max(200, { error: 'App packageName must not exceed 200 characters.' })
    .regex(/^[a-zA-Z0-9._-]+$/, {
      error: 'App packageName contains unsupported characters.',
    }),
  displayName: z
    .string({ error: 'App displayName is required.' })
    .trim()
    .min(1, { error: 'App displayName cannot be empty.' })
    .max(120, { error: 'App displayName must not exceed 120 characters.' }),
  foregroundMinutes: z
    .number({ error: 'foregroundMinutes must be a number.' })
    .int({ error: 'foregroundMinutes must be a whole integer.' })
    .min(0, { error: 'foregroundMinutes cannot be negative.' })
    .max(MAX_DAILY_FOREGROUND_MINUTES, {
      error: `foregroundMinutes cannot exceed ${MAX_DAILY_FOREGROUND_MINUTES}.`,
    }),
});

export const upsertUsageDailyRequestSchema = z.strictObject({
  localDate: isoDateSchema,
  timezone: ianaTimezoneSchema,
  totalForegroundMinutes: z
    .number({ error: 'totalForegroundMinutes must be a number.' })
    .int({ error: 'totalForegroundMinutes must be a whole integer.' })
    .min(0, { error: 'totalForegroundMinutes cannot be negative.' })
    .max(MAX_DAILY_FOREGROUND_MINUTES, {
      error: `totalForegroundMinutes cannot exceed ${MAX_DAILY_FOREGROUND_MINUTES}.`,
    }),
  apps: z
    .array(usageAppEntrySchema)
    .max(MAX_USAGE_APPS_PER_DAY, {
      error: `apps cannot exceed ${MAX_USAGE_APPS_PER_DAY} entries per day.`,
    })
    .refine((apps) => new Set(apps.map((item) => item.packageName)).size === apps.length, {
      error: 'Duplicate packageName entries are not allowed.',
    }),
  collectedAt: isoTimestampSchema,
});

export const usageDailyQuerySchema = z
  .strictObject({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    days: z.coerce.number().int().min(1).max(90).optional(),
  })
  .refine((query) => !(query.from && query.to && query.from > query.to), {
    error: 'Query "from" date cannot be after "to" date.',
  });

export const createLocationPointRequestSchema = z.strictObject({
  ...coordinatesSchema.shape,
  recordedAt: isoTimestampSchema,
});

export const locationHistoryQuerySchema = z
  .strictObject({
    from: isoTimestampSchema.optional(),
    to: isoTimestampSchema.optional(),
    limit: z.coerce.number().int().min(1).max(MAX_LOCATION_HISTORY_LIMIT).optional(),
  })
  .refine(
    (query) => {
      if (!query.from || !query.to) {
        return true;
      }
      return new Date(query.from).getTime() <= new Date(query.to).getTime();
    },
    {
      error: 'Query "from" timestamp cannot be after "to" timestamp.',
    },
  );
