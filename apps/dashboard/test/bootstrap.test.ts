import { describe, expect, it } from 'vitest';
import { SHARE_SCOPES } from '@togethertrack/shared-types';
import { DASHBOARD_APP_META, formatShareScopeLabel } from '../src/index';

describe('dashboard workspace bootstrap', () => {
  it('exposes readable labels for every sharing scope', () => {
    expect(DASHBOARD_APP_META.name).toBe('togethertrack-dashboard');
    for (const scope of SHARE_SCOPES) {
      expect(formatShareScopeLabel(scope).length).toBeGreaterThan(0);
    }
  });
});
