import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, LayoutGrid, List, RotateCcw, Search } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { assignmentLabel, formatDateShort, formatInrCompact } from '../lib/format.ts';
import { EASE_ENTER, FadeInUp, SPRING_CONTROL, TableSkeleton } from '../components/motion/MotionPrimitives.tsx';
import { buttonClasses } from '../components/ui/button.tsx';
import { Card } from '../components/ui/card.tsx';
import { StatusTag, billingBucketTone, priorityTone } from '../components/ui/status-label.tsx';
import type { Bdm, OutletSummary, OutletType } from '../shared/types.ts';

interface OutletsResponse {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: OutletSummary[];
}

const OUTLET_TYPES: OutletType[] = [
  'General Trade',
  'Mobile Specialist',
  'Premium Reseller',
  'Multi-Yard',
];

export function OutletsPage() {
  const [bdms, setBdms] = useState<Bdm[]>([]);
  const [data, setData] = useState<OutletsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchParams, setSearchParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<'table' | 'cards'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table',
  );
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [bdm, setBdm] = useState(() => searchParams.get('bdm') ?? '');
  const [type, setType] = useState(() => searchParams.get('type') ?? '');
  const [priority, setPriority] = useState(() => searchParams.get('priority') ?? '');
  const [billing, setBilling] = useState(() => searchParams.get('billing') ?? '');
  const [flag, setFlag] = useState(() => searchParams.get('flag') ?? '');
  const [sort, setSort] = useState(() => searchParams.get('sort') ?? 'priority');
  const [page, setPage] = useState(1);
  const reduced = useReducedMotion();

  useEffect(() => {
    const nextQ = searchParams.get('q') ?? '';
    const nextBdm = searchParams.get('bdm') ?? '';
    const nextType = searchParams.get('type') ?? '';
    const nextPriority = searchParams.get('priority') ?? '';
    const nextBilling = searchParams.get('billing') ?? '';
    const nextFlag = searchParams.get('flag') ?? '';
    const nextSort = searchParams.get('sort') ?? 'priority';
    setSearch(nextQ);
    setBdm(nextBdm);
    setType(nextType);
    setPriority(nextPriority);
    setBilling(nextBilling);
    setFlag(nextFlag);
    setSort(nextSort);
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    apiFetch<{ bdms: Bdm[] }>('/api/bdms')
      .then((r) => setBdms(r.bdms))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (bdm) params.set('bdm', bdm);
    if (type) params.set('type', type);
    if (priority) params.set('priority', priority);
    if (billing) params.set('billing', billing);
    if (flag) params.set('flag', flag);
    params.set('sort', sort);
    params.set('page', String(page));
    params.set('pageSize', '24');

    apiFetch<OutletsResponse>(`/api/outlets?${params.toString()}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load outlets');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, bdm, type, priority, billing, flag, sort, page]);

  const hasFilters = Boolean(search || bdm || type || priority || billing || flag || sort !== 'priority');

  const resetFilters = () => {
    setSearch('');
    setBdm('');
    setType('');
    setPriority('');
    setBilling('');
    setFlag('');
    setSort('priority');
    setPage(1);
    setSearchParams({}, { replace: true });
  };

  return (
    <div className="space-y-6">
      <FadeInUp className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Outlets directory</h1>
          <p className="mt-1 text-sm text-slate-600">
            All 820 Tamil Nadu retail outlets preserved with unique codes, normalised towns, billing status, and review flags.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {data && (
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {data.total.toLocaleString('en-IN')} matching
            </span>
          )}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="View mode">
            {(
              [
                ['table', List, 'Table'],
                ['cards', LayoutGrid, 'Cards'],
              ] as const
            ).map(([mode, Icon, label]) => {
              const active = viewMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="outletsViewToggle"
                      transition={reduced ? { duration: 0 } : SPRING_CONTROL}
                      className="absolute inset-0 bg-white rounded-md shadow-xs"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className="relative z-10 w-3.5 h-3.5" />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </FadeInUp>

      <Card className="overflow-hidden">
        {/* Filter controls */}
        <div className="p-4 border-b border-slate-100 bg-slate-50/40 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative sm:col-span-2 lg:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search outlet name, code, owner, or town..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-600 focus:outline-none transition-colors"
              />
            </div>

            <select
              value={bdm}
              onChange={(e) => {
                setBdm(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
              aria-label="Filter by BDM"
            >
              <option value="">All BDMs / Territories</option>
              {bdms.map((b) => (
                <option key={b.bdm_code} value={b.bdm_code}>
                  {b.name} · {b.territory}
                </option>
              ))}
            </select>

            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
              aria-label="Filter by outlet type"
            >
              <option value="">All outlet types</option>
              {OUTLET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              value={priority}
              onChange={(e) => {
                setPriority(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
              aria-label="Filter by priority"
            >
              <option value="">All priorities</option>
              <option value="High">High priority</option>
              <option value="Medium">Medium priority</option>
              <option value="Standard">Standard priority</option>
            </select>

            <select
              value={billing}
              onChange={(e) => {
                setBilling(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
              aria-label="Filter by billing status"
            >
              <option value="">All billing buckets</option>
              <option value="Billed in Jul">Billed in Jul 2026 (any)</option>
              <option value="All 6 Months">All 6 months active</option>
              <option value="Active Recent">Active recent</option>
              <option value="Dropped in Jul">Dropped in Jul 2026</option>
              <option value="Stopped Billing">Stopped after Apr 2026</option>
              <option value="No Billing Recorded">No billing recorded</option>
            </select>

            <select
              value={flag}
              onChange={(e) => {
                setFlag(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
              aria-label="Filter by data flag"
            >
              <option value="">All data flags</option>
              <option value="duplicate">Possible duplicate / branch</option>
              <option value="shared_gps">Shared GPS coordinates</option>
              <option value="missing_gps">Missing GPS coordinates</option>
              <option value="review_assignment">Assignment needs review</option>
              <option value="status_mismatch">Status vs billing mismatch</option>
              <option value="never_visited">Never visited</option>
            </select>

            <div className="flex items-center gap-2">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
                aria-label="Sort outlets"
              >
                <option value="priority">Sort: Priority first</option>
                <option value="revenue_desc">Sort: 6m sales (high → low)</option>
                <option value="name_asc">Sort: Name (A → Z)</option>
                <option value="last_visit_asc">Sort: Oldest visit first</option>
              </select>
              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Reset filters"
                  className="p-2 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg border border-slate-200 bg-white transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Content */}
        {error ? (
          <div className="p-8 text-center text-sm text-red-700">{error}</div>
        ) : loading ? (
          <TableSkeleton rows={10} cols={6} />
        ) : !data || data.items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">No outlets found</p>
            <p className="text-xs text-slate-500">Adjust your search or clear the active filters.</p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <motion.div
            key={`${viewMode}-${page}-${bdm}-${type}-${priority}-${billing}-${flag}-${sort}-${search.trim()}`}
            initial={reduced ? false : { opacity: 0.45 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18, ease: EASE_ENTER }}
          >
            {viewMode === 'table' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Outlet</th>
                      <th className="py-2.5 px-3">Type · Town</th>
                      <th className="py-2.5 px-3">BDM Assignment</th>
                      <th className="py-2.5 px-3">Billing Status</th>
                      <th className="py-2.5 px-3 text-right">6m Sales</th>
                      <th className="py-2.5 px-3 text-right">Jul 2026</th>
                      <th className="py-2.5 px-3">Priority</th>
                      <th className="py-2.5 px-3">Last Visit</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {data.items.map((o) => (
                      <tr key={o.outlet_code} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 min-w-[200px]">
                          <Link
                            to={`/outlets/${o.outlet_code}`}
                            className="font-semibold text-slate-900 hover:text-indigo-700 transition-colors"
                          >
                            {o.outlet_name}
                          </Link>
                          <div className="mt-0.5 text-slate-500 font-mono text-[11px] flex items-center gap-2">
                            <span>{o.outlet_code}</span>
                            {o.has_shared_gps && (
                              <span className="font-sans text-amber-700">Shared GPS</span>
                            )}
                            {o.is_possible_duplicate && !o.has_shared_gps && (
                              <span className="font-sans text-amber-700">Possible dup</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                          <div>{o.type}</div>
                          <div className="text-slate-400">{o.town_normalized}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="text-slate-900 font-medium">{o.assigned_bdm_name}</div>
                          <div className={o.assignment_needs_review ? 'text-amber-700 text-[11px]' : 'text-slate-400 text-[11px]'}>
                            {assignmentLabel(o.assignment_source)}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <StatusTag tone={billingBucketTone(o.billing_bucket)}>
                            {o.billing_bucket}
                          </StatusTag>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {formatInrCompact(o.total_value_6m)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className={o.july_value > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                            {o.july_value > 0 ? formatInrCompact(o.july_value) : '₹0'}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <StatusTag tone={priorityTone(o.priority_tier)}>
                            {o.priority_tier}
                          </StatusTag>
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {o.last_any_visit_date ? formatDateShort(o.last_any_visit_date) : 'Never'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <Link
                            to={`/visit/new?outlet=${encodeURIComponent(o.outlet_code)}`}
                            className="text-indigo-700 font-semibold hover:underline"
                          >
                            Start Visit
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 bg-slate-50/40">
                {data.items.map((o) => (
                  <div
                    key={o.outlet_code}
                    className="bg-white border border-slate-200/90 hover:border-slate-300 hover:shadow-sm rounded-xl p-4 flex flex-col justify-between gap-4 transition-all"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            to={`/outlets/${o.outlet_code}`}
                            className="text-sm font-semibold text-slate-900 hover:text-indigo-700 block truncate"
                          >
                            {o.outlet_name}
                          </Link>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {o.outlet_code} · <span className="font-sans">{o.town_normalized}</span>
                          </p>
                        </div>
                        <StatusTag tone={priorityTone(o.priority_tier)}>
                          {o.priority_tier}
                        </StatusTag>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusTag tone={billingBucketTone(o.billing_bucket)}>
                          {o.billing_bucket}
                        </StatusTag>
                        <StatusTag tone="slate">{o.type}</StatusTag>
                        {o.has_shared_gps && <StatusTag tone="amber">Shared GPS</StatusTag>}
                        {o.is_possible_duplicate && !o.has_shared_gps && (
                          <StatusTag tone="amber">Possible dup</StatusTag>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1 text-xs border-t border-slate-100">
                        <div>
                          <p className="text-[11px] text-slate-500">6m billing</p>
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatInrCompact(o.total_value_6m)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">Jul 2026</p>
                          <p
                            className={`font-mono font-semibold tabular-nums ${
                              o.july_value > 0 ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {o.july_value > 0 ? formatInrCompact(o.july_value) : '₹0'}
                          </p>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-500 truncate">
                        {o.assigned_bdm_name} · Last visit{' '}
                        {o.last_any_visit_date ? formatDateShort(o.last_any_visit_date) : 'Never'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <Link
                        to={`/outlets/${o.outlet_code}`}
                        className={buttonClasses({ variant: 'outline', size: 'sm', className: 'flex-1' })}
                      >
                        Outlet Profile
                      </Link>
                      <Link
                        to={`/visit/new?outlet=${encodeURIComponent(o.outlet_code)}`}
                        className={buttonClasses({ variant: 'primary', size: 'sm', className: 'flex-1' })}
                      >
                        Start Visit
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Pagination */}
            <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600 bg-white">
              <p className="tabular-nums">
                Showing {(data.page - 1) * data.pageSize + 1}–{Math.min(data.page * data.pageSize, data.total)} of{' '}
                {data.total} outlets
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className={buttonClasses({ variant: 'outline', size: 'sm' })}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <span className="font-mono tabular-nums px-1">
                  {data.page} / {data.totalPages}
                </span>
                <button
                  type="button"
                  disabled={data.page >= data.totalPages}
                  onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                  className={buttonClasses({ variant: 'outline', size: 'sm' })}
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </Card>
    </div>
  );
}
