'use client';

import { useSyncExternalStore } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { UsageDailyRecord } from '@togethertrack/shared-types';
import { aggregateWeeklyBuckets } from '@/lib/usageAnalytics';

const subscribeNoop = () => () => {};

export interface UsageSummaryChartProps {
  summaries: readonly UsageDailyRecord[];
  mode?: 'daily' | 'weekly';
}

export function UsageSummaryChart({ summaries, mode = 'daily' }: UsageSummaryChartProps) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const chartData =
    mode === 'weekly'
      ? aggregateWeeklyBuckets(summaries).map((bucket) => ({
          label: bucket.weekKey,
          minutes: bucket.totalMinutes,
        }))
      : summaries.map((item) => ({
          label: item.localDate,
          minutes: item.totalForegroundMinutes,
        }));

  const ariaPrefix = mode === 'weekly' ? 'Weekly screen-time chart.' : 'Daily screen-time chart.';
  const ariaSummary = chartData
    .map((entry) => `${entry.label}: ${entry.minutes} minutes`)
    .join(', ');

  return (
    <div role="img" aria-label={`${ariaPrefix} ${ariaSummary}`} className="h-72 w-full">
      {isClient ? (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
            <YAxis
              tick={{ fontSize: 12, fill: '#475569' }}
              label={{
                value: 'Minutes',
                angle: -90,
                position: 'insideLeft',
                style: { fontSize: 12, fill: '#475569' },
              }}
            />
            <Tooltip />
            <Bar
              dataKey="minutes"
              name={mode === 'weekly' ? 'Weekly screen time (min)' : 'Daily screen time (min)'}
              fill="#0f766e"
              radius={[6, 6, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex h-full items-center justify-center rounded-lg bg-slate-50 text-xs text-slate-500">
          Preparing chart…
        </div>
      )}
    </div>
  );
}
