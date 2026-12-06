import { describe, expect, it } from 'vitest';
import {
  ANDROID_COMPATIBILITY_TARGET,
  RETENTION_DEFAULTS,
  SHARE_SCOPES,
  isApiErrorResponse,
  type ApiResponse,
} from '../src/index.js';

describe('shared-types contracts', () => {
  it('defines explicit Android SDK and retention defaults', () => {
    expect(SHARE_SCOPES).toEqual(['usage', 'location']);
    expect(RETENTION_DEFAULTS).toEqual({ usageDays: 30, locationDays: 7 });
    expect(ANDROID_COMPATIBILITY_TARGET.minSdkVersion).toBeGreaterThanOrEqual(24);
    expect(ANDROID_COMPATIBILITY_TARGET.targetSdkVersion).toBeGreaterThanOrEqual(35);
  });

  it('distinguishes API success and error envelopes', () => {
    const okResponse: ApiResponse<{ healthy: boolean }> = {
      data: { healthy: true },
      error: null,
      requestId: 'req-1',
    };
    const errResponse: ApiResponse<{ healthy: boolean }> = {
      data: null,
      error: {
        code: 'PERMISSION_SCOPE_REQUIRED',
        message: 'Viewer lacks scope.',
      },
      requestId: 'req-2',
    };

    expect(isApiErrorResponse(okResponse)).toBe(false);
    expect(isApiErrorResponse(errResponse)).toBe(true);
  });
});
