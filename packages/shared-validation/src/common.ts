import { z } from 'zod';
import { API_ERROR_CODES, SHARE_SCOPES } from '@togethertrack/shared-types';

export const shareScopeSchema = z.enum(SHARE_SCOPES);

export const shareScopesSchema = z
  .array(shareScopeSchema)
  .max(SHARE_SCOPES.length)
  .refine((scopes) => new Set(scopes).size === scopes.length, {
    error: 'Duplicate sharing scopes are not allowed.',
  });

export const isoDateSchema = z.iso.date();

export const isoTimestampSchema = z.iso.datetime({ offset: true });

export const coordinatesSchema = z.strictObject({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyMeters: z.number().finite().min(0).max(50_000),
});

export const apiErrorSchema = z.strictObject({
  code: z.enum(API_ERROR_CODES),
  message: z.string().min(1).max(500),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const healthStatusSchema = z.strictObject({
  status: z.enum(['ok', 'degraded']),
  service: z.string().min(1),
  version: z.string().min(1),
  timestamp: isoTimestampSchema,
  checks: z
    .strictObject({
      database: z.enum(['connected', 'disconnected', 'not_configured']),
    })
    .optional(),
});

export function createApiSuccessSchema<T extends z.ZodType>(dataSchema: T) {
  return z.strictObject({
    data: dataSchema,
    error: z.null(),
    requestId: z.string().min(1),
  });
}
