import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, RotateCcw, Store, TrendingUp } from 'lucide-react';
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
import type { ManagementSummary, OutletSummary, OutletType } from '../shared/types.ts';

const OUTLET_TYPES: OutletType[] = [
  'General Trade',
  'Mobile Specialist',
  'Premium Reseller',
  'Multi-Yard',
];

const BUCKET_META: {
  key: OutletSummary['billing_bucket'];
  label: string;
  color: string;
}[] = [
  { key: 'All 6 Months', label: 'All 6 Months Active', color: '#15803D' },
  { key: 'Active Recent', label: 'Active Recent', color: '#4338CA' },
  { key: 'Dropped in Jul', label: 'Dropped in Jul', color: '#D97706' },
  { key: 'Stopped Billing', label: 'Stopped After Apr', color: '#B91C1C' },
  { key: 'No Billing Recorded', label: 'No Billing Recorded', color: '#94A3B8' },
];

export function ManagementDashboardPage() {
  const [summary, setSummary] = useState<ManagementSummary | null>(null);
  const [allOutlets, setAllOutlets] = useState<OutletSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedBdm, setSelectedBdm] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const reduced = useReducedMotion();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      apiFetch<ManagementSummary>('/api/management/summary'),
      apiFetch<{ items: OutletSummary[] }>('/api/outlets?pageSize=1000&sort=priority'),
    ])
      .then(([sumRes, outRes]) => {
        if (cancelled) return;
        setSummary(sumRes);
        setAllOutlets(outRes.items);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load summary');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredOutlets = useMemo(() => {
    return allOutlets.filter((o) => {
      if (selectedBdm && o.assigned_bdm_code !== selectedBdm) return false;
      if (selectedType && o.type !== selectedType) return false;
      return true;
    });
  }, [allOutlets, selectedBdm, selectedType]);

  const bucketChart = useMemo(() => {
    const counts = new Map<OutletSummary['billing_bucket'], number>();
    filteredOutlets.forEach((o) => {
      counts.set(o.billing_bucket, (counts.get(o.billing_bucket) ?? 0) + 1);
    });
    return BUCKET_META.map((b) => ({
      bucket: b.key,
      label: b.label,
      count: counts.get(b.key) ?? 0,
      color: b.color,
    }));
  }, [filteredOutlets]);

  const filteredStats = useMemo(() => {
    const totalValue6m = filteredOutlets.reduce((s, o) => s + o.total_value_6m, 0);
    const totalUnits6m = filteredOutlets.reduce((s, o) => s + o.total_units_6m, 0);
    const activeJul = filteredOutlets.filter((o) => o.july_value > 0).length;
    const stopped = filteredOutlets.filter((o) => o.billing_bucket === 'Stopped Billing').length;
    const highPriority = filteredOutlets.filter((o) => o.priority_tier === 'High').length;
    const neverBilled = filteredOutlets.filter((o) => o.billing_bucket === 'No Billing Recorded').length;
    return {
      outletCount: filteredOutlets.length,
      totalValue6m,
      totalUnits6m,
      activeJul,
      stopped,
      highPriority,
      neverBilled,
    };
  }, [filteredOutlets]);

  const filteredBdmRows = useMemo(() => {
    if (!summary) return [];
    return summary.bdm_performance
      .filter((b) => !selectedBdm || b.bdm_code === selectedBdm)
      .map((b) => {
        if (!selectedType) return b;
        const subset = allOutlets.filter(
          (o) => o.assigned_bdm_code === b.bdm_code && o.type === selectedType,
        );
        return {
          ...b,
          assigned_outlets: subset.length,
          active_jul: subset.filter((o) => o.july_value > 0).length,
          stopped_billing: subset.filter((o) => o.billing_bucket === 'Stopped Billing').length,
          total_value_6m: subset.reduce((s, o) => s + o.total_value_6m, 0),
        };
      });
  }, [summary, selectedBdm, selectedType, allOutlets]);

  const watchlist = useMemo(() => {
    return filteredOutlets
      .filter((o) => o.priority_tier === 'High')
      .slice(0, 8);
  }, [filteredOutlets]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <SkeletonBlock className="h-7 w-56" />
          <SkeletonBlock className="h-4 w-96 max-w-full" />
        </div>
        <KpiSkeletonGrid />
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

  const { totals, monthly_trend, bdm_performance, type_breakdown } = summary;
  const isFiltered = Boolean(selectedBdm || selectedType);
  const outletDropPct =
    totals.active_outlets_feb > 0
      ? Math.round(((totals.active_outlets_feb - totals.active_outlets_jul) / totals.active_outlets_feb) * 100)
      : 0;

  const trendChart = monthly_trend.map((m) => ({
    label: formatMonthShort(m.month),
    valueCr: Math.round((m.value / 1e7) * 100) / 100,
    activeOutlets: m.active_outlets,
  }));

  const territoryChart = [...filteredBdmRows]
    .sort((a, b) => b.total_value_6m - a.total_value_6m)
    .map((b) => ({
      territory: b.territory,
      valueCr: Math.round((b.total_value_6m / 1e7) * 100) / 100,
      rawValue: b.total_value_6m,
      activeJul: b.active_jul,
    }));

  const activeNewVisits = isFiltered
    ? filteredBdmRows.reduce((s, b) => s + b.new_visits_completed, 0)
    : totals.new_visits_completed;
  const activeGpsVisits = isFiltered
    ? filteredBdmRows.reduce((s, b) => s + b.new_visits_gps_captured, 0)
    : totals.new_visits_gps_captured;

  return (
    <div className="space-y-6">
      {/* Header + Interactive Filter Bar */}
      <FadeInUp className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Management overview</h1>
          <p className="mt-1 text-sm text-slate-600">
            Billing trends (Feb–Jul 2026), active vs. inactive outlet retention, territory performance, and field activity.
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

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <FadeInUp delay={0.0}>
          <Card className="h-full p-4 flex flex-col justify-between gap-2 hover:border-slate-300 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">6-month total billing</p>
              <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                <TrendingUp className="w-3.5 h-3.5" />
              </span>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-slate-900">
                <AnimatedNumber value={filteredStats.totalValue6m} format={formatInrCompact} duration={0.75} />
              </p>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {filteredStats.totalUnits6m.toLocaleString('en-IN')} units · {filteredStats.outletCount} outlets
              </p>
            </div>
          </Card>
        </FadeInUp>

        <FadeInUp delay={0.04}>
          <Card className="h-full p-4 flex flex-col justify-between gap-2 hover:border-slate-300 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">Active billing (Jul 2026)</p>
              <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Store className="w-3.5 h-3.5" />
              </span>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-amber-700">
                <AnimatedNumber value={filteredStats.activeJul} duration={0.7} />
              </p>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {isFiltered
                  ? `${filteredStats.outletCount > 0 ? Math.round((filteredStats.activeJul / filteredStats.outletCount) * 100) : 0}% of filtered outlets`
                  : `Down ${outletDropPct}% from ${totals.active_outlets_feb} in Feb 2026`}
              </p>
            </div>
          </Card>
        </FadeInUp>

        <FadeInUp delay={0.08}>
          <Card className="h-full p-4 flex flex-col justify-between gap-2 hover:border-slate-300 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">Stopped after Apr 2026</p>
              <span className="w-7 h-7 rounded-lg bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-3.5 h-3.5" />
              </span>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-red-700">
                <AnimatedNumber value={filteredStats.stopped} duration={0.7} />
              </p>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {filteredStats.highPriority} high-priority outlets
              </p>
            </div>
          </Card>
        </FadeInUp>

        <FadeInUp delay={0.12}>
          <Card className="h-full p-4 flex flex-col justify-between gap-2 hover:border-slate-300 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">New app visits completed</p>
              <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </span>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-indigo-700">
                <AnimatedNumber value={activeNewVisits} duration={0.6} />
              </p>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {activeGpsVisits} with GPS evidence · {totals.open_action_items} open tasks
              </p>
            </div>
          </Card>
        </FadeInUp>
      </div>

      {/* Primary Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <FadeInUp delay={0.12} className="lg:col-span-7">
          <Card className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Monthly billing value vs. active outlets</CardTitle>
                <CardDescription>
                  Statewide revenue stayed near ₹31–36 Cr/month while active billing outlets fell from{' '}
                  {totals.active_outlets_feb} to {totals.active_outlets_jul}.
                </CardDescription>
              </div>
              {isFiltered && <StatusTag tone="slate">All TN baseline</StatusTag>}
            </CardHeader>
            <CardContent>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trendChart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} unit=" Cr" />
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#B45309' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => {
                        if (name === 'valueCr') return [`₹${val} Cr`, 'Monthly Value'];
                        return [String(val), 'Active Outlets'];
                      }}
                      contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="valueCr"
                      fill="#4338CA"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reduced}
                      animationDuration={650}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="activeOutlets"
                      stroke="#D97706"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      isAnimationActive={!reduced}
                      animationDuration={750}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </FadeInUp>

        {/* Active vs Inactive / Stopped / Never-Billed Visualisation */}
        <FadeInUp delay={0.16} className="lg:col-span-5">
          <Card className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Active vs. inactive outlet status</CardTitle>
                <CardDescription>
                  {isFiltered
                    ? `Breakdown across ${filteredStats.outletCount} filtered outlets.`
                    : `Distribution of all ${totals.total_outlets} Tamil Nadu outlets.`}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={bucketChart}
                    layout="vertical"
                    margin={{ top: 0, right: 18, left: 6, bottom: 0 }}
                  >
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={120}
                      tick={{ fontSize: 11, fill: '#334155' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [`${val} outlets`, 'Count']}
                      contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                    />
                    <Bar dataKey="count" radius={[0, 4, 4, 0]} isAnimationActive={!reduced} animationDuration={600}>
                      {bucketChart.map((entry) => (
                        <Cell key={entry.bucket} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-slate-100">
                {bucketChart.map((b) => (
                  <Link
                    key={b.bucket}
                    to={`/outlets?billing=${encodeURIComponent(b.bucket)}`}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-slate-50 transition-colors"
                  >
                    <span className="flex items-center gap-1.5 text-slate-600 truncate">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
                      {b.bucket}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">{b.count}</span>
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        </FadeInUp>
      </div>

      {/* Territory Comparison + Outlet Types */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <FadeInUp delay={0.18} className="lg:col-span-8">
          <Card className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Sales by territory (6 months)</CardTitle>
                <CardDescription>
                  Grouped by reviewed/assigned BDM territory{selectedType ? ` · ${selectedType}` : ''}.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={territoryChart} layout="vertical" margin={{ top: 4, right: 16, left: 16, bottom: 0 }}>
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} unit=" Cr" />
                    <YAxis type="category" dataKey="territory" width={86} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(_val: unknown, _name, props) => [
                        formatInrExact(props.payload.rawValue),
                        `${props.payload.activeJul} active Jul`,
                      ]}
                      contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                    />
                    <Bar
                      dataKey="valueCr"
                      fill="#0F172A"
                      radius={[0, 4, 4, 0]}
                      isAnimationActive={!reduced}
                      animationDuration={650}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </FadeInUp>

        <FadeInUp delay={0.22} className="lg:col-span-4">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>Outlet types</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-slate-100 text-xs py-2">
              {type_breakdown.map((t) => (
                <button
                  key={t.type}
                  type="button"
                  onClick={() => setSelectedType(selectedType === t.type ? '' : t.type)}
                  className={`w-full py-3 px-2 -mx-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    selectedType === t.type ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <p className="font-semibold text-slate-900">{t.type}</p>
                    <p className="text-slate-500 tabular-nums">
                      {t.outlet_count} outlets · {t.active_jul} active Jul
                    </p>
                  </div>
                  <p className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatInrCompact(t.total_value_6m)}
                  </p>
                </button>
              ))}
            </CardContent>
          </Card>
        </FadeInUp>
      </div>

      {/* BDM Performance Table */}
      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>BDM field & territory summary ({filteredBdmRows.length} BDMs)</CardTitle>
            <CardDescription>
              Historical manual CSV logs shown alongside new app visits (with GPS as supporting evidence only).
            </CardDescription>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                <th className="py-2.5 px-4">BDM · Territory</th>
                <th className="py-2.5 px-3 text-right">Assigned</th>
                <th className="py-2.5 px-3 text-right">Active Jul</th>
                <th className="py-2.5 px-3 text-right">Stopped</th>
                <th className="py-2.5 px-3 text-right">6m Sales</th>
                <th className="py-2.5 px-3 text-right">Hist Visits</th>
                <th className="py-2.5 px-3 text-right">Hist Cross-Terr</th>
                <th className="py-2.5 px-3 text-right">New Visits</th>
                <th className="py-2.5 px-4 text-right">Open Tasks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBdmRows.map((b) => (
                <tr key={b.bdm_code} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span className="font-semibold text-slate-900">{b.name}</span>
                    <span className="ml-1.5 text-slate-500">{b.territory}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{b.assigned_outlets}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">{b.active_jul}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700">{b.stopped_billing}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">{formatInrCompact(b.total_value_6m)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">{b.hist_visits}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">{b.hist_cross_territory}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-700 font-semibold">
                    {b.new_visits_completed}
                    {b.new_visits_completed > 0 ? ` (${b.new_visits_gps_captured} GPS)` : ''}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{b.open_action_items}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* High-Priority Outlet Watchlist */}
      <Card className="overflow-hidden">
        <CardHeader>
          <div>
            <CardTitle>High-priority outlet monitoring</CardTitle>
            <CardDescription>
              Top accounts needing immediate attention{isFiltered ? ' in current filter' : ''}.
            </CardDescription>
          </div>
          <Link to="/outlets?priority=High" className="text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap">
            View all {filteredStats.highPriority} →
          </Link>
        </CardHeader>
        <div className="divide-y divide-slate-100 text-xs">
          {watchlist.length === 0 ? (
            <p className="p-8 text-center text-slate-500">No high-priority outlets match this filter.</p>
          ) : (
            watchlist.map((o) => (
              <div key={o.outlet_code} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/outlets/${o.outlet_code}`} className="font-semibold text-slate-900 hover:text-indigo-700">
                      {o.outlet_name}
                    </Link>
                    <span className="font-mono text-slate-400">{o.outlet_code}</span>
                    <StatusTag tone={priorityTone(o.priority_tier)}>{o.priority_tier}</StatusTag>
                    <StatusTag tone={billingBucketTone(o.billing_bucket)}>{o.billing_bucket}</StatusTag>
                  </div>
                  <p className="text-slate-600">
                    {o.town_normalized} ({o.assigned_bdm_name}) · <span className="text-red-700">{o.priority_reasons.join(' · ')}</span>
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

      {/* Honest Data Limitations Note */}
      <p className="text-xs text-slate-500 border-t border-slate-200 pt-4">
        Data notes: No planned-visit schedule exists in the uploaded CSVs, so historical visits are never labelled &ldquo;missed&rdquo;. Outlets with zero billing in Feb–Jul 2026 ({totals.never_billed_count}) are not assumed permanently closed. Pending invoice dues are unavailable in the CSV files (only credit days exist).
      </p>
    </div>
  );
}
