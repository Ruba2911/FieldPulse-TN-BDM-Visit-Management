import React from 'react';
import { cn } from './cn.ts';
import type { OutletSummary, PriorityTier } from '../../shared/types.ts';

type Tone = 'neutral' | 'indigo' | 'emerald' | 'amber' | 'red' | 'slate';

const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'bg-slate-100/90 text-slate-700 border-slate-200/80',
  slate: 'bg-slate-50 text-slate-600 border-slate-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  amber: 'bg-amber-50 text-amber-800 border-amber-200/80',
  red: 'bg-red-50 text-red-700 border-red-200/80',
};

export function StatusTag({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap leading-4',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function billingBucketTone(bucket: OutletSummary['billing_bucket']): Tone {
  switch (bucket) {
    case 'All 6 Months':
      return 'emerald';
    case 'Active Recent':
      return 'indigo';
    case 'Dropped in Jul':
      return 'amber';
    case 'Stopped Billing':
      return 'red';
    case 'No Billing Recorded':
    default:
      return 'slate';
  }
}

export function priorityTone(tier: PriorityTier): Tone {
  if (tier === 'High') return 'red';
  if (tier === 'Medium') return 'amber';
  return 'slate';
}
