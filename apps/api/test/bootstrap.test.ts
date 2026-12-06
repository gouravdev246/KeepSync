import { describe, expect, it } from 'vitest';
import { healthStatusSchema } from '@togethertrack/shared-validation';
import { getServiceManifest } from '../src/index.js';

describe('api workspace bootstrap', () => {
  it('produces a valid HealthStatus manifest', () => {
    const manifest = getServiceManifest(new Date('2026-12-06T14:00:00Z'));
    const parsed = healthStatusSchema.safeParse(manifest);
    expect(parsed.success).toBe(true);
    expect(manifest.service).toBe('togethertrack-api');
  });
});
