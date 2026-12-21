import { formatInrCompact, formatMonthShort } from '../../lib/format.ts';
import type { ManagementSummary, OutletSummary } from '../../shared/types.ts';

export type InsightTone = 'red' | 'amber' | 'indigo' | 'emerald';

export interface BusinessInsight {
  id: string;
  tone: InsightTone;
  category: string;
  headline: string;
  detail: string;
  actionLabel: string;
  actionTo: string;
}

export const BILLING_BUCKET_META: {
  key: OutletSummary['billing_bucket'];
  label: string;
  shortLabel: string;
  color: string;
  explanation: string;
}[] = [
  {
    key: 'All 6 Months',
    label: 'All 6 Months Active',
    shortLabel: 'All 6 Months',
    color: '#15803D',
    explanation: 'Billed in every single month from Feb to Jul 2026.',
  },
  {
    key: 'Active Recent',
    label: 'Active Recent',
    shortLabel: 'Active Recent',
    color: '#4338CA',
    explanation: 'Billed in Jul 2026 or intermittently (excluding other buckets).',
  },
  {
    key: 'Dropped in Jul',
    label: 'Dropped in Jul',
    shortLabel: 'Dropped in Jul',
    color: '#D97706',
    explanation: 'Previously billed in Jun 2026 but dropped to ₹0 in Jul 2026.',
  },
  {
    key: 'Stopped Billing',
    label: 'Stopped After Apr',
    shortLabel: 'Stopped Billing',
    color: '#B91C1C',
    explanation: 'Billed during Feb–Apr 2026 with ₹0 recorded in Jun and Jul 2026.',
  },
  {
    key: 'No Billing Recorded',
    label: 'No Billing Recorded',
    shortLabel: 'No Billing Recorded',
    color: '#94A3B8',
    explanation: 'Zero billing records in Feb–Jul 2026 (not assumed permanently closed).',
  },
];

