import { describe, expect, it } from 'vitest';
import type { DeviceSummary } from '@togethertrack/shared-types';
import {
  computeFreshnessState,
  filterDevices,
  resolveDeviceViewerCapabilities,
} from '../src/lib/freshness';

function makeDevice(overrides: Partial<DeviceSummary> = {}): DeviceSummary {
  return {
    id: 'dev-1',
    ownerUserId: 'owner-1',
    platform: 'android',
    deviceLabel: 'Pixel 9',
    appVersion: '0.1.0',
    sharingPaused: false,
    enabledScopes: ['usage'],
    lastSeenAt: '2026-12-06T14:00:00Z',
    createdAt: '2026-12-01T10:00:00Z',
    unlinkedAt: null,
    accessRole: 'owner',
    ...overrides,
  };
}

describe('freshness, scope capability, and filtering helpers', () => {
  it('evaluates never_synced, fresh, and stale timestamps accurately', () => {
    const now = new Date('2026-12-06T14:30:00Z');

    expect(computeFreshnessState(null, now).status).toBe('never_synced');

    const fresh = computeFreshnessState('2026-12-06T14:10:00Z', now, 'UTC');
    expect(fresh.status).toBe('fresh');
    expect(fresh.label).toContain('20m ago');
    expect(fresh.formattedTimestamp).toContain('UTC');

    const stale = computeFreshnessState('2026-12-06T12:00:00Z', now, 'UTC');
    expect(stale.status).toBe('stale');
    expect(stale.label.toLowerCase()).toContain('stale');
    expect(stale.label.toLowerCase()).toContain('do not treat as live');
  });

  it('enforces viewer capabilities by share status and granted scopes', () => {
    const pendingViewerDevice = makeDevice({
      accessRole: 'viewer',
      viewerShare: {
        shareId: 'share-1',
        status: 'pending',
        scopes: [],
        consentedAt: null,
      },
    });
    const pendingCaps = resolveDeviceViewerCapabilities(pendingViewerDevice);
    expect(pendingCaps.canViewUsage).toBe(false);
    expect(pendingCaps.canViewLocation).toBe(false);
    expect(pendingCaps.isPendingViewer).toBe(true);

    const usageOnlyViewer = makeDevice({
      accessRole: 'viewer',
      viewerShare: {
        shareId: 'share-1',
        status: 'active',
        scopes: ['usage'],
        consentedAt: '2026-12-06T13:00:00Z',
      },
    });
    const usageCaps = resolveDeviceViewerCapabilities(usageOnlyViewer);
    expect(usageCaps.canViewUsage).toBe(true);
    expect(usageCaps.canViewLocation).toBe(false);
  });

  it('filters devices by query, role, and scope', () => {
    const devices: DeviceSummary[] = [
      makeDevice({
        id: '1',
        deviceLabel: 'Work Pixel',
        accessRole: 'owner',
        enabledScopes: ['usage'],
      }),
      makeDevice({
        id: '2',
        deviceLabel: 'Family Tablet',
        accessRole: 'viewer',
        viewerShare: {
          shareId: 's-2',
          status: 'active',
          scopes: ['usage', 'location'],
          consentedAt: '2026-12-06T12:00:00Z',
        },
      }),
    ];

    expect(filterDevices(devices, { query: 'tablet' }).map((d) => d.id)).toEqual(['2']);
    expect(filterDevices(devices, { roleFilter: 'owner' }).map((d) => d.id)).toEqual(['1']);
    expect(filterDevices(devices, { scopeFilter: 'location' }).map((d) => d.id)).toEqual(['2']);
  });
});
