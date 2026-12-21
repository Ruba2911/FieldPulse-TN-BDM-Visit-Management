import type { AssignmentSource, GpsStatus, OutletSummary, PriorityTier } from '../shared/types.ts';

export function formatInrCompact(value: number): string {
  if (!value) return '₹0';
  const abs = Math.abs(value);
  if (abs >= 1e7) return `₹${(value / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `₹${(value / 1e5).toFixed(1)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export function formatInrExact(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export function formatMonthShort(month: string): string {
  const parts = month.split('-');
  if (parts.length !== 2) return month;
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = parseInt(parts[1], 10) - 1;
  return `${names[idx] ?? parts[1]} ${parts[0].slice(2)}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined) return 'N/A';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export function formatElapsed(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function assignmentLabel(source: AssignmentSource): string {
  switch (source) {
    case 'territory_confirmed':
      return 'Territory (confirmed)';
    case 'territory_only_no_visits':
      return 'Territory (no visits yet)';
    case 'inferred_multi_bdm':
      return 'Territory · multi-BDM history';
    case 'inferred_conflict':
      return 'Inferred from visit history';
    case 'manual_override':
      return 'Reviewed override';
    default:
      return source;
  }
}

export function gpsStatusLabel(status: GpsStatus): { label: string; colorClass: string } {
  switch (status) {
    case 'captured':
      return { label: 'GPS captured (supporting evidence)', colorClass: 'text-emerald-700' };
    case 'denied':
      return { label: 'Location permission denied', colorClass: 'text-red-700' };
    case 'unavailable':
    default:
      return { label: 'GPS unavailable', colorClass: 'text-amber-700' };
  }
}

export function priorityTextClass(tier: PriorityTier): string {
  if (tier === 'High') return 'text-red-700 font-semibold';
  if (tier === 'Medium') return 'text-amber-700 font-semibold';
  return 'text-slate-600 font-medium';
}

/**
 * Generates concise, data-grounded discussion prompts from an outlet's actual
 * billing, visit history, credit terms, and data-quality records.
 */
export function getRecommendedDiscussionPoints(o: OutletSummary): string[] {
  const points: string[] = [];

  if (o.billing_bucket === 'Stopped Billing') {
    const last = o.latest_month ? formatMonthShort(o.latest_month) : 'Apr 26';
    points.push(`Investigate pause in billing since ${last} (6m total: ${formatInrCompact(o.total_value_6m)}).`);
  } else if (o.billing_bucket === 'Dropped in Jul') {
    points.push(`Follow up on Jul drop after ${formatInrCompact(o.june_value)} billed in Jun 26.`);
  } else if (o.may_value > o.june_value && o.june_value > o.july_value && o.may_value > 0) {
    points.push(`Review May → Jul decline (${formatInrCompact(o.may_value)} → ${formatInrCompact(o.july_value)}).`);
  }

  if (o.open_action_items > 0) {
    points.push(`Close ${o.open_action_items} open follow-up task${o.open_action_items > 1 ? 's' : ''} from prior visit(s).`);
  }

  if (o.hist_visit_count === 0 && o.new_visit_count === 0) {
    points.push('Verify owner contact, store location, and onboarding requirements.');
  }

  if (o.billing_bucket === 'No Billing Recorded' && points.length < 2) {
    points.push('Confirm whether outlet is operating and identify barriers to first order.');
  }

  if (o.has_shared_gps && points.length < 3) {
    points.push('Shared GPS record — confirm exact shop signage and owner in person.');
  }

  if (o.credit_days !== null && points.length < 2) {
    points.push(`Confirm ${o.credit_days === 0 ? 'COD' : `${o.credit_days}-day`} credit cycle and next order plan.`);
  }

  if (points.length === 0) {
    points.push(`Review Jul billing (${formatInrCompact(o.july_value)}) and confirm next month's replenishment.`);
  }

  return points.slice(0, 2);
}
