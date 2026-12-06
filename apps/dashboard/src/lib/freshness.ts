import type { DeviceSummary, ShareScope } from '@togethertrack/shared-types';

export type FreshnessStatus = 'fresh' | 'stale' | 'never_synced';

export interface FreshnessEvaluation {
  status: FreshnessStatus;
  label: string;
  ageMinutes: number | null;
  formattedTimestamp: string | null;
}

const STALE_THRESHOLD_MINUTES = 60;

export function formatTimestampWithZone(
  isoTimestamp: string | null,
  timeZone?: string,
): string | null {
  if (!isoTimestamp) {
    return null;
  }
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

export function computeFreshnessState(
  isoTimestamp: string | null,
  now: Date = new Date(),
  timeZone?: string,
): FreshnessEvaluation {
  const formattedTimestamp = formatTimestampWithZone(isoTimestamp, timeZone);
  if (!isoTimestamp || !formattedTimestamp) {
    return {
      status: 'never_synced',
      label: 'Never synced — awaiting first upload from device',
      ageMinutes: null,
      formattedTimestamp: null,
    };
  }

  const parsed = new Date(isoTimestamp);
  const diffMs = Math.max(0, now.getTime() - parsed.getTime());
  const ageMinutes = Math.floor(diffMs / 60_000);

  if (ageMinutes > STALE_THRESHOLD_MINUTES) {
    const hours = Math.floor(ageMinutes / 60);
    const ageText = hours >= 1 ? `${hours}h ago` : `${ageMinutes}m ago`;
    return {
      status: 'stale',
      label: `Stale data (${ageText}) — do not treat as live`,
      ageMinutes,
      formattedTimestamp,
    };
  }

  const ageText = ageMinutes === 0 ? 'just now' : `${ageMinutes}m ago`;
  return {
    status: 'fresh',
    label: `Updated ${ageText}`,
    ageMinutes,
    formattedTimestamp,
  };
}

export interface DeviceViewerCapabilities {
  isOwner: boolean;
  isPendingViewer: boolean;
  canViewUsage: boolean;
  canViewLocation: boolean;
  usageStatusReason: string | null;
  locationStatusReason: string | null;
}

export function resolveDeviceViewerCapabilities(device: DeviceSummary): DeviceViewerCapabilities {
  const isOwner = device.accessRole === 'owner';
  const isPendingViewer = !isOwner && device.viewerShare?.status === 'pending';
  const grantedViewerScopes = new Set(device.viewerShare?.scopes ?? []);

  if (isOwner) {
    return {
      isOwner: true,
      isPendingViewer: false,
      canViewUsage: true,
      canViewLocation: true,
      usageStatusReason: device.sharingPaused
        ? 'Sharing is currently paused by device owner.'
        : device.enabledScopes.includes('usage')
          ? null
          : 'Usage sharing toggle is currently off on this device.',
      locationStatusReason: device.sharingPaused
        ? 'Sharing is currently paused by device owner.'
        : device.enabledScopes.includes('location')
          ? null
          : 'Location sharing toggle is currently off on this device.',
    };
  }

  if (isPendingViewer) {
    return {
      isOwner: false,
      isPendingViewer: true,
      canViewUsage: false,
      canViewLocation: false,
      usageStatusReason: 'Awaiting device owner confirmation and scope approval.',
      locationStatusReason: 'Awaiting device owner confirmation and scope approval.',
    };
  }

  const canViewUsage = grantedViewerScopes.has('usage');
  const canViewLocation = grantedViewerScopes.has('location');

  return {
    isOwner: false,
    isPendingViewer: false,
    canViewUsage,
    canViewLocation,
    usageStatusReason: !canViewUsage
      ? 'Screen-time & app-usage scope has not been granted to your viewer account.'
      : device.sharingPaused
        ? 'The device owner has paused sharing.'
        : null,
    locationStatusReason: !canViewLocation
      ? 'Location sharing scope has not been granted to your viewer account.'
      : device.sharingPaused
        ? 'The device owner has paused sharing.'
        : null,
  };
}

export interface DeviceFilterCriteria {
  query?: string;
  roleFilter?: 'all' | 'owner' | 'viewer';
  scopeFilter?: 'all' | ShareScope;
}

export function filterDevices(
  devices: readonly DeviceSummary[],
  criteria: DeviceFilterCriteria,
): DeviceSummary[] {
  const query = criteria.query?.trim().toLowerCase() ?? '';
  const roleFilter = criteria.roleFilter ?? 'all';
  const scopeFilter = criteria.scopeFilter ?? 'all';

  return devices.filter((device) => {
    if (roleFilter !== 'all' && device.accessRole !== roleFilter) {
      return false;
    }

    if (query.length > 0 && !device.deviceLabel.toLowerCase().includes(query)) {
      return false;
    }

    if (scopeFilter !== 'all') {
      const effectiveScopes =
        device.accessRole === 'owner' ? device.enabledScopes : (device.viewerShare?.scopes ?? []);
      if (!effectiveScopes.includes(scopeFilter)) {
        return false;
      }
    }

    return true;
  });
}
