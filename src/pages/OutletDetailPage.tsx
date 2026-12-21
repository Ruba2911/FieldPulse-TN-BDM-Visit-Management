import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import {
  Activity,
  ArrowLeft,
  CalendarDays,
  CreditCard,
  MapPin,
  Phone,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch } from '../lib/api.ts';
import {
  assignmentLabel,
  formatDateShort,
  formatDateTime,
  formatDistance,
  formatInrCompact,
  formatInrExact,
  formatMonthShort,
  gpsStatusLabel,
} from '../lib/format.ts';
import { AnimatedNumber, FadeInUp, KpiSkeletonGrid, SkeletonBlock } from '../components/motion/MotionPrimitives.tsx';
import { buttonClasses } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { StatusTag, billingBucketTone, priorityTone } from '../components/ui/status-label.tsx';
import type { OutletDetail } from '../shared/types.ts';

export function OutletDetailPage() {
  const { code } = useParams<{ code: string }>();
  const [detail, setDetail] = useState<OutletDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch<OutletDetail>(`/api/outlets/${encodeURIComponent(code)}`)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Outlet not found');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const timelineItems = useMemo(() => {
    if (!detail) return [];
    const newItems = detail.new_visits.map((v) => ({
      key: `new-${v.id}`,
      source: 'app' as const,
      sortTime: new Date(v.check_in_at).getTime() || 0,
      dateLabel: formatDateTime(v.check_in_at),
      bdmName: v.bdm_name,
      purpose: v.purpose,
      durationMins: v.outcome_status === 'completed' ? (v.duration_mins ?? 1) : null,
      status: v.outcome_status,
      gps: gpsStatusLabel(v.gps_status),
      distance: v.distance_to_outlet_m,
      checklist: `${v.checklist_checked ?? 0}/${v.checklist_total ?? 5}`,
      note: v.sales_discussion || v.notes || '',
      flags: [] as string[],
      linkTo: `/visit/${v.id}`,
    }));

    const histItems = detail.historical_visits.slice(0, 20).map((h) => {
      const flags: string[] = [];
      if (h.is_suspicious_time) flags.push('Odd time');
      if (h.has_remark_duration_conflict) flags.push('Remark/duration conflict');
      if (h.is_cross_territory) flags.push('Cross-territory');
      if (h.has_timestamp_collision) flags.push('Timestamp collision');
      return {
        key: `hist-${h.visit_id}`,
        source: 'csv' as const,
        sortTime: new Date(`${h.visit_date}T${h.check_in_time ?? '00:00'}:00`).getTime() || 0,
        dateLabel: `${h.visit_date} ${h.check_in_time ?? '—'}`,
        bdmName: h.bdm_name,
        purpose: h.purpose_normalized,
        durationMins: h.duration_mins,
        status: 'completed' as const,
        gps: null,
        distance: null,
        checklist: null,
        note: h.remarks ?? '',
        flags,
        linkTo: null,
      };
    });

    return [...newItems, ...histItems].sort((a, b) => b.sortTime - a.sortTime);
  }, [detail]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <SkeletonBlock className="h-4 w-24" />
          <SkeletonBlock className="h-7 w-64" />
          <SkeletonBlock className="h-3.5 w-80 max-w-full" />
        </div>
        <KpiSkeletonGrid />
        <SkeletonBlock className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <Card className="p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-red-700">{error ?? 'Outlet not found'}</p>
        <Link to="/outlets" className="text-xs font-medium text-indigo-700 hover:underline">
          Back to Outlets Directory
        </Link>
      </Card>
    );
  }

  const { outlet: o, billing, new_visits, action_items, bdm_visit_breakdown, related_outlets } = detail;

  const chartData = billing.map((b) => ({
    label: formatMonthShort(b.month),
    valueLakhs: Math.round((b.value / 1e5) * 10) / 10,
    units: b.units,
    rawValue: b.value,
  }));

  // Business health signals derived strictly from real outlet data
  const mayJunAvg = (o.may_value + o.june_value) / 2;
  const momentumPct = mayJunAvg > 0 ? Math.round(((o.july_value - mayJunAvg) / mayJunAvg) * 100) : null;
  const hasReviewFlags = o.is_possible_duplicate || o.has_shared_gps || o.assignment_needs_review || o.status_mismatch;

  return (
    <div className="space-y-6">
      {/* CRM Account Header */}
      <FadeInUp className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Link to="/outlets" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900">
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to outlets
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{o.outlet_name}</h1>
            <StatusTag tone={priorityTone(o.priority_tier)}>{o.priority_tier} priority</StatusTag>
            <StatusTag tone={billingBucketTone(o.billing_bucket)}>{o.billing_bucket}</StatusTag>
          </div>
          <p className="text-xs text-slate-600">
            <span className="font-mono">{o.outlet_code}</span> · {o.type} · {o.town_normalized}
            {o.town_raw !== o.town_normalized ? ` (raw: ${o.town_raw})` : ''} · Owner: {o.owner_name}
          </p>
        </div>

        <Link
          to={`/visit/new?outlet=${encodeURIComponent(o.outlet_code)}`}
          className={buttonClasses({ variant: 'primary', size: 'lg' })}
        >
          Start Visit Here
        </Link>
      </FadeInUp>

      {/* Data Review Banners */}
      {hasReviewFlags && (
        <FadeInUp delay={0.04} className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 space-y-1.5">
          {o.has_shared_gps && (
            <p>
              <strong>Shared GPS location:</strong> Another outlet shares these exact coordinates. GPS check-in is supporting evidence only.
            </p>
          )}
          {o.is_possible_duplicate && o.duplicate_notes && (
            <p>
              <strong>Possible duplicate / branch (preserved separately):</strong> {o.duplicate_notes}
            </p>
          )}
          {o.assignment_needs_review && (
            <p>
              <strong>Assignment flagged for review:</strong> {assignmentLabel(o.assignment_source)}.{' '}
              <Link to="/data-quality" className="underline font-semibold">
                Review in Data Quality
              </Link>
            </p>
          )}
          {o.status_mismatch && (
            <p>
              <strong>CSV Status mismatch:</strong> Raw status is &ldquo;{o.status_raw || 'Blank'}&rdquo; ({o.status_normalized}), which conflicts with actual Feb–Jul 2026 billing.
            </p>
          )}
        </FadeInUp>
      )}

      {/* Business Health Indicators Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <FadeInUp delay={0.04}>
          <Card className="p-4 h-full space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Billing continuity</span>
              <Activity className="w-3.5 h-3.5 text-indigo-600" />
            </div>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {o.active_months_6m} / 6 months
            </p>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  o.active_months_6m >= 5
                    ? 'bg-emerald-600'
                    : o.active_months_6m >= 3
                    ? 'bg-amber-500'
                    : 'bg-red-500'
                }`}
                style={{ width: `${(o.active_months_6m / 6) * 100}%` }}
              />
            </div>
          </Card>
        </FadeInUp>

        <FadeInUp delay={0.08}>
          <Card className="p-4 h-full space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>6-month sales</span>
              {momentumPct !== null && momentumPct < 0 ? (
                <TrendingDown className="w-3.5 h-3.5 text-red-600" />
              ) : (
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              )}
            </div>
            <p className="font-mono text-xl font-semibold text-slate-900">
              <AnimatedNumber value={o.total_value_6m} format={formatInrCompact} duration={0.65} />
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {momentumPct !== null
                ? `Jul ${momentumPct >= 0 ? '+' : ''}${momentumPct}% vs May–Jun avg`
                : `${o.total_units_6m} total units`}
            </p>
          </Card>
        </FadeInUp>

        <FadeInUp delay={0.12}>
          <Card className="p-4 h-full space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Visit coverage</span>
              <CalendarDays className="w-3.5 h-3.5 text-indigo-600" />
            </div>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {o.last_any_visit_date ? formatDateShort(o.last_any_visit_date) : 'Never'}
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {new_visits.length} app · {o.hist_visit_count} historical CSV
            </p>
          </Card>
        </FadeInUp>

        <FadeInUp delay={0.16}>
          <Card className="p-4 h-full space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Credit & data health</span>
              <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
            </div>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {o.credit_days !== null ? (o.credit_days === 0 ? 'COD' : `${o.credit_days}d terms`) : '—'}
            </p>
            <p className="text-[11px] text-slate-500">
              {hasReviewFlags ? 'Has data review flag(s)' : 'No invoice overdue data in CSV'}
            </p>
          </Card>
        </FadeInUp>
      </div>

      {/* Billing Chart + Account Profile Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 overflow-hidden">
          <CardHeader>
            <div>
              <CardTitle>Monthly billing trend (Feb–Jul 2026)</CardTitle>
              <CardDescription>Source: billing-monthly.csv</CardDescription>
            </div>
            <StatusTag tone={billingBucketTone(o.billing_bucket)}>{o.billing_bucket}</StatusTag>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No billing records exist for this outlet in Feb–Jul 2026. Non-billing outlets are not assumed permanently closed.
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} unit="L" />
                    <Tooltip
                      formatter={(val: unknown, _name, props) => [
                        `${formatInrExact(props.payload.rawValue)} (${props.payload.units} units)`,
                        `Billing (₹${val} L)`,
                      ]}
                      contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                    />
                    <Bar
                      dataKey="valueLakhs"
                      fill="#4338CA"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reduced}
                      animationDuration={600}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Account profile & BDM history</CardTitle>
              <CardDescription>Assigned BDM: {o.assigned_bdm_name}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
              <div>
                <dt className="text-slate-500 flex items-center gap-1">
                  <Phone className="w-3 h-3" /> Phone
                </dt>
                <dd className="font-mono text-slate-900 mt-0.5">{o.phone_clean ?? 'Missing'}</dd>
              </div>
              <div>
                <dt className="text-slate-500 flex items-center gap-1">
                  <CreditCard className="w-3 h-3" /> Onboarded
                </dt>
                <dd className="font-mono text-slate-900 mt-0.5">{formatDateShort(o.onboarded_date)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Assignment</dt>
                <dd className="text-slate-900 mt-0.5">{assignmentLabel(o.assignment_source)}</dd>
              </div>
              <div>
                <dt className="text-slate-500 flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Coordinates
                </dt>
                <dd className="font-mono text-slate-900 mt-0.5">
                  {o.latitude !== null && o.longitude !== null
                    ? `${o.latitude.toFixed(4)}, ${o.longitude.toFixed(4)}`
                    : 'Missing'}
                </dd>
              </div>
            </dl>

            {bdm_visit_breakdown.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-xs font-semibold text-slate-700">Historical visits by BDM</p>
                {bdm_visit_breakdown.map((b) => (
                  <div key={b.bdm_code} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-700">
                        {b.bdm_name} ({b.territory})
                      </span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {b.visit_count} ({b.share_pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${b.share_pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {related_outlets.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-xs font-semibold text-amber-800">
                  Related / shared-location outlets (kept separate)
                </p>
                {related_outlets.map((ro) => (
                  <Link
                    key={ro.outlet_code}
                    to={`/outlets/${ro.outlet_code}`}
                    className="block p-2.5 bg-amber-50/70 border border-amber-200/70 rounded-lg text-xs hover:bg-amber-100/70 transition-colors"
                  >
                    <span className="font-semibold text-slate-900">{ro.outlet_name}</span>{' '}
                    <span className="font-mono text-slate-500">({ro.outlet_code})</span>
                    <div className="text-amber-800 mt-0.5">
                      {ro.relation} · 6m {formatInrCompact(ro.total_value_6m)}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Action Items */}
      {action_items.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Follow-up action items ({action_items.length})</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 text-xs py-2">
            {action_items.map((a) => (
              <div key={a.id} className="py-2.5 flex justify-between gap-3">
                <span className={a.status === 'done' ? 'line-through text-slate-400' : 'text-slate-800 font-medium'}>
                  {a.description}
                </span>
                <StatusTag tone={a.status === 'done' ? 'emerald' : 'amber'}>
                  {a.status === 'done' ? 'Done' : a.due_date ? `Due ${formatDateShort(a.due_date)}` : 'Open'}
                </StatusTag>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Unified Previous Visit Timeline (clearly separated by source) */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Previous visit timeline</CardTitle>
            <CardDescription>
              Newly recorded app visits ({new_visits.length}) are explicitly separated from historical CSV logs ({detail.historical_visits.length}).
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {timelineItems.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No visits recorded for this outlet yet.</p>
          ) : (
            <ol className="relative border-l border-slate-200 ml-2.5 space-y-5">
              {timelineItems.map((item) => (
                <li key={item.key} className="ml-5 relative">
                  <span
                    className={`absolute -left-[25px] top-1 w-2.5 h-2.5 rounded-full ring-4 ring-white ${
                      item.source === 'app' ? 'bg-indigo-600' : 'bg-slate-400'
                    }`}
                  />
                  <div className="bg-slate-50/70 border border-slate-200/70 rounded-lg p-3.5 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{item.bdmName}</span>
                        <StatusTag tone={item.source === 'app' ? 'indigo' : 'slate'}>
                          {item.source === 'app' ? 'App visit' : 'Historical CSV'}
                        </StatusTag>
                        <span className="text-slate-600">{item.purpose}</span>
                        {item.durationMins !== null && (
                          <span className="font-mono text-slate-500 tabular-nums">{item.durationMins} mins</span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {item.dateLabel}
                      </span>
                    </div>

                    {item.gps && (
                      <p className={item.gps.colorClass}>
                        {item.gps.label}
                        {item.distance !== null ? ` · ${formatDistance(item.distance)} away` : ''}
                        {item.checklist ? ` · Checklist ${item.checklist}` : ''}
                      </p>
                    )}

                    {item.note && <p className="text-slate-700">{item.note}</p>}

                    {item.flags.length > 0 && (
                      <p className="text-amber-700 font-medium">Trust flags: {item.flags.join(' · ')}</p>
                    )}

                    {item.linkTo && (
                      <Link to={item.linkTo} className="inline-block text-indigo-700 font-medium hover:underline">
                        Open visit receipt →
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
