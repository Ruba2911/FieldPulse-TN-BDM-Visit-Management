import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatDateTime, formatDistance, gpsStatusLabel } from '../lib/format.ts';
import { EASE_ENTER, SPRING_CONTROL, TableSkeleton } from '../components/motion/MotionPrimitives.tsx';
import type { Bdm, FieldVisit, HistoricalVisit } from '../shared/types.ts';

interface HistResponse {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: HistoricalVisit[];
}

export function VisitsLogPage() {
  const [tab, setTab] = useState<'new' | 'historical'>('new');
  const [bdms, setBdms] = useState<Bdm[]>([]);
  const reduced = useReducedMotion();

  // New app visits state
  const [newVisits, setNewVisits] = useState<FieldVisit[]>([]);
  const [loadingNew, setLoadingNew] = useState(true);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Historical visits state
  const [searchParams] = useSearchParams();
  const [histData, setHistData] = useState<HistResponse | null>(null);
  const [loadingHist, setLoadingHist] = useState(false);
  const [bdmFilter, setBdmFilter] = useState(() => searchParams.get('bdm') ?? '');
  const [anomalyFilter, setAnomalyFilter] = useState('');
  const [histSearch, setHistSearch] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    apiFetch<{ bdms: Bdm[] }>('/api/bdms').then((r) => setBdms(r.bdms)).catch(() => undefined);
  }, []);

  useEffect(() => {
    setLoadingNew(true);
    const params = new URLSearchParams({ details: 'true' });
    if (bdmFilter) params.set('bdm', bdmFilter);
    apiFetch<{ visits: FieldVisit[] }>(`/api/visits?${params.toString()}`)
      .then((res) => setNewVisits(res.visits))
      .catch(() => setNewVisits([]))
      .finally(() => setLoadingNew(false));
  }, [bdmFilter]);

  useEffect(() => {
    if (tab !== 'historical') return;
    setLoadingHist(true);
    const params = new URLSearchParams({ page: String(page), pageSize: '25' });
    if (bdmFilter) params.set('bdm', bdmFilter);
    if (anomalyFilter) params.set('anomaly', anomalyFilter);
    if (histSearch.trim()) params.set('q', histSearch.trim());

    apiFetch<HistResponse>(`/api/historical-visits?${params.toString()}`)
      .then((res) => setHistData(res))
      .catch(() => setHistData(null))
      .finally(() => setLoadingHist(false));
  }, [tab, bdmFilter, anomalyFilter, histSearch, page]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Field visit log</h1>
          <p className="mt-1 text-sm text-slate-600">
            Newly recorded app visits are kept strictly separate from the 5,904 historical CSV records.
          </p>
        </div>
        <Link
          to="/visit/new"
          className="px-4 py-2.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-md whitespace-nowrap shrink-0 w-fit"
        >
          Log new visit
        </Link>
      </div>

      <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="p-4 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
            {(
              [
                ['new', `New app visits (${newVisits.length})`],
                ['historical', 'Historical CSV logs (5,904)'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`relative px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  tab === k ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === k && (
                  <motion.span
                    layoutId="visitLogTab"
                    transition={reduced ? { duration: 0 } : SPRING_CONTROL}
                    className="absolute inset-0 bg-white rounded shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bdmFilter}
              onChange={(e) => {
                setBdmFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700"
              aria-label="Filter visits by BDM"
            >
              <option value="">All BDMs</option>
              {bdms.map((b) => (
                <option key={b.bdm_code} value={b.bdm_code}>
                  {b.name} ({b.territory})
                </option>
              ))}
            </select>

            {tab === 'historical' && (
              <>
                <select
                  value={anomalyFilter}
                  onChange={(e) => {
                    setAnomalyFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                  aria-label="Filter historical anomalies"
                >
                  <option value="">All records</option>
                  <option value="any">Any trust flag</option>
                  <option value="suspicious_time">Odd time (&lt;06:00 or ≥22:00)</option>
                  <option value="remark_conflict">Shop closed / owner N/A with duration</option>
                  <option value="cross_territory">Cross-territory visit</option>
                  <option value="duplicate_same_day">Same-day repeat visit</option>
                  <option value="timestamp_collision">Exact timestamp collision</option>
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={histSearch}
                    onChange={(e) => {
                      setHistSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Outlet or remark..."
                    className="pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none"
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* Tab 1: New App Visits */}
        {tab === 'new' ? (
          loadingNew ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading app visits...</div>
          ) : newVisits.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-900">No new field visits recorded yet</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Start your first outlet check-in to record live duration, GPS supporting evidence, type-specific checklist responses, and discussion notes.
              </p>
              <Link
                to="/visit/new"
                className="inline-block px-4 py-2.5 text-xs font-semibold bg-indigo-700 text-white rounded-md hover:bg-indigo-800"
              >
                Start First Visit
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {newVisits.map((v) => {
                const gps = gpsStatusLabel(v.gps_status);
                const expanded = expandedId === v.id;
                return (
                  <div key={v.id} className="p-4 space-y-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2">
                          <Link
                            to={`/outlets/${v.outlet_code}`}
                            className="text-sm font-semibold text-slate-900 hover:text-indigo-700"
                          >
                            {v.outlet_name}
                          </Link>
                          <span className="font-mono text-xs text-slate-500">{v.outlet_code}</span>
                          <span className="text-slate-300">·</span>
                          <span className="text-xs text-slate-600">{v.outlet_type}</span>
                          <span className="text-slate-300">·</span>
                          <span className="text-xs font-medium text-slate-700">{v.bdm_name}</span>
                        </div>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatDateTime(v.check_in_at)}
                          <span className="mx-1.5 text-slate-300">·</span>
                          {v.outcome_status === 'completed' ? `${v.duration_mins ?? 1} mins` : 'In progress'}
                          <span className="mx-1.5 text-slate-300">·</span>
                          Checklist {v.checklist_checked ?? 0}/{v.checklist_total ?? 5}
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className={gps.colorClass}>
                            {gps.label}
                            {v.distance_to_outlet_m !== null ? ` (${formatDistance(v.distance_to_outlet_m)})` : ''}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {v.outcome_status === 'in_progress' && (
                          <Link
                            to={`/visit/${v.id}`}
                            className="px-3 py-1.5 text-xs font-semibold bg-amber-700 text-white rounded-md"
                          >
                            Resume
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : v.id)}
                          className="text-xs font-medium text-indigo-700 hover:underline"
                        >
                          {expanded ? 'Hide details' : 'View details'}
                        </button>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {expanded && (
                        <motion.div
                          initial={reduced ? false : { opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                          transition={{ duration: 0.22, ease: EASE_ENTER }}
                          className="overflow-hidden"
                        >
                          <div className="bg-slate-50 rounded-md p-4 text-xs space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-slate-700">
                              <div><strong>Sales:</strong> {v.sales_discussion || '—'}</div>
                              <div><strong>Issues:</strong> {v.issues_noted || '—'}</div>
                              <div><strong>Payment/credit:</strong> {v.payment_discussion || '—'}</div>
                              <div><strong>Next order:</strong> {v.next_order_plan || '—'}</div>
                            </div>
                            {v.notes && <p className="text-slate-700"><strong>Notes:</strong> {v.notes}</p>}
                            {(v.checklist ?? []).length > 0 && (
                              <div className="border-t border-slate-200 pt-2.5 space-y-1">
                                <p className="font-semibold text-slate-700">Checklist responses</p>
                                {(v.checklist ?? []).map((c) => (
                                  <div key={c.id} className="flex justify-between gap-2 text-slate-600">
                                    <span>{c.item_order}. {c.label_snapshot}{c.remark ? ` — ${c.remark}` : ''}</span>
                                    <span className={c.checked ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                                      {c.checked ? 'Done' : 'Skipped'}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* Tab 2: Historical CSV Visits */
          loadingHist ? (
            <TableSkeleton rows={8} cols={6} />
          ) : !histData || histData.items.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">No historical records match your filter.</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200/80 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Visit ID</th>
                      <th className="py-2.5 px-3">Date & Time</th>
                      <th className="py-2.5 px-3">BDM</th>
                      <th className="py-2.5 px-3">Outlet</th>
                      <th className="py-2.5 px-3">Purpose</th>
                      <th className="py-2.5 px-3 text-right">Duration</th>
                      <th className="py-2.5 px-3">Remarks</th>
                      <th className="py-2.5 px-4">Trust Flags</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {histData.items.map((h) => {
                      const flags: string[] = [];
                      if (h.is_suspicious_time) flags.push('Odd time');
                      if (h.has_remark_duration_conflict) flags.push('Remark/duration conflict');
                      if (h.is_cross_territory) flags.push('Cross-territory');
                      if (h.has_timestamp_collision) flags.push('Collision');
                      if (h.is_duplicate_same_day) flags.push('Same-day repeat');
                      return (
                        <tr key={h.visit_id} className="hover:bg-slate-50/60">
                          <td className="py-2.5 px-4 font-mono text-slate-500">{h.visit_id}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-700">
                            {h.visit_date} {h.check_in_time ?? '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 whitespace-nowrap">{h.bdm_name}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <Link to={`/outlets/${h.outlet_code}`} className="text-slate-900 hover:text-indigo-700 font-medium">
                              {h.outlet_name}
                            </Link>
                            <span className="ml-1.5 font-mono text-slate-400">{h.outlet_code}</span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{h.purpose_normalized}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {h.duration_mins !== null ? `${h.duration_mins}m` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{h.remarks ?? '—'}</td>
                          <td className="py-2.5 px-4 text-amber-700 whitespace-nowrap">
                            {flags.length > 0 ? flags.join(' · ') : <span className="text-slate-400">None</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-4 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-600">
                <p className="tabular-nums">
                  Showing {(histData.page - 1) * histData.pageSize + 1}–{Math.min(histData.page * histData.pageSize, histData.total)} of {histData.total} records
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={histData.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <span className="font-mono tabular-nums">{histData.page} / {histData.totalPages}</span>
                  <button
                    type="button"
                    disabled={histData.page >= histData.totalPages}
                    onClick={() => setPage((p) => Math.min(histData.totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
}
