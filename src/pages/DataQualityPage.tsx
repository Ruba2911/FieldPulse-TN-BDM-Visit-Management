import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { apiFetch } from '../lib/api.ts';
import { assignmentLabel, formatInrCompact } from '../lib/format.ts';
import {
  AnimatedNumber,
  FadeInUp,
  KpiSkeletonGrid,
  SPRING_CONTROL,
  useToast,
} from '../components/motion/MotionPrimitives.tsx';
import type { Bdm, OutletSummary } from '../shared/types.ts';

interface DataQualityResponse {
  counts: {
    total_outlets: number;
    possible_duplicates: number;
    shared_gps_outlets: number;
    missing_gps_outlets: number;
    assignments_needing_review: number;
    inferred_conflicts: number;
    inferred_multi_bdm: number;
    never_visited_outlets: number;
    status_mismatches: number;
    hist_suspicious_time: number;
    hist_remark_conflict: number;
    hist_cross_territory: number;
    hist_duplicate_same_day: number;
    hist_timestamp_collision: number;
  };
  duplicates: OutletSummary[];
  assignments_for_review: OutletSummary[];
  status_mismatches: OutletSummary[];
}

export function DataQualityPage() {
  const [data, setData] = useState<DataQualityResponse | null>(null);
  const [bdms, setBdms] = useState<Bdm[]>([]);
  const [tab, setTab] = useState<'duplicates' | 'assignments' | 'status' | 'anomalies'>('assignments');
  const [loading, setLoading] = useState(true);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [draftBdm, setDraftBdm] = useState<Record<string, string>>({});
  const { showToast } = useToast();
  const reduced = useReducedMotion();

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      apiFetch<DataQualityResponse>('/api/data-quality'),
      apiFetch<{ bdms: Bdm[] }>('/api/bdms'),
    ])
      .then(([dq, bRes]) => {
        setData(dq);
        setBdms(bRes.bdms);
        const init: Record<string, string> = {};
        dq.assignments_for_review.forEach((o) => {
          init[o.outlet_code] = o.assigned_bdm_code;
        });
        setDraftBdm(init);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleConfirmAssignment = async (outletCode: string) => {
    const selectedBdm = draftBdm[outletCode];
    if (!selectedBdm) return;
    setSavingCode(outletCode);
    try {
      await apiFetch(`/api/outlets/${encodeURIComponent(outletCode)}/assignment`, {
        method: 'PATCH',
        body: JSON.stringify({ assigned_bdm_code: selectedBdm, mark_reviewed: true }),
      });
      showToast({
        kind: 'success',
        title: 'Assignment confirmed',
        description: `${outletCode} assigned to ${selectedBdm}.`,
      });
      load();
    } finally {
      setSavingCode(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <KpiSkeletonGrid />
      </div>
    );
  }

  if (!data) return null;
  const { counts } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Data quality & review queue</h1>
        <p className="mt-1 text-sm text-slate-600">
          Original CSV records are preserved without merging or deleting. Duplicate-looking outlets, shared GPS pairs, and inferred BDM assignments are flagged here for review.
        </p>
      </div>

      {/* Audit metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Possible duplicates', value: counts.possible_duplicates, color: 'text-amber-700', sub: `${counts.shared_gps_outlets} share exact GPS` },
          { label: 'Assignments to review', value: counts.assignments_needing_review, color: 'text-indigo-700', sub: `${counts.inferred_conflicts} conflict · ${counts.inferred_multi_bdm} multi-BDM` },
          { label: 'Status vs billing mismatch', value: counts.status_mismatches, color: 'text-red-700', sub: 'Stale CSV status text' },
          { label: 'Missing outlet GPS', value: counts.missing_gps_outlets, color: 'text-slate-900', sub: `of ${counts.total_outlets} total outlets` },
        ].map((card, i) => (
          <FadeInUp key={card.label} delay={i * 0.05}>
            <div className="h-full bg-white border border-slate-200/80 hover:border-slate-300 rounded-lg p-4 transition-colors">
              <p className="text-xs text-slate-500">{card.label}</p>
              <p className={`mt-1 font-mono text-2xl font-semibold ${card.color}`}>
                <AnimatedNumber value={card.value} duration={0.65} />
              </p>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{card.sub}</p>
            </div>
          </FadeInUp>
        ))}
      </div>

      <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="p-4 border-b border-slate-200/80 flex flex-wrap items-center gap-1 bg-slate-50/40">
          {(
            [
              ['assignments', `BDM Assignments (${counts.assignments_needing_review})`],
              ['duplicates', `Duplicates & Shared GPS (${counts.possible_duplicates})`],
              ['status', `Status Mismatches (${counts.status_mismatches})`],
              ['anomalies', 'Historical Visit Anomalies'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`relative px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === k ? 'text-white' : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {tab === k && (
                <motion.span
                  layoutId="dqTab"
                  transition={reduced ? { duration: 0 } : SPRING_CONTROL}
                  className="absolute inset-0 bg-slate-900 rounded-md"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>

        {tab === 'assignments' && (
          <div className="overflow-x-auto">
            {data.assignments_for_review.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">All uncertain BDM assignments have been reviewed.</p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200/80 text-slate-500 font-medium">
                    <th className="py-2.5 px-4">Outlet</th>
                    <th className="py-2.5 px-3">Town</th>
                    <th className="py-2.5 px-3">Reason / Signal</th>
                    <th className="py-2.5 px-3">Top Historical BDM</th>
                    <th className="py-2.5 px-3">Assign BDM</th>
                    <th className="py-2.5 px-4 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.assignments_for_review.map((o) => (
                    <tr key={o.outlet_code} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-4">
                        <Link to={`/outlets/${o.outlet_code}`} className="font-semibold text-slate-900 hover:text-indigo-700">
                          {o.outlet_name}
                        </Link>
                        <span className="ml-1.5 font-mono text-slate-400">{o.outlet_code}</span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{o.town_normalized}</td>
                      <td className="py-2.5 px-3 text-amber-700 font-medium">{assignmentLabel(o.assignment_source)}</td>
                      <td className="py-2.5 px-3 text-slate-700 tabular-nums">
                        {o.historical_top_bdm_name
                          ? `${o.historical_top_bdm_name} (${o.historical_top_bdm_share ?? 0}% of visits)`
                          : 'No historical visits'}
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={draftBdm[o.outlet_code] ?? o.assigned_bdm_code}
                          onChange={(e) => setDraftBdm((prev) => ({ ...prev, [o.outlet_code]: e.target.value }))}
                          className="px-2 py-1 border border-slate-200 rounded text-xs bg-white"
                          aria-label={`Select BDM for ${o.outlet_code}`}
                        >
                          {bdms.map((b) => (
                            <option key={b.bdm_code} value={b.bdm_code}>
                              {b.name} ({b.territory})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={savingCode === o.outlet_code}
                          onClick={() => handleConfirmAssignment(o.outlet_code)}
                          className="px-3 py-1 bg-indigo-700 hover:bg-indigo-800 text-white rounded font-medium disabled:opacity-50"
                        >
                          {savingCode === o.outlet_code ? 'Saving...' : 'Confirm'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === 'duplicates' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200/80 text-slate-500 font-medium">
                  <th className="py-2.5 px-4">Outlet (Preserved)</th>
                  <th className="py-2.5 px-3">Owner · Town</th>
                  <th className="py-2.5 px-3 text-right">6m Billing</th>
                  <th className="py-2.5 px-3">Related Code(s)</th>
                  <th className="py-2.5 px-4">Flag Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.duplicates.map((o) => (
                  <tr key={o.outlet_code} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4">
                      <Link to={`/outlets/${o.outlet_code}`} className="font-semibold text-slate-900 hover:text-indigo-700">
                        {o.outlet_name}
                      </Link>
                      <span className="ml-1.5 font-mono text-slate-400">{o.outlet_code}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{o.owner_name} · {o.town_normalized}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">{formatInrCompact(o.total_value_6m)}</td>
                    <td className="py-2.5 px-3 font-mono text-indigo-700">
                      {o.duplicate_group_codes.map((c, idx) => (
                        <span key={c}>
                          {idx > 0 && ', '}
                          <Link to={`/outlets/${c}`} className="hover:underline">{c}</Link>
                        </span>
                      ))}
                    </td>
                    <td className="py-2.5 px-4 text-amber-800">{o.duplicate_notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'status' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200/80 text-slate-500 font-medium">
                  <th className="py-2.5 px-4">Outlet</th>
                  <th className="py-2.5 px-3">CSV Status (Raw)</th>
                  <th className="py-2.5 px-3 text-right">6m Billing</th>
                  <th className="py-2.5 px-3 text-right">Jul 2026</th>
                  <th className="py-2.5 px-4">Mismatch Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.status_mismatches.map((o) => (
                  <tr key={o.outlet_code} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4">
                      <Link to={`/outlets/${o.outlet_code}`} className="font-semibold text-slate-900 hover:text-indigo-700">
                        {o.outlet_name}
                      </Link>
                      <span className="ml-1.5 font-mono text-slate-400">{o.outlet_code}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{o.status_normalized} ({o.status_raw || 'blank'})</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatInrCompact(o.total_value_6m)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatInrCompact(o.july_value)}</td>
                    <td className="py-2.5 px-4 text-red-700">
                      {o.status_normalized === 'Active'
                        ? 'Labelled Active, but ₹0 billed Feb–Jul 2026'
                        : `Labelled ${o.status_normalized}, yet billed in Jul 2026`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'anomalies' && (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="border border-slate-200 rounded-md p-4 space-y-1">
              <p className="text-slate-500">Odd check-in times (&lt;06:00 or ≥22:00)</p>
              <p className="font-mono text-2xl font-semibold text-amber-700 tabular-nums">{counts.hist_suspicious_time}</p>
              <p className="text-slate-600">Likely AM/PM typos or suspicious late-night logs in visit-log.csv.</p>
            </div>
            <div className="border border-slate-200 rounded-md p-4 space-y-1">
              <p className="text-slate-500">Remark vs duration conflicts</p>
              <p className="font-mono text-2xl font-semibold text-red-700 tabular-nums">{counts.hist_remark_conflict}</p>
              <p className="text-slate-600">&ldquo;Shop closed&rdquo; or &ldquo;owner not available&rdquo; rows that still report 5–45 min duration.</p>
            </div>
            <div className="border border-slate-200 rounded-md p-4 space-y-1">
              <p className="text-slate-500">Cross-territory visits</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">{counts.hist_cross_territory}</p>
              <p className="text-slate-600">Visits where BDM home territory differs from outlet normalised town.</p>
            </div>
            <div className="border border-slate-200 rounded-md p-4 space-y-1">
              <p className="text-slate-500">Same-day repeat visits</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">{counts.hist_duplicate_same_day}</p>
              <p className="text-slate-600">Same BDM, outlet, and date logged multiple times.</p>
            </div>
            <div className="border border-slate-200 rounded-md p-4 space-y-1">
              <p className="text-slate-500">Exact timestamp collisions</p>
              <p className="font-mono text-2xl font-semibold text-red-700 tabular-nums">{counts.hist_timestamp_collision}</p>
              <p className="text-slate-600">Same BDM logged two check-ins at the exact same minute.</p>
            </div>
            <div className="border border-slate-200 rounded-md p-4 space-y-1 flex flex-col justify-between">
              <div>
                <p className="text-slate-500">Never visited outlet</p>
                <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">{counts.never_visited_outlets}</p>
                <p className="text-slate-600">No historical or new visits recorded yet.</p>
              </div>
              <Link to="/outlets?flag=never_visited" className="text-indigo-700 font-semibold hover:underline">
                Inspect outlet
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
