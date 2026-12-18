'use client';

import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Battery,
  BatteryCharging,
  BatteryLow,
  CheckCircle2,
  Clock,
  Info,
  Lock,
} from 'lucide-react';
import type { ShareScope } from '@togethertrack/shared-types';
import { computeFreshnessState } from '@/lib/freshness';

export function ScopeBadge({ scope, enabled }: { scope: ShareScope; enabled: boolean }) {
  const label = scope === 'usage' ? 'Screen Time' : 'Location';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
        enabled
          ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-200'
          : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
      }`}
    >
      {enabled ? (
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      ) : (
        <Lock className="h-3 w-3" aria-hidden="true" />
      )}
      <span>
        {label}: {enabled ? 'Shared' : 'Off'}
      </span>
    </span>
  );
}

export function BatteryBadge({
  level,
  charging,
}: {
  level?: number | null;
  charging?: boolean | null;
}) {
  if (level === null || level === undefined || !Number.isFinite(level)) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
        <Battery className="h-3 w-3" aria-hidden="true" />
        <span>Battery: Awaiting sync</span>
      </span>
    );
  }

  const clampedLevel = Math.max(0, Math.min(100, Math.round(level)));
  const isCharging = charging === true;
  const isLow = !isCharging && clampedLevel <= 20;

  const badgeTone = isCharging
    ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
    : isLow
      ? 'bg-red-50 text-red-800 ring-1 ring-red-200'
      : 'bg-teal-50 text-teal-800 ring-1 ring-teal-200';

  const Icon = isCharging ? BatteryCharging : isLow ? BatteryLow : Battery;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${badgeTone}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>
        Battery: {clampedLevel}%{isCharging ? ' (Charging)' : isLow ? ' (Low)' : ''}
      </span>
    </span>
  );
}

export function FreshnessBadge({ timestamp }: { timestamp: string | null }) {
  const evaluation = computeFreshnessState(timestamp);

  if (evaluation.status === 'fresh') {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs text-teal-800">
        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 font-medium ring-1 ring-teal-200">
          <Clock className="h-3 w-3" aria-hidden="true" />
          <span>{evaluation.label}</span>
        </span>
        {evaluation.formattedTimestamp && (
          <span className="text-slate-500">Last updated: {evaluation.formattedTimestamp}</span>
        )}
      </div>
    );
  }

  if (evaluation.status === 'stale') {
    return (
      <div role="status" className="flex flex-wrap items-center gap-2 text-xs text-amber-900">
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-medium ring-1 ring-amber-300">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          <span>{evaluation.label}</span>
        </span>
        {evaluation.formattedTimestamp && (
          <span className="text-slate-600">Last updated: {evaluation.formattedTimestamp}</span>
        )}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
      <Clock className="h-3 w-3" aria-hidden="true" />
      <span>{evaluation.label}</span>
    </div>
  );
}

export interface StateNoticeProps {
  variant: 'empty' | 'error' | 'permission_denied' | 'stale' | 'info';
  title: string;
  description: string;
  action?: ReactNode;
}

export function StateNotice({ variant, title, description, action }: StateNoticeProps) {
  const styles: Record<StateNoticeProps['variant'], string> = {
    empty: 'border-slate-200 bg-white text-slate-800',
    error: 'border-red-200 bg-red-50 text-red-900',
    permission_denied: 'border-amber-200 bg-amber-50 text-amber-950',
    stale: 'border-amber-200 bg-amber-50 text-amber-950',
    info: 'border-teal-200 bg-teal-50 text-teal-950',
  };

  const Icon =
    variant === 'error' || variant === 'stale'
      ? AlertTriangle
      : variant === 'permission_denied'
        ? Lock
        : Info;

  return (
    <section
      role={variant === 'error' ? 'alert' : 'status'}
      className={`rounded-xl border p-5 ${styles[variant]}`}
    >
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="space-y-2">
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-sm opacity-90">{description}</p>
          {action && <div className="pt-1">{action}</div>}
        </div>
      </div>
    </section>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  pending = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <h2 id="confirm-dialog-title" className="text-base font-semibold text-slate-900">
          {title}
        </h2>
        <p className="mt-2 text-sm text-slate-600">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {pending ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