export function buildFilterQuery(
  base: Record<string, string | undefined>,
  selectedBdm: string,
  selectedType: string,
): string {
  const params = new URLSearchParams();
  Object.entries(base).forEach(([k, v]) => {
    if (v) params.set(k, v);
  });
  if (selectedBdm) params.set('bdm', selectedBdm);
  if (selectedType) params.set('type', selectedType);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function formatSignedPct(val: number | null, digits = 1): string {
  if (val === null || Number.isNaN(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}%`;
}

export function generateBusinessInsights(
  summary: ManagementSummary,
  selectedBdm: string,
  selectedType: string,
): BusinessInsight[] {
  const { totals, monthly_trend, bdm_performance } = summary;
  const insights: BusinessInsight[] = [];

  const feb = monthly_trend.find((m) => m.month === '2026-02');
  const jul = monthly_trend.find((m) => m.month === '2026-07');

  // 1. Revenue stability vs. declining active outlet count
  if (feb && jul && feb.value > 0 && feb.active_outlets > 0) {
    const revDeltaPct = ((jul.value - feb.value) / feb.value) * 100;
    const outletDeltaPct = ((jul.active_outlets - feb.active_outlets) / feb.active_outlets) * 100;
    const avgDeltaPct =
      feb.avg_value_per_outlet > 0
        ? ((jul.avg_value_per_outlet - feb.avg_value_per_outlet) / feb.avg_value_per_outlet) * 100
        : 0;

    const diverged = outletDeltaPct < -10 && revDeltaPct > outletDeltaPct + 12;
    insights.push({
      id: 'rev-vs-outlets',
      tone: diverged ? 'amber' : revDeltaPct >= 0 ? 'emerald' : 'red',
      category: diverged ? 'Concentration risk' : 'Billing trend',
      headline: diverged
        ? `Billing held ${formatSignedPct(revDeltaPct)} while active outlets fell ${formatSignedPct(outletDeltaPct)}`
        : `Monthly billing moved ${formatSignedPct(revDeltaPct)} (Feb → Jul 2026)`,
      detail: `Active outlets moved from ${feb.active_outlets} to ${jul.active_outlets}, lifting average billing per active outlet from ${formatInrCompact(feb.avg_value_per_outlet)} to ${formatInrCompact(jul.avg_value_per_outlet)} (${formatSignedPct(avgDeltaPct)}).`,
      actionLabel: 'View Jul billing outlets',
      actionTo: `/outlets${buildFilterQuery({ billing: 'Billed in Jul' }, selectedBdm, selectedType)}`,
    });
  }

  // 2. Reactivation opportunity: Stopped billing after Apr 2026
  if (totals.stopped_billing_count > 0) {
    const shareOf6m =
      totals.total_value_6m > 0
        ? ((totals.stopped_billing_value_6m / totals.total_value_6m) * 100).toFixed(1)
        : '0.0';
    insights.push({
      id: 'stopped-billing',
      tone: 'red',
      category: 'Reactivation priority',
      headline: `${totals.stopped_billing_count} previously active outlets stopped after Apr 2026`,
      detail: `These accounts generated ${formatInrCompact(totals.stopped_billing_value_6m)} earlier in the period (${shareOf6m}% of 6m billing) with zero billing in Jun–Jul.`,
      actionLabel: 'Review stopped outlets',
      actionTo: `/outlets${buildFilterQuery({ billing: 'Stopped Billing' }, selectedBdm, selectedType)}`,
    });
  }

  // 3. Early warning: Dropped in Jul 2026
  if (totals.dropped_in_jul_count > 0) {
    insights.push({
      id: 'dropped-jul',
      tone: 'amber',
      category: 'Early warning',
      headline: `${totals.dropped_in_jul_count} outlets billed in Jun but dropped in Jul 2026`,
      detail: `Represents ${formatInrCompact(totals.dropped_in_jul_value_jun)} in prior-month (Jun 26) billing that can be recovered before turning dormant.`,
      actionLabel: 'Inspect Jul drop-offs',
      actionTo: `/outlets${buildFilterQuery({ billing: 'Dropped in Jul' }, selectedBdm, selectedType)}`,
    });
  }

  // 4. Lowest-retention territory (when viewing multiple territories)
  const eligibleTerritories = bdm_performance.filter(
    (b) => b.active_feb >= 5 && b.retention_vs_feb_pct !== null,
  );
  if (!selectedBdm && eligibleTerritories.length >= 2) {
    const worst = [...eligibleTerritories].sort(
      (a, b) => (a.retention_vs_feb_pct ?? 100) - (b.retention_vs_feb_pct ?? 100),
    )[0];
    const best = [...eligibleTerritories].sort(
      (a, b) => (b.retention_vs_feb_pct ?? 0) - (a.retention_vs_feb_pct ?? 0),
    )[0];
    if (worst && best) {
      insights.push({
        id: 'territory-gap',
        tone: 'indigo',
        category: 'Territory retention gap',
        headline: `${worst.territory} has the lowest retention at ${worst.retention_vs_feb_pct?.toFixed(1)}%`,
        detail: `${worst.active_jul} of ${worst.active_feb} Feb-active outlets billed in Jul (${worst.name}), vs. ${best.territory} leading at ${best.retention_vs_feb_pct?.toFixed(1)}% (${best.active_jul} of ${best.active_feb}).`,
        actionLabel: `Open ${worst.territory} outlets`,
        actionTo: `/outlets${buildFilterQuery({ bdm: worst.bdm_code, priority: 'High' }, '', selectedType)}`,
      });
    }
  } else if (selectedBdm && totals.declining_3m_count > 0) {
    insights.push({
      id: 'declining-3m',
      tone: 'amber',
      category: '3-month decline',
      headline: `${totals.declining_3m_count} outlets declined consecutively (May → Jul)`,
      detail: `Review recent stock movement, competitor schemes, and credit terms in the priority queue for this territory.`,
      actionLabel: 'View high-priority',
      actionTo: `/outlets${buildFilterQuery({ priority: 'High' }, selectedBdm, selectedType)}`,
    });
  }

  // 5. Follow-up backlog or field coverage observation
  if (totals.open_action_items > 0) {
    insights.push({
      id: 'open-actions',
      tone: 'indigo',
      category: 'Follow-up backlog',
      headline: `${totals.open_action_items} open follow-up task${totals.open_action_items === 1 ? '' : 's'} pending closure`,
      detail: `Created from new field visits and still awaiting completion by assigned BDMs.`,
      actionLabel: 'Open action queue',
      actionTo: `/actions${buildFilterQuery({ status: 'open' }, selectedBdm, '')}`,
    });
  } else if (totals.never_visited_outlets > 0) {
    insights.push({
      id: 'never-visited',
      tone: 'indigo',
      category: 'Coverage opportunity',
      headline: `${totals.never_visited_outlets} outlets have zero recorded visits to date`,
      detail: `No historical CSV visit or new app visit is logged yet. Peak billing month was ${
        monthly_trend.length > 0
          ? formatMonthShort(
              [...monthly_trend].sort((a, b) => b.value - a.value)[0].month,
            )
          : '—'
      }.`,
      actionLabel: 'Review high-priority',
      actionTo: `/outlets${buildFilterQuery({ priority: 'High' }, selectedBdm, selectedType)}`,
    });
  }

  return insights.slice(0, 4);
}
