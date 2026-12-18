import Link from 'next/link';
import { ArrowLeft, BarChart3, LayoutDashboard, MapPin, Settings, Smartphone } from 'lucide-react';
import type { DeviceSummary } from '@togethertrack/shared-types';
import { BatteryBadge, FreshnessBadge, ScopeBadge } from './StatusPrimitives';

export interface DeviceHeaderProps {
  device: DeviceSummary;
  activeTab: 'overview' | 'usage' | 'location' | 'settings';
}

export function DeviceHeader({ device, activeTab }: DeviceHeaderProps) {
  const scopes =
    device.accessRole === 'owner' ? device.enabledScopes : (device.viewerShare?.scopes ?? []);

  const tabs = [
    {
      id: 'overview' as const,
      href: `/devices/${device.id}`,
      label: 'Overview',
      icon: LayoutDashboard,
    },
    {
      id: 'usage' as const,
      href: `/devices/${device.id}/usage`,
      label: 'Screen Time',
      icon: BarChart3,
    },
    {
      id: 'location' as const,
      href: `/devices/${device.id}/location`,
      label: 'Location',
      icon: MapPin,
    },
    {
      id: 'settings' as const,
      href: `/devices/${device.id}/settings`,
      label: 'Privacy & Settings',
      icon: Settings,
    },
  ];

  return (
    <div className="space-y-4">
      <Link
        href="/devices"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Back to all devices</span>
      </Link>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <Smartphone className="h-6 w-6 text-teal-700" aria-hidden="true" />
            <div>
              <h1 className="text-xl font-bold text-slate-900">{device.deviceLabel}</h1>
              <p className="text-xs text-slate-500">
                Android · App v{device.appVersion} · Access: {device.accessRole}
                {device.sharingPaused ? ' · Sharing paused' : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <ScopeBadge scope="usage" enabled={scopes.includes('usage')} />
            <ScopeBadge scope="location" enabled={scopes.includes('location')} />
            <BatteryBadge level={device.batteryLevel} charging={device.batteryCharging} />
          </div>
        </div>

        <div className="mt-3">
          <FreshnessBadge timestamp={device.lastSeenAt} />
        </div>

        <nav
          aria-label="Device sections"
          className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === activeTab;
            return (
              <Link
                key={tab.id}
                href={tab.href}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${
                  isActive
                    ? 'bg-teal-700 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
