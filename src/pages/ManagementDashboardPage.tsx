import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Lightbulb,
  Percent,
  RotateCcw,
  Store,
  TrendingUp,
  UserX,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/api.ts';
import { formatInrCompact, formatInrExact, formatMonthShort } from '../lib/format.ts';
import {
  AnimatedNumber,
  FadeInUp,
  KpiSkeletonGrid,
  SkeletonBlock,
} from '../components/motion/MotionPrimitives.tsx';
import { buttonClasses } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { StatusTag, billingBucketTone, priorityTone } from '../components/ui/status-label.tsx';
import {
  BILLING_BUCKET_META,
  buildFilterQuery,
  formatSignedPct,
  generateBusinessInsights,
  type InsightTone,
} from '../components/management/insights.ts';
import type { ManagementSummary, OutletType } from '../shared/types.ts';

const OUTLET_TYPES: OutletType[] = [
  'General Trade',
  'Mobile Specialist',
  'Premium Reseller',
  'Multi-Yard',
];

type TerritorySortKey = 'total_value_6m' | 'retention_vs_feb_pct' | 'active_jul' | 'high_priority' | 'assigned_outlets';

interface MonthlyTooltipPayloadItem {
  payload: {
    month: string;
    label: string;
    value: number;
    valueCr: number;
    activeOutlets: number;
    units: number;
    avgValuePerOutlet: number;
    momValuePct: number | null;
    momOutletPct: number | null;
  };
}

function MonthlyBillingTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: MonthlyTooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs space-y-2 min-w-[230px]">
      <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
        <span className="font-semibold text-slate-900">{d.label}</span>
        <span className="font-mono text-[11px] text-slate-500">{d.month}</span>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="w-2 h-2 rounded-sm bg-indigo-700" />
            Billing value
          </span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {formatInrExact(d.value)}
          </span>
        </div>
        {d.momValuePct !== null && (
          <div className="flex items-center justify-between gap-4 text-[11px]">
            <span className="pl-3.5 text-slate-400">MoM value</span>
            <span
              className={`font-mono font-medium tabular-nums ${
                d.momValuePct >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatSignedPct(d.momValuePct)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="w-2 h-2 rounded-full bg-amber-600" />
            Active outlets
          </span>
          <span className="font-mono font-semibold text-amber-700 tabular-nums">
            {d.activeOutlets.toLocaleString('en-IN')}
          </span>
        </div>
        {d.momOutletPct !== null && (
          <div className="flex items-center justify-between gap-4 text-[11px]">
            <span className="pl-3.5 text-slate-400">MoM outlets</span>
            <span
              className={`font-mono font-medium tabular-nums ${
                d.momOutletPct >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatSignedPct(d.momOutletPct)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 text-[11px]">
          <span className="text-slate-500">Units billed</span>
          <span className="font-mono font-medium text-slate-700 tabular-nums">
            {d.units.toLocaleString('en-IN')}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[11px]">
          <span className="text-slate-500">Avg / active outlet</span>
          <span className="font-mono font-medium text-slate-800 tabular-nums">
            {formatInrExact(d.avgValuePerOutlet)}
          </span>
        </div>
      </div>
    </div>
  );
}

function insightToneClasses(tone: InsightTone): {
  border: string;
  badge: string;
  dot: string;
  link: string;
} {
  switch (tone) {
    case 'red':
      return {
        border: 'border-red-200/80 bg-red-50/40',
        badge: 'text-red-700',
        dot: 'bg-red-600',
        link: 'text-red-700 hover:text-red-800',
      };
    case 'amber':
      return {
        border: 'border-amber-200/80 bg-amber-50/40',
        badge: 'text-amber-800',
        dot: 'bg-amber-500',
        link: 'text-amber-800 hover:text-amber-900',
      };
    case 'emerald':
      return {
        border: 'border-emerald-200/80 bg-emerald-50/40',
        badge: 'text-emerald-700',
        dot: 'bg-emerald-600',
        link: 'text-emerald-700 hover:text-emerald-800',
      };
    case 'indigo':
    default:
      return {
        border: 'border-indigo-200/80 bg-indigo-50/35',
        badge: 'text-indigo-700',
        dot: 'bg-indigo-600',
        link: 'text-indigo-700 hover:text-indigo-800',
      };
  }
}

export function ManagementDashboardPage() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<ManagementSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedBdm, setSelectedBdm] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [territorySort, setTerritorySort] = useState<TerritorySortKey>('total_value_6m');
  const [territorySortDir, setTerritorySortDir] = useState<'desc' | 'asc'>('desc');
  const reduced = useReducedMotion();

  useEffect(() => {
    let cancelled = false;
    const isInitial = summary === null;
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    setError(null);

    const qs = buildFilterQuery({}, selectedBdm, selectedType);
    apiFetch<ManagementSummary>(`/api/management/summary${qs}`)
      .then((res) => {
        if (!cancelled) setSummary(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load management summary');
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedBdm, selectedType]);

  const insights = useMemo(() => {
    if (!summary) return [];
    return generateBusinessInsights(summary, selectedBdm, selectedType);
  }, [summary, selectedBdm, selectedType]);

  const sortedTerritories = useMemo(() => {
    if (!summary) return [];
    const list = [...summary.bdm_performance];
    list.sort((a, b) => {
      const av = a[territorySort] ?? (territorySortDir === 'desc' ? -1 : Number.MAX_SAFE_INTEGER);
      const bv = b[territorySort] ?? (territorySortDir === 'desc' ? -1 : Number.MAX_SAFE_INTEGER);
      return territorySortDir === 'desc' ? bv - av : av - bv;
    });
    return list;
  }, [summary, territorySort, territorySortDir]);

  const handleSortTerritory = (key: TerritorySortKey) => {
    if (territorySort === key) {
      setTerritorySortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setTerritorySort(key);
      setTerritorySortDir(key === 'retention_vs_feb_pct' ? 'asc' : 'desc');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <SkeletonBlock className="h-7 w-60" />
          <SkeletonBlock className="h-4 w-96 max-w-full" />
        </div>
        <KpiSkeletonGrid />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SkeletonBlock className="h-20 rounded-xl" />
          <SkeletonBlock className="h-20 rounded-xl" />
          <SkeletonBlock className="h-20 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <SkeletonBlock className="lg:col-span-7 h-80 rounded-xl" />
          <SkeletonBlock className="lg:col-span-5 h-80 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <Card className="p-8 text-center text-sm text-red-700">
        {error ?? 'Could not load dashboard summary.'}
      </Card>
    );
  }

  const { totals, monthly_trend, bdm_performance, type_breakdown, priority_watchlist } = summary;
  const isFiltered = Boolean(selectedBdm || selectedType);
  const activeBdmObj = bdm_performance.find((b) => b.bdm_code === selectedBdm);

  const febRow = monthly_trend.find((m) => m.month === '2026-02');
  const julRow = monthly_trend.find((m) => m.month === '2026-07');
  const febToJulValuePct =
    febRow && julRow && febRow.value > 0
      ? ((julRow.value - febRow.value) / febRow.value) * 100
      : null;
  const febToJulOutletPct =
    febRow && julRow && febRow.active_outlets > 0
      ? ((julRow.active_outlets - febRow.active_outlets) / febRow.active_outlets) * 100
      : null;

  const trendChart = monthly_trend.map((m) => ({
    month: m.month,
    label: formatMonthShort(m.month),
    value: m.value,
    valueCr: Math.round((m.value / 1e7) * 100) / 100,
    activeOutlets: m.active_outlets,
    units: m.units,
    avgValuePerOutlet: m.avg_value_per_outlet,
    momValuePct: m.mom_value_pct,
    momOutletPct: m.mom_outlet_pct,
  }));

  const bucketCounts: Record<string, number> = {
    'All 6 Months': totals.all_6_months_count,
    'Active Recent': totals.active_recent_count,
    'Dropped in Jul': totals.dropped_in_jul_count,
    'Stopped Billing': totals.stopped_billing_count,
    'No Billing Recorded': totals.never_billed_count,
  };

  const bucketChart = BILLING_BUCKET_META.map((b) => ({
    bucket: b.key,
    label: b.label,
    shortLabel: b.shortLabel,
    count: bucketCounts[b.key] ?? 0,
    color: b.color,
    explanation: b.explanation,
    pct: totals.total_outlets > 0 ? ((bucketCounts[b.key] ?? 0) / totals.total_outlets) * 100 : 0,
  }));

  const bucketSum = bucketChart.reduce((s, b) => s + b.count, 0);
  const previouslyActiveInactiveCount = totals.stopped_billing_count + totals.dropped_in_jul_count;

  const maxTerritoryValue = Math.max(...bdm_performance.map((b) => b.total_value_6m), 1);
  const totalTypeValue = type_breakdown.reduce((s, t) => s + t.total_value_6m, 0) || 1;
  const totalBdmSales = bdm_performance.reduce((s, b) => s + b.total_value_6m, 0) || 1;

  const visibleBdmRows = selectedBdm
    ? bdm_performance.filter((b) => b.bdm_code === selectedBdm)
    : bdm_performance;

  const bdmTotalsFooter = visibleBdmRows.reduce(
    (acc, b) => ({
      assigned: acc.assigned + b.assigned_outlets,
      histVisits: acc.histVisits + b.hist_visits,
      histCross: acc.histCross + b.hist_cross_territory,
      newTotal: acc.newTotal + b.new_visits_total,
      newCompleted: acc.newCompleted + b.new_visits_completed,
      newGps: acc.newGps + b.new_visits_gps_captured,
      openActions: acc.openActions + b.open_action_items,
    }),
    { assigned: 0, histVisits: 0, histCross: 0, newTotal: 0, newCompleted: 0, newGps: 0, openActions: 0 },
  );

  const navigateToBucket = (bucket: string) => {
    navigate(`/outlets${buildFilterQuery({ billing: bucket }, selectedBdm, selectedType)}`);
  };

  const renderSortIcon = (key: TerritorySortKey) => {
    const active = territorySort === key;
    return (
      <ArrowUpDown
        className={`w-3 h-3 inline-block ml-1 ${active ? 'text-indigo-700' : 'text-slate-400'}`}
      />
    );
  };

  return (
    <div className={`space-y-6 transition-opacity duration-200 ${refreshing ? 'opacity-70' : 'opacity-100'}`}>
      {/* Header + Interactive Filter Bar */}
      <FadeInUp className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Management overview</h1>
          <p className="mt-1 text-sm text-slate-600">
            {isFiltered
              ? `Filtered analytics for ${activeBdmObj ? `${activeBdmObj.territory} (${activeBdmObj.name})` : 'all territories'}${selectedType ? ` · ${selectedType}` : ''}.`
              : 'Revenue stability, outlet retention, territory rankings, and BDM productivity across Tamil Nadu (Feb–Jul 2026).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedBdm}
            onChange={(e) => setSelectedBdm(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:border-slate-300 focus:border-indigo-600 focus:outline-none"
            aria-label="Filter analytics by territory or BDM"
          >
            <option value="">All territories (12 BDMs)</option>
            {bdm_performance.map((b) => (
              <option key={b.bdm_code} value={b.bdm_code}>
                {b.territory} · {b.name}
              </option>
            ))}
          </select>

          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:border-slate-300 focus:border-indigo-600 focus:outline-none"
            aria-label="Filter analytics by outlet type"
          >
            <option value="">All outlet types</option>
            {OUTLET_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          {isFiltered && (
            <button
              type="button"
              onClick={() => {
                setSelectedBdm('');
                setSelectedType('');
              }}
              className={buttonClasses({ variant: 'outline', size: 'sm' })}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>
      </FadeInUp>

      {/* Primary KPI Row (4 retained cards, enhanced clarity & comparisons) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <FadeInUp delay={0.0}>
          <Link to={`/outlets${buildFilterQuery({}, selectedBdm, selectedType)}`} className="block h-full group">
            <Card className="h-full p-4 flex flex-col justify-between gap-3 hover:border-indigo-300 hover:shadow-sm transition-all">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500">6-month billing value</p>
                  <p className="text-[11px] text-slate-400">Avg {formatInrCompact(totals.avg_monthly_value)} / month</p>
                </div>
                <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </span>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors">
                  <AnimatedNumber value={totals.total_value_6m} format={formatInrCompact} duration={0.7} />
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                  <span>{totals.total_units_6m.toLocaleString('en-IN')} units</span>
                  {febToJulValuePct !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 font-medium ${
                        febToJulValuePct >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {febToJulValuePct >= 0 ? (
                        <ArrowUpRight className="w-3 h-3" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3" />
                      )}
                      {formatSignedPct(febToJulValuePct)} Feb→Jul
                    </span>
                  )}
                </div>
              </div>
            </Card>
          </Link>
        </FadeInUp>

        <FadeInUp delay={0.04}>
          <Link
            to={`/outlets${buildFilterQuery({ billing: 'Billed in Jul' }, selectedBdm, selectedType)}`}
            className="block h-full group"
          >
            <Card className="h-full p-4 flex flex-col justify-between gap-3 hover:border-amber-300 hover:shadow-sm transition-all">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500">Active billing (Jul 2026)</p>
                  <p className="text-[11px] text-slate-400">
                    Outlets with ₹ value &gt; 0 in Jul
                  </p>
                </div>
                <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" />
                </span>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-amber-700 group-hover:text-amber-800 transition-colors">
                  <AnimatedNumber value={totals.active_outlets_jul} duration={0.65} />
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                  <span>of {totals.active_outlets_feb} active in Feb</span>
                  {febToJulOutletPct !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 font-medium ${
                        febToJulOutletPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {febToJulOutletPct >= 0 ? (
                        <ArrowUpRight className="w-3 h-3" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3" />
                      )}
                      {formatSignedPct(febToJulOutletPct)}
                    </span>
                  )}
                </div>
              </div>
            </Card>
          </Link>
        </FadeInUp>

        <FadeInUp delay={0.08}>
          <Link
            to={`/outlets${buildFilterQuery({ billing: 'Stopped Billing' }, selectedBdm, selectedType)}`}
            className="block h-full group"
          >
            <Card className="h-full p-4 flex flex-col justify-between gap-3 hover:border-red-300 hover:shadow-sm transition-all">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500">Stopped after Apr 2026</p>
                  <p className="text-[11px] text-slate-400">Previously active, ₹0 Jun–Jul</p>
                </div>
                <span className="w-8 h-8 rounded-lg bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </span>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-red-700 group-hover:text-red-800 transition-colors">
                  <AnimatedNumber value={totals.stopped_billing_count} duration={0.65} />
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {formatInrCompact(totals.stopped_billing_value_6m)} prior 6m billing at risk
                </p>
              </div>
            </Card>
          </Link>
        </FadeInUp>

        <FadeInUp delay={0.12}>
          <Link
            to={`/visits${buildFilterQuery({}, selectedBdm, '')}`}
            className="block h-full group"
          >
            <Card className="h-full p-4 flex flex-col justify-between gap-3 hover:border-indigo-300 hover:shadow-sm transition-all">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500">New app visits completed</p>
                  <p className="text-[11px] text-slate-400">Separate from CSV history</p>
                </div>
                <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-indigo-700 group-hover:text-indigo-800 transition-colors">
                  <AnimatedNumber value={totals.new_visits_completed} duration={0.6} />
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {totals.new_visits_total} total (incl. drafts) · {totals.new_visits_gps_captured} GPS captured
                </p>
              </div>
            </Card>
          </Link>
        </FadeInUp>
      </div>

      {/* Secondary KPI Strip: Retention, Inactive Breakdown & Pending Follow-ups */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <FadeInUp delay={0.14}>
          <Card className="p-4 flex items-center justify-between gap-4 h-full">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                <Percent className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">Outlet retention (Feb → Jul)</p>
                <p className="text-[11px] text-slate-500 tabular-nums truncate">
                  {totals.active_outlets_jul} of {totals.active_outlets_feb} Feb-active outlets
                </p>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {totals.ever_billed_count > 0
                    ? `${Math.round((totals.active_outlets_jul / totals.ever_billed_count) * 100)}% of ${totals.ever_billed_count} billed outlets`
                    : 'No billed outlets in filter'}
                </p>
              </div>
            </div>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums shrink-0">
              {totals.retention_vs_feb_pct !== null ? `${totals.retention_vs_feb_pct.toFixed(1)}%` : '—'}
            </p>
          </Card>
        </FadeInUp>

        <FadeInUp delay={0.16}>
          <Card className="p-4 flex items-center justify-between gap-4 h-full">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <UserX className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">Inactive vs. no billing</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums">
                  <Link
                    to={`/outlets${buildFilterQuery({ billing: 'Stopped Billing' }, selectedBdm, selectedType)}`}
                    className="text-red-700 hover:underline font-medium"
                  >
                    {previouslyActiveInactiveCount} stopped/dropped
                  </Link>
                  <span className="text-slate-300">·</span>
                  <Link
                    to={`/outlets${buildFilterQuery({ billing: 'No Billing Recorded' }, selectedBdm, selectedType)}`}
                    className="text-slate-600 hover:underline font-medium"
                  >
                    {totals.never_billed_count} no billing
                  </Link>
                </div>
                <p className="text-[11px] text-slate-400">Kept separate — 0 billing ≠ closed</p>
              </div>
            </div>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums shrink-0">
              {previouslyActiveInactiveCount + totals.never_billed_count}
            </p>
          </Card>
        </FadeInUp>

        <FadeInUp delay={0.18}>
          <Link
            to={`/actions${buildFilterQuery({ status: 'open' }, selectedBdm, '')}`}
            className="block h-full group"
          >
            <Card className="p-4 flex items-center justify-between gap-4 h-full hover:border-indigo-300 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <ClipboardList className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500">Pending follow-ups</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {totals.high_priority_count} high-priority outlets flagged
                  </p>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    {totals.declining_3m_count} declining May → Jul
                  </p>
                </div>
              </div>
              <p className="font-mono text-xl font-semibold text-indigo-700 group-hover:text-indigo-800 tabular-nums shrink-0">
                {totals.open_action_items}
              </p>
            </Card>
          </Link>
        </FadeInUp>
      </div>

      {/* Dynamic Rule-Based Business Insights */}
      {insights.length > 0 && (
        <FadeInUp delay={0.18}>
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                  <Lightbulb className="w-3.5 h-3.5" />
                </span>
                <div>
                  <CardTitle>Key business insights</CardTitle>
                  <CardDescription>
                    Rule-based observations computed live from the current filtered SQLite dataset.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {insights.map((item) => {
                  const tone = insightToneClasses(item.tone);
                  return (
                    <div
                      key={item.id}
                      className={`rounded-lg border p-3.5 flex flex-col justify-between gap-2.5 ${tone.border}`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
                          <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
                          <span className={tone.badge}>{item.category}</span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 leading-snug">
                          {item.headline}
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
                      </div>
                      <Link
                        to={item.actionTo}
                        className={`inline-flex items-center gap-1 text-xs font-semibold w-fit ${tone.link}`}
                      >
                        {item.actionLabel}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </FadeInUp>
      )}

      {/* Primary Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <FadeInUp delay={0.14} className="lg:col-span-7">
          <Card className="h-full flex flex-col">
            <CardHeader>
              <div>
                <CardTitle>Monthly billing value vs. active outlets</CardTitle>
                <CardDescription>
                  {isFiltered
                    ? `Filtered to ${activeBdmObj ? activeBdmObj.territory : 'all territories'}${selectedType ? ` · ${selectedType}` : ''} (${totals.total_outlets} outlets).`
                    : 'Statewide revenue stayed relatively stable while active billing outlets declined sharply.'}
                </CardDescription>
              </div>
              {isFiltered && (
                <StatusTag tone="indigo">
                  {activeBdmObj ? activeBdmObj.territory : selectedType}
                </StatusTag>
              )}
            </CardHeader>
            <CardContent className="flex-1 flex flex-col gap-3">
              {/* Relationship callout banner */}
              {febRow && julRow && febRow.active_outlets > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-700">
                  <span>
                    <span className="font-semibold text-slate-900">Revenue per active outlet:</span>{' '}
                    <span className="font-mono tabular-nums">{formatInrCompact(febRow.avg_value_per_outlet)}</span> (Feb) →{' '}
                    <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                      {formatInrCompact(julRow.avg_value_per_outlet)}
                    </span>{' '}
                    (Jul)
                  </span>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    Active outlets: {febRow.active_outlets} → {julRow.active_outlets}
                  </span>
                </div>
              )}

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trendChart} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis
                      yAxisId="left"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      unit=" Cr"
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fontSize: 11, fill: '#B45309' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<MonthlyBillingTooltip />} />
                    <Bar
                      yAxisId="left"
                      dataKey="valueCr"
                      fill="#4338CA"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reduced}
                      animationDuration={600}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="activeOutlets"
                      stroke="#D97706"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#D97706', strokeWidth: 2, stroke: '#FFFFFF' }}
                      activeDot={{ r: 6 }}
                      isAnimationActive={!reduced}
                      animationDuration={700}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-700" />
                    Monthly billing (₹ Cr)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
                    Active billing outlets
                  </span>
                </div>
                <span>Hover any month for exact ₹, units &amp; MoM %</span>
              </div>
            </CardContent>
          </Card>
        </FadeInUp>

        {/* Clickable Outlet Status Distribution */}
        <FadeInUp delay={0.18} className="lg:col-span-5">
          <Card className="h-full flex flex-col">
            <CardHeader>
              <div>
                <CardTitle>Outlet billing status</CardTitle>
                <CardDescription>
                  Click any bar or status row to open the filtered outlet list. Mutually exclusive categories.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col gap-3">
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={bucketChart}
                    layout="vertical"
                    margin={{ top: 0, right: 20, left: 6, bottom: 0 }}
                  >
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={126}
                      tick={{ fontSize: 11, fill: '#334155' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#F8FAFC' }}
                      formatter={(val: unknown, _name: unknown, props) => {
                        const pct = props?.payload?.pct ?? 0;
                        return [`${val} outlets (${pct.toFixed(1)}%)`, 'Click to view list'];
                      }}
                      contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                    />
                    <Bar
                      dataKey="count"
                      radius={[0, 4, 4, 0]}
                      cursor="pointer"
                      onClick={(data) => {
                        const b = (data as { bucket?: string })?.bucket;
                        if (b) navigateToBucket(b);
                      }}
                      isAnimationActive={!reduced}
                      animationDuration={550}
                    >
                      {bucketChart.map((entry) => (
                        <Cell key={entry.bucket} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="divide-y divide-slate-100 border-t border-slate-100 text-xs">
                {bucketChart.map((b) => (
                  <Link
                    key={b.bucket}
                    to={`/outlets${buildFilterQuery({ billing: b.bucket }, selectedBdm, selectedType)}`}
                    className="py-2 px-1.5 -mx-1.5 rounded-lg flex items-start justify-between gap-3 hover:bg-slate-50 transition-colors group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
                        <span className="font-semibold text-slate-800 group-hover:text-indigo-700">
                          {b.shortLabel}
                        </span>
                      </div>
                      <p className="pl-3.5 text-[11px] text-slate-500 leading-snug">{b.explanation}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">{b.count}</span>
                      <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {b.pct.toFixed(1)}%
                      </p>
                    </div>
                  </Link>
                ))}
              </div>

              <p className="text-[11px] text-slate-400 pt-1">
                Reconciliation check: {bucketSum} of {totals.total_outlets} outlets accounted for across 5 mutually exclusive statuses.
              </p>
            </CardContent>
          </Card>
        </FadeInUp>
      </div>

      {/* Territory Performance Ranking + Outlet Types */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <FadeInUp delay={0.2} className="lg:col-span-8">
          <Card className="h-full overflow-hidden flex flex-col">
            <CardHeader>
              <div>
                <CardTitle>Territory performance ranking</CardTitle>
                <CardDescription>
                  Click a column header to sort or a territory row to filter the entire dashboard
                  {selectedType ? ` · ${selectedType}` : ''}. Retention = Jul-active ÷ Feb-active outlets.
                </CardDescription>
              </div>
            </CardHeader>
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/70 border-y border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                    <th className="py-2.5 px-3 text-center w-10">#</th>
                    <th className="py-2.5 px-3">Territory · BDM</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortTerritory('assigned_outlets')}
                        className="hover:text-slate-900 cursor-pointer"
                      >
                        Outlets{renderSortIcon('assigned_outlets')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortTerritory('total_value_6m')}
                        className="hover:text-slate-900 cursor-pointer"
                      >
                        6m Billing{renderSortIcon('total_value_6m')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortTerritory('active_jul')}
                        className="hover:text-slate-900 cursor-pointer"
                      >
                        Active Jul{renderSortIcon('active_jul')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortTerritory('high_priority')}
                        className="hover:text-slate-900 cursor-pointer"
                      >
                        High-Pri{renderSortIcon('high_priority')}
                      </button>
                    </th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortTerritory('retention_vs_feb_pct')}
                        className="hover:text-slate-900 cursor-pointer"
                      >
                        Retention{renderSortIcon('retention_vs_feb_pct')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedTerritories.map((b, idx) => {
                    const isSelected = selectedBdm === b.bdm_code;
                    const valueShare = (b.total_value_6m / totalBdmSales) * 100;
                    const barWidth = (b.total_value_6m / maxTerritoryValue) * 100;
                    const retention = b.retention_vs_feb_pct;
                    const retentionColor =
                      retention === null
                        ? 'text-slate-400'
                        : retention >= 70
                        ? 'text-emerald-700'
                        : retention >= 55
                        ? 'text-amber-700'
                        : 'text-red-700';

                    return (
                      <tr
                        key={b.bdm_code}
                        onClick={() => setSelectedBdm(isSelected ? '' : b.bdm_code)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center font-mono text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            {b.territory}
                            {isSelected && (
                              <span className="text-[10px] font-medium text-indigo-700">Active filter</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">{b.name}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {b.assigned_outlets}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatInrCompact(b.total_value_6m)}
                          </div>
                          <div className="mt-1 flex items-center justify-end gap-1.5">
                            <span className="w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden inline-block">
                              <span
                                className="block h-full bg-indigo-600 rounded-full"
                                style={{ width: `${barWidth}%` }}
                              />
                            </span>
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums w-8 text-right">
                              {valueShare.toFixed(0)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {b.active_jul}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {' '}/ {b.active_feb}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700 font-medium">
                          {b.high_priority}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <span className={`font-mono font-semibold tabular-nums ${retentionColor}`}>
                            {retention !== null ? `${retention.toFixed(1)}%` : '—'}
                          </span>
                          <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                            {b.stopped_billing} stopped
                          </p>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </FadeInUp>

        <FadeInUp delay={0.22} className="lg:col-span-4">
          <Card className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Outlet types</CardTitle>
                <CardDescription>
                  Click a type to filter dashboard metrics.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {type_breakdown.map((t) => {
                const active = selectedType === t.type;
                const sharePct = (t.total_value_6m / totalTypeValue) * 100;
                return (
                  <button
                    key={t.type}
                    type="button"
                    onClick={() => setSelectedType(active ? '' : t.type)}
                    className={`w-full p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-indigo-300 bg-indigo-50/70'
                        : 'border-slate-200/70 hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">{t.type}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                          {t.outlet_count} outlets · {t.active_jul} active Jul
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {formatInrCompact(t.total_value_6m)}
                        </p>
                        <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {sharePct.toFixed(1)}% share
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          active ? 'bg-indigo-700' : 'bg-slate-700'
                        }`}
                        style={{ width: `${Math.min(100, sharePct)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>
        </FadeInUp>
      </div>

      {/* BDM Field Performance Comparison Table (strictly separates historical CSV vs new app visits) */}
      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>BDM field activity comparison ({visibleBdmRows.length} BDM{visibleBdmRows.length === 1 ? '' : 's'})</CardTitle>
            <CardDescription>
              Historical manual CSV logs are strictly separated from newly recorded app visits. GPS is supporting evidence only — never sole verification.
            </CardDescription>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/90 border-t border-slate-200/80 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                <th className="py-1.5 px-4 border-b border-slate-200/80" colSpan={2}>
                  Account coverage
                </th>
                <th className="py-1.5 px-3 text-right border-b border-l border-slate-200/80 text-slate-600" colSpan={2}>
                  Historical CSV log
                </th>
                <th className="py-1.5 px-3 text-right border-b border-l border-slate-200/80 text-indigo-700" colSpan={3}>
                  New app visits
                </th>
                <th className="py-1.5 px-4 text-right border-b border-l border-slate-200/80">
                  Follow-ups
                </th>
              </tr>
              <tr className="bg-slate-50/50 border-b border-slate-200/80 text-[11px] text-slate-500 font-semibold">
                <th className="py-2 px-4">BDM · Territory</th>
                <th className="py-2 px-3 text-right">Assigned</th>
                <th className="py-2 px-3 text-right border-l border-slate-100">Hist. Visits</th>
                <th className="py-2 px-3 text-right">Cross-Terr</th>
                <th className="py-2 px-3 text-right border-l border-slate-100">Total</th>
                <th className="py-2 px-3 text-right">Completed</th>
                <th className="py-2 px-3 text-right">GPS Evidence</th>
                <th className="py-2 px-4 text-right border-l border-slate-100">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleBdmRows.map((b) => (
                <tr key={b.bdm_code} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span className="font-semibold text-slate-900">{b.name}</span>
                    <span className="ml-1.5 text-slate-500">{b.territory}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {b.assigned_outlets}
                  </td>
                  <td className="py-2.5 px-3 text-right border-l border-slate-100 font-mono tabular-nums text-slate-700">
                    {b.hist_visits.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                    {b.hist_cross_territory}
                  </td>
                  <td className="py-2.5 px-3 text-right border-l border-slate-100 font-mono tabular-nums text-slate-700">
                    {b.new_visits_total}
                    {b.new_visits_in_progress > 0 && (
                      <span className="ml-1 text-[10px] text-amber-700">({b.new_visits_in_progress} draft)</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-700 font-semibold">
                    {b.new_visits_completed}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                    {b.new_visits_gps_captured}
                  </td>
                  <td className="py-2.5 px-4 text-right border-l border-slate-100 font-mono tabular-nums">
                    {b.open_action_items > 0 ? (
                      <Link
                        to={`/actions?bdm=${encodeURIComponent(b.bdm_code)}&status=open`}
                        className="text-indigo-700 font-semibold hover:underline"
                      >
                        {b.open_action_items}
                      </Link>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50/80 border-t border-slate-200 font-semibold text-slate-900">
                <td className="py-2.5 px-4">Total ({visibleBdmRows.length})</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">{bdmTotalsFooter.assigned}</td>
                <td className="py-2.5 px-3 text-right border-l border-slate-200/70 font-mono tabular-nums">
                  {bdmTotalsFooter.histVisits.toLocaleString('en-IN')}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                  {bdmTotalsFooter.histCross.toLocaleString('en-IN')}
                </td>
                <td className="py-2.5 px-3 text-right border-l border-slate-200/70 font-mono tabular-nums">
                  {bdmTotalsFooter.newTotal}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-700">
                  {bdmTotalsFooter.newCompleted}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                  {bdmTotalsFooter.newGps}
                </td>
                <td className="py-2.5 px-4 text-right border-l border-slate-200/70 font-mono tabular-nums">
                  {bdmTotalsFooter.openActions}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      {/* High-Priority Outlet Watchlist */}
      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>High-priority outlet monitoring</CardTitle>
            <CardDescription>
              Top accounts needing immediate attention{isFiltered ? ' in current filter' : ''}, scored transparently from billing drops, open follow-ups, and visit gaps.
            </CardDescription>
          </div>
          <Link
            to={`/outlets${buildFilterQuery({ priority: 'High' }, selectedBdm, selectedType)}`}
            className="text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap"
          >
            View all {totals.high_priority_count} →
          </Link>
        </CardHeader>
        <div className="divide-y divide-slate-100 text-xs">
          {priority_watchlist.length === 0 ? (
            <p className="p-8 text-center text-slate-500">No high-priority outlets match this filter.</p>
          ) : (
            priority_watchlist.slice(0, 8).map((o) => (
              <div
                key={o.outlet_code}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/outlets/${o.outlet_code}`}
                      className="font-semibold text-slate-900 hover:text-indigo-700"
                    >
                      {o.outlet_name}
                    </Link>
                    <span className="font-mono text-slate-400">{o.outlet_code}</span>
                    <StatusTag tone={priorityTone(o.priority_tier)}>{o.priority_tier}</StatusTag>
                    <StatusTag tone={billingBucketTone(o.billing_bucket)}>{o.billing_bucket}</StatusTag>
                  </div>
                  <p className="text-slate-600">
                    {o.town_normalized} ({o.assigned_bdm_name}) ·{' '}
                    <span className="text-red-700">{o.priority_reasons.join(' · ')}</span>
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums text-slate-800 font-semibold shrink-0">
                  6m: {formatInrCompact(o.total_value_6m)}
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Honest Data Limitations & Classification Notes */}
      <div className="text-xs text-slate-500 border-t border-slate-200 pt-4 space-y-1.5">
        <p>
          <span className="font-semibold text-slate-700">Retention formula:</span> Territory and overall retention % = <span className="font-mono">active_outlets_jul ÷ active_outlets_feb</span>, measuring how many February-billing outlets are still billing in July 2026. Secondary active rates use ever-billed outlets (Feb–Jul) as the denominator.
        </p>
        <p>
          <span className="font-semibold text-slate-700">Data notes:</span> No planned-visit schedule exists in the uploaded CSVs, so historical visits are never labelled &ldquo;missed&rdquo;. Outlets with zero billing in Feb–Jul 2026 ({totals.never_billed_count} in current view) are not assumed permanently closed. Pending invoice dues are unavailable in the CSV files (only credit days exist).
        </p>
      </div>
    </div>
  );
}
