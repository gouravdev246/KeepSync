import { describe, expect, it } from 'vitest';
import {
  coordinatesSchema,
  createApiSuccessSchema,
  healthStatusSchema,
  isoDateSchema,
  isoTimestampSchema,
  shareScopesSchema,
} from '../src/index.js';

describe('shared-validation schemas', () => {
  it('accepts valid unique scopes and rejects unknown or duplicate scopes', () => {
    expect(shareScopesSchema.safeParse([]).success).toBe(true);
    expect(shareScopesSchema.safeParse(['usage', 'location']).success).toBe(true);
    expect(shareScopesSchema.safeParse(['usage', 'usage']).success).toBe(false);
    expect(shareScopesSchema.safeParse(['keystrokes']).success).toBe(false);
  });

  it('validates ISO dates and offset-aware timestamps', () => {
    expect(isoDateSchema.safeParse('2026-12-06').success).toBe(true);
    expect(isoDateSchema.safeParse('12/06/2026').success).toBe(false);
    expect(isoTimestampSchema.safeParse('2026-12-06T14:00:00Z').success).toBe(true);
    expect(isoTimestampSchema.safeParse('2026-12-06T14:00:00+05:30').success).toBe(true);
    expect(isoTimestampSchema.safeParse('not-a-date').success).toBe(false);
  });

  it('rejects out-of-range coordinates and non-finite numbers', () => {
    expect(
      coordinatesSchema.safeParse({
        latitude: 37.422,
        longitude: -122.084,
        accuracyMeters: 15,
      }).success,
    ).toBe(true);

    expect(
      coordinatesSchema.safeParse({
        latitude: 91,
        longitude: 0,
        accuracyMeters: 10,
      }).success,
    ).toBe(false);

    expect(
      coordinatesSchema.safeParse({
        latitude: Number.NaN,
        longitude: 0,
        accuracyMeters: 10,
      }).success,
    ).toBe(false);
  });

  it('validates API health envelope strictly', () => {
    const schema = createApiSuccessSchema(healthStatusSchema);
    const parsed = schema.safeParse({
      data: {
        status: 'ok',
        service: 'togethertrack-api',
        version: '0.0.1',
        timestamp: '2026-12-06T14:00:00Z',
      },
      error: null,
      requestId: 'req-123',
    });
    expect(parsed.success).toBe(true);
  });
});
