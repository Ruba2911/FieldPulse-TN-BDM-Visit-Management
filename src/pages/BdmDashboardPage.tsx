import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ClipboardList,
  Clock,
  FileCheck2,
  HelpCircle,
  IndianRupee,
  MessageSquareText,
  Search,
  SlidersHorizontal,
  Store,
  Target,
  Users,
} from 'lucide-react';
import { useBdm } from '../context/BdmContext.tsx';
import { apiFetch } from '../lib/api.ts';
import {
  assignmentLabel,
  formatDateShort,
  formatDateTime,
  formatInrCompact,
  formatMonthShort,
  formatTimeShort,
  getRecommendedDiscussionPoints,
} from '../lib/format.ts';
import {
  AnimatedNumber,
  EASE_ENTER,
  FadeInUp,
  KpiSkeletonGrid,
  SPRING_CONTROL,
  SkeletonBlock,
  useToast,
} from '../components/motion/MotionPrimitives.tsx';
import { Button, buttonClasses } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Dialog } from '../components/ui/dialog.tsx';
import { StatusTag, billingBucketTone, priorityTone } from '../components/ui/status-label.tsx';
import type { ActionItem, FieldVisit, OutletSummary, OutletType } from '../shared/types.ts';

type QueueFilter = 'all' | 'high' | 'stopped' | 'review';
type QueueSort = 'priority' | 'revenue' | 'last_visit';

function isToday(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

const PRIORITY_RULES = [
  { label: 'Stopped billing after Apr 2026', pts: '+50' },
  { label: 'Billed Jun 2026, dropped in Jul 2026', pts: '+42' },
  { label: '3-month sales decline (May → Jul)', pts: '+22 to +35' },
  { label: 'Open follow-up action item(s)', pts: '+28' },
  { label: 'Top-20% revenue, no visit in 30 days', pts: '+24' },
  { label: 'Never visited in historical log', pts: '+22' },
  { label: 'CSV status vs. billing mismatch', pts: '+14' },
];

export function BdmDashboardPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    bdms,
    activeBdm,
    activeBdmCode,
    setActiveBdmCode,
    dailyVisitTarget,
    updateDailyVisitTarget,
    activeDraftVisit,
    refreshDraftVisit,
    visitVersion,
  } = useBdm();
  const [outlets, setOutlets] = useState<OutletSummary[]>([]);
  const [recentVisits, setRecentVisits] = useState<FieldVisit[]>([]);
  const [openTasks, setOpenTasks] = useState<ActionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [sortBy, setSortBy] = useState<QueueSort>('priority');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [showRules, setShowRules] = useState(false);

  // Target editor modal state
  const [targetDialogOpen, setTargetDialogOpen] = useState(false);
  const [targetDraft, setTargetDraft] = useState(dailyVisitTarget);
  const [savingTarget, setSavingTarget] = useState(false);

  const queueRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    setTargetDraft(dailyVisitTarget);
  }, [dailyVisitTarget]);

  useEffect(() => {
    if (!activeBdmCode) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      apiFetch<{ items: OutletSummary[] }>(
        `/api/outlets?bdm=${encodeURIComponent(activeBdmCode)}&sort=priority&pageSize=1000`,
      ),
      apiFetch<{ visits: FieldVisit[] }>(
        `/api/visits?bdm=${encodeURIComponent(activeBdmCode)}&status=completed`,
      ),
      apiFetch<{ items: ActionItem[] }>(
        `/api/action-items?bdm=${encodeURIComponent(activeBdmCode)}&status=open`,
      ),
    ])
      .then(([outRes, visRes, actRes]) => {
        if (cancelled) return;
        setOutlets(outRes.items);
        setRecentVisits(visRes.visits);
        setOpenTasks(actRes.items);
        refreshDraftVisit();
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not load dashboard data.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeBdmCode, refreshDraftVisit, visitVersion]);

  const stats = useMemo(() => {
    const high = outlets.filter((o) => o.priority_tier === 'High').length;
    const billedJulOutlets = outlets.filter((o) => o.july_value > 0).length;
    const julBillingValue = outlets.reduce((sum, o) => sum + o.july_value, 0);
    const totalBilling6m = outlets.reduce((sum, o) => sum + o.total_value_6m, 0);
    const stopped = outlets.filter((o) => o.billing_bucket === 'Stopped Billing').length;
    const review = outlets.filter((o) => o.assignment_needs_review).length;
    const todayCompleted = recentVisits.filter((v) => isToday(v.check_in_at)).length;
    return {
      total: outlets.length,
      high,
      billedJulOutlets,
      julBillingValue,
      totalBilling6m,
      stopped,
      review,
      todayCompleted,
    };
  }, [outlets, recentVisits]);

  // Chronological timeline (earliest → latest) for today's recorded visits + active draft
  const todayTimeline = useMemo(() => {
    const items: FieldVisit[] = [];
    if (activeDraftVisit && activeDraftVisit.bdm_code === activeBdmCode && isToday(activeDraftVisit.check_in_at)) {
      items.push(activeDraftVisit);
    }
    recentVisits
      .filter((v) => isToday(v.check_in_at))
      .forEach((v) => {
        if (!items.some((x) => x.id === v.id)) items.push(v);
      });
    return items.sort(
      (a, b) => new Date(a.check_in_at).getTime() - new Date(b.check_in_at).getTime(),
    );
  }, [activeDraftVisit, activeBdmCode, recentVisits]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = outlets.filter((o) => {
      if (filter === 'high' && o.priority_tier !== 'High') return false;
      if (
        filter === 'stopped' &&
        o.billing_bucket !== 'Stopped Billing' &&
        o.billing_bucket !== 'Dropped in Jul'
      ) {
        return false;
      }
      if (filter === 'review' && !o.assignment_needs_review && !o.is_possible_duplicate) return false;
      if (typeFilter && o.type !== typeFilter) return false;
      if (q) {
        return (
          o.outlet_name.toLowerCase().includes(q) ||
          o.outlet_code.toLowerCase().includes(q) ||
          o.owner_name.toLowerCase().includes(q) ||
          o.town_normalized.toLowerCase().includes(q)
        );
      }
      return true;
    });

    if (sortBy === 'revenue') {
      return [...list].sort((a, b) => b.total_value_6m - a.total_value_6m);
    }
    if (sortBy === 'last_visit') {
      return [...list].sort((a, b) =>
        (a.last_any_visit_date ?? '').localeCompare(b.last_any_visit_date ?? ''),
      );
    }
    return list;
  }, [outlets, filter, typeFilter, search, sortBy]);

  const outletTypes: OutletType[] = [
    'General Trade',
    'Mobile Specialist',
    'Premium Reseller',
    'Multi-Yard',
  ];

  const todayLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const dailyPct =
    dailyVisitTarget > 0
      ? Math.min(100, Math.round((stats.todayCompleted / dailyVisitTarget) * 100))
      : 0;
  const remainingToday = Math.max(0, dailyVisitTarget - stats.todayCompleted);

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTarget(true);
    try {
      await updateDailyVisitTarget(targetDraft);
      setTargetDialogOpen(false);
      showToast({
        kind: 'success',
        title: 'Daily visit target updated',
        description: `Set to ${targetDraft} completed visits/day for ${activeBdm?.name ?? activeBdmCode}.`,
      });
    } catch (err) {
      showToast({
        kind: 'error',
        title: 'Could not update target',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingTarget(false);
    }
  };

  const jumpToQueueFilter = (nextFilter: QueueFilter) => {
    setFilter(nextFilter);
    queueRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6">
      {/* Personalised Welcome Header + Daily Activity Progress */}
      <FadeInUp>
        <Card className="p-5 sm:p-6">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-medium text-indigo-700">{todayLabel}</span>
                {activeBdm && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span>{activeBdm.territory} territory</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">{activeBdm.bdm_code}</span>
                  </>
                )}
              </div>
              <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900">
                {activeBdm ? `Welcome back, ${activeBdm.name}` : 'BDM Field Workspace'}
              </h1>
              <p className="text-sm text-slate-600 max-w-2xl">
                Prioritised daily outlet queue driven by Feb–Jul 2026 billing trends and verified visit recency.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Link to="/visit/new" className={buttonClasses({ variant: 'primary', size: 'md' })}>
                  <ClipboardList className="w-3.5 h-3.5" />
                  Start Visit
                </Link>
                <Link
                  to={`/outlets?bdm=${encodeURIComponent(activeBdmCode)}`}
                  className={buttonClasses({ variant: 'outline', size: 'md' })}
                >
                  <Store className="w-3.5 h-3.5" />
                  My Outlets
                </Link>
                <Link
                  to={`/actions?bdm=${encodeURIComponent(activeBdmCode)}&status=open`}
                  className={buttonClasses({ variant: 'outline', size: 'md' })}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  Tasks ({openTasks.length})
                </Link>
                <Link
                  to={`/visits?bdm=${encodeURIComponent(activeBdmCode)}`}
                  className={buttonClasses({ variant: 'outline', size: 'md' })}
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  Visit Log
                </Link>
              </div>
            </div>

            {/* Daily Activity Progress Indicator (real completed visits vs configurable target) */}
            <div className="xl:w-80 shrink-0 bg-slate-50/90 border border-slate-200/80 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    <Target className="w-3.5 h-3.5" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-slate-900">Today&apos;s activity</p>
                    <p className="text-[11px] text-slate-500">Completed app visits vs. target</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTargetDraft(dailyVisitTarget);
                    setTargetDialogOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700 hover:underline cursor-pointer whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Target
                </button>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {stats.todayCompleted}
                  <span className="text-sm font-normal text-slate-400"> / {dailyVisitTarget}</span>
                </p>
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    dailyPct >= 100 ? 'text-emerald-700' : 'text-indigo-700'
                  }`}
                >
                  {dailyPct}%
                </span>
              </div>

              <div className="h-2 bg-slate-200/80 rounded-full overflow-hidden">
                <motion.div
                  className={`h-full rounded-full ${dailyPct >= 100 ? 'bg-emerald-600' : 'bg-indigo-600'}`}
                  initial={false}
                  animate={{ width: `${dailyPct}%` }}
                  transition={{ duration: reduced ? 0 : 0.45, ease: EASE_ENTER }}
                />
              </div>

              <p className="text-[11px] text-slate-500 tabular-nums">
                {dailyPct >= 100
                  ? 'Daily target met — extra visits logged below.'
                  : `${remainingToday} more visit${remainingToday === 1 ? '' : 's'} to reach today's target${activeDraftVisit && activeDraftVisit.bdm_code === activeBdmCode ? ' · 1 in progress' : ''}.`}
              </p>
            </div>
          </div>
        </Card>
      </FadeInUp>

      {/* Mobile BDM switcher */}
      <label className="md:hidden flex flex-col gap-1 text-xs font-medium text-slate-600">
        Active BDM profile
        <select
          value={activeBdmCode}
          onChange={(e) => setActiveBdmCode(e.target.value)}
          className="bg-white border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-900"
        >
          {bdms.map((b) => (
            <option key={b.bdm_code} value={b.bdm_code}>
              {b.name} ({b.territory})
            </option>
          ))}
        </select>
      </label>

      {/* Resume active draft visit banner */}
      <AnimatePresence>
        {activeDraftVisit && (
          <motion.div
            initial={reduced ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: EASE_ENTER }}
            className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-indigo-950 flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-700 shrink-0" />
                In-progress visit: {activeDraftVisit.outlet_name} ({activeDraftVisit.outlet_code})
              </p>
              <p className="text-xs text-indigo-800/90 tabular-nums pl-6">
                Checked in {formatDateTime(activeDraftVisit.check_in_at)} · Checklist{' '}
                {activeDraftVisit.checklist_checked ?? 0}/{activeDraftVisit.checklist_total ?? 5}
              </p>
            </div>
            <Link
              to={`/visit/${activeDraftVisit.id}`}
              className={buttonClasses({ variant: 'primary', size: 'md' })}
            >
              Resume & Check Out
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 5-card Clickable KPI Strip — explicitly separating billed outlet count from billing amount */}
      {loading ? (
        <KpiSkeletonGrid />
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
          <FadeInUp delay={0.0}>
            <button
              type="button"
              onClick={() => navigate(`/outlets?bdm=${encodeURIComponent(activeBdmCode)}`)}
              className="group w-full h-full text-left bg-white border border-slate-200/90 hover:border-indigo-300 hover:shadow-sm hover:-translate-y-0.5 rounded-xl p-4 flex flex-col justify-between gap-3 transition-all duration-150 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs font-medium text-slate-500">Assigned outlets</span>
                <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 group-hover:bg-indigo-50 group-hover:text-indigo-700 flex items-center justify-center transition-colors shrink-0">
                  <Store className="w-3.5 h-3.5" />
                </span>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold tracking-tight text-slate-900">
                  <AnimatedNumber value={stats.total} duration={0.6} />
                </p>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums flex items-center justify-between gap-1">
                  <span className="truncate">
                    {stats.review > 0 ? `${stats.review} review flags` : 'Territory confirmed'}
                  </span>
                  <ArrowUpRight className="w-3 h-3 text-slate-300 group-hover:text-indigo-600 shrink-0 transition-colors" />
                </p>
              </div>
            </button>
          </FadeInUp>

          <FadeInUp delay={0.04}>
            <button
              type="button"
              onClick={() => jumpToQueueFilter('high')}
              className="group w-full h-full text-left bg-white border border-slate-200/90 hover:border-red-300 hover:shadow-sm hover:-translate-y-0.5 rounded-xl p-4 flex flex-col justify-between gap-3 transition-all duration-150 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs font-medium text-slate-500">High priority</span>
                <span className="w-7 h-7 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5" />
                </span>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold tracking-tight text-red-700">
                  <AnimatedNumber value={stats.high} duration={0.6} />
                </p>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums flex items-center justify-between gap-1">
                  <span className="truncate">{stats.stopped} stopped after Apr</span>
                  <ArrowUpRight className="w-3 h-3 text-slate-300 group-hover:text-red-600 shrink-0 transition-colors" />
                </p>
              </div>
            </button>
          </FadeInUp>

          <FadeInUp delay={0.08}>
            <button
              type="button"
              onClick={() =>
                navigate(`/outlets?bdm=${encodeURIComponent(activeBdmCode)}&billing=${encodeURIComponent('Billed in Jul')}`)
              }
              className="group w-full h-full text-left bg-white border border-slate-200/90 hover:border-emerald-300 hover:shadow-sm hover:-translate-y-0.5 rounded-xl p-4 flex flex-col justify-between gap-3 transition-all duration-150 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs font-medium text-slate-500">Outlets billed (Jul)</span>
                <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <Users className="w-3.5 h-3.5" />
                </span>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold tracking-tight text-emerald-700">
                  <AnimatedNumber value={stats.billedJulOutlets} duration={0.65} />
                  <span className="text-xs font-sans font-normal text-slate-400 ml-1">outlets</span>
                </p>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums flex items-center justify-between gap-1">
                  <span className="truncate">
                    {stats.total > 0 ? `${Math.round((stats.billedJulOutlets / stats.total) * 100)}% of ${stats.total} assigned` : '—'}
                  </span>
                  <ArrowUpRight className="w-3 h-3 text-slate-300 group-hover:text-emerald-600 shrink-0 transition-colors" />
                </p>
              </div>
            </button>
          </FadeInUp>

          <FadeInUp delay={0.12}>
            <button
              type="button"
              onClick={() => navigate('/management')}
              className="group w-full h-full text-left bg-white border border-slate-200/90 hover:border-indigo-300 hover:shadow-sm hover:-translate-y-0.5 rounded-xl p-4 flex flex-col justify-between gap-3 transition-all duration-150 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs font-medium text-slate-500">Jul billing value</span>
                <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                  <IndianRupee className="w-3.5 h-3.5" />
                </span>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold tracking-tight text-slate-900">
                  <AnimatedNumber value={stats.julBillingValue} format={formatInrCompact} duration={0.7} />
                </p>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums flex items-center justify-between gap-1">
                  <span className="truncate">6m: {formatInrCompact(stats.totalBilling6m)}</span>
                  <ArrowUpRight className="w-3 h-3 text-slate-300 group-hover:text-indigo-600 shrink-0 transition-colors" />
                </p>
              </div>
            </button>
          </FadeInUp>

          <FadeInUp delay={0.16} className="col-span-2 md:col-span-1">
            <button
              type="button"
              onClick={() => navigate(`/visits?bdm=${encodeURIComponent(activeBdmCode)}`)}
              className="group w-full h-full text-left bg-white border border-slate-200/90 hover:border-indigo-300 hover:shadow-sm hover:-translate-y-0.5 rounded-xl p-4 flex flex-col justify-between gap-3 transition-all duration-150 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs font-medium text-slate-500">App visits logged</span>
                <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </span>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold tracking-tight text-indigo-700">
                  <AnimatedNumber value={recentVisits.length} duration={0.6} />
                </p>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums flex items-center justify-between gap-1">
                  <span className="truncate">{stats.todayCompleted} today · {openTasks.length} open tasks</span>
                  <ArrowUpRight className="w-3 h-3 text-slate-300 group-hover:text-indigo-600 shrink-0 transition-colors" />
                </p>
              </div>
            </button>
          </FadeInUp>
        </div>
      )}

      {/* Main two-column layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Outlet Priority Queue */}
        <FadeInUp delay={0.12} className="xl:col-span-8">
          <div ref={queueRef} className="scroll-mt-20">
            <Card className="overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-slate-900">Outlet priority queue</h2>
                      <button
                        type="button"
                        onClick={() => setShowRules((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-indigo-700 transition-colors cursor-pointer"
                        aria-expanded={showRules}
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span>Rules</span>
                        <ChevronDown className={`w-3 h-3 transition-transform ${showRules ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Transparent rule-based ranking with data-grounded discussion points for each outlet.
                    </p>
                  </div>
                  <Link
                    to={`/outlets?bdm=${encodeURIComponent(activeBdmCode)}`}
                    className="text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap"
                  >
                    All {stats.total} outlets →
                  </Link>
                </div>

                {/* Transparent Priority Rules Drawer */}
                <AnimatePresence initial={false}>
                  {showRules && (
                    <motion.div
                      initial={reduced ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: EASE_ENTER }}
                      className="overflow-hidden"
                    >
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3.5 text-xs space-y-2">
                        <p className="font-semibold text-slate-800">
                          Priority tiers: High (≥ 40 pts) · Medium (18–39 pts) · Standard (&lt; 18 pts)
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-slate-600">
                          {PRIORITY_RULES.map((r) => (
                            <div key={r.label} className="flex items-center justify-between gap-2">
                              <span>{r.label}</span>
                              <span className="font-mono font-semibold text-slate-800 tabular-nums shrink-0">
                                {r.pts}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 rounded-lg w-fit">
                    {(
                      [
                        ['all', `All (${stats.total})`],
                        ['high', `High (${stats.high})`],
                        ['stopped', 'Stopped / Dropped'],
                        ['review', 'Review Flags'],
                      ] as const
                    ).map(([key, label]) => {
                      const active = filter === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setFilter(key)}
                          className={`relative px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="bdmQueueTab"
                              transition={reduced ? { duration: 0 } : SPRING_CONTROL}
                              className="absolute inset-0 bg-white rounded-md shadow-xs"
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative z-10">{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="relative flex-1 sm:flex-initial">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search outlet, code, town..."
                        className="w-full sm:w-52 pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:border-indigo-600 focus:outline-none transition-colors"
                      />
                    </div>
                    <select
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-700 hover:border-slate-300 focus:bg-white focus:border-indigo-600 focus:outline-none"
                      aria-label="Filter by outlet type"
                    >
                      <option value="">All types</option>
                      {outletTypes.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as QueueSort)}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-700 hover:border-slate-300 focus:bg-white focus:border-indigo-600 focus:outline-none"
                      aria-label="Sort outlet queue"
                    >
                      <option value="priority">Sort: Priority</option>
                      <option value="revenue">Sort: 6m sales</option>
                      <option value="last_visit">Sort: Oldest visit</option>
                    </select>
                  </div>
                </div>
              </div>

              {error ? (
                <div className="p-8 text-center text-sm text-red-700">{error}</div>
              ) : loading ? (
                <div className="p-4 space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="border border-slate-100 rounded-xl p-4 space-y-2.5">
                      <SkeletonBlock className="h-4 w-56" />
                      <SkeletonBlock className="h-3 w-72 max-w-full" />
                      <SkeletonBlock className="h-10 w-full rounded-lg" />
                    </div>
                  ))}
                </div>
              ) : filtered.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-900">No outlets match your filter</p>
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all');
                      setTypeFilter('');
                      setSearch('');
                      setSortBy('priority');
                    }}
                    className="text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <motion.div
                  key={`${activeBdmCode}-${filter}-${typeFilter}-${sortBy}-${search.trim()}`}
                  initial={reduced ? false : { opacity: 0.45 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.18, ease: EASE_ENTER }}
                  className="p-4 space-y-3 bg-slate-50/40"
                >
                  {filtered.slice(0, 25).map((o) => {
                    const discussionPoints = getRecommendedDiscussionPoints(o);
                    return (
                      <article
                        key={o.outlet_code}
                        className="bg-white border border-slate-200/90 hover:border-indigo-200 hover:shadow-sm rounded-xl p-4 space-y-3 transition-all duration-150"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/outlets/${o.outlet_code}`}
                                className="text-sm font-semibold text-slate-900 hover:text-indigo-700 transition-colors"
                              >
                                {o.outlet_name}
                              </Link>
                              <span className="font-mono text-[11px] text-slate-400">{o.outlet_code}</span>
                              <StatusTag tone={priorityTone(o.priority_tier)}>
                                {o.priority_tier} · {o.priority_score} pts
                              </StatusTag>
                              <StatusTag tone={billingBucketTone(o.billing_bucket)}>
                                {o.billing_bucket}
                              </StatusTag>
                            </div>
                            <p className="text-xs text-slate-500">
                              {o.type} · {o.town_normalized} · Owner: {o.owner_name}
                              {o.assignment_needs_review && (
                                <span className="text-amber-700 font-medium">
                                  {' '}· {assignmentLabel(o.assignment_source)}
                                </span>
                              )}
                              {o.has_shared_gps && (
                                <span className="text-amber-700 font-medium"> · Shared GPS</span>
                              )}
                              {o.is_possible_duplicate && !o.has_shared_gps && (
                                <span className="text-amber-700 font-medium"> · Possible dup</span>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <Link
                              to={`/outlets/${o.outlet_code}`}
                              className={buttonClasses({ variant: 'outline', size: 'sm', className: 'min-h-[36px] sm:min-h-0' })}
                            >
                              Profile
                            </Link>
                            <Link
                              to={`/visit/new?outlet=${encodeURIComponent(o.outlet_code)}`}
                              className={buttonClasses({ variant: 'primary', size: 'sm', className: 'min-h-[36px] sm:min-h-0' })}
                            >
                              Start Visit
                            </Link>
                          </div>
                        </div>

                        {/* Billing & Visit Meta Strip */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-2 border-t border-slate-100">
                          <div>
                            <span className="text-slate-400 block">Last billing month</span>
                            <span className="font-mono font-semibold text-slate-800 tabular-nums">
                              {o.latest_month ? formatMonthShort(o.latest_month) : 'None'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Jul 2026 billed</span>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                o.july_value > 0 ? 'text-emerald-700' : 'text-slate-400'
                              }`}
                            >
                              {o.july_value > 0 ? formatInrCompact(o.july_value) : '₹0'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">6m total value</span>
                            <span className="font-mono font-semibold text-slate-800 tabular-nums">
                              {formatInrCompact(o.total_value_6m)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Last visit</span>
                            <span className="font-mono font-semibold text-slate-800 tabular-nums">
                              {o.last_any_visit_date ? formatDateShort(o.last_any_visit_date) : 'Never'}
                              {o.new_visit_count > 0 && (
                                <span className="ml-1 font-sans text-[10px] font-medium text-indigo-600">(app)</span>
                              )}
                            </span>
                          </div>
                        </div>

                        {/* Priority Reason + Recommended Discussion Points */}
                        <div className="bg-slate-50/80 border border-slate-100 rounded-lg px-3 py-2.5 text-xs space-y-1.5">
                          <p className="text-slate-700">
                            <span className="font-semibold text-slate-900">Why prioritised:</span>{' '}
                            {o.priority_reasons.join(' · ')}
                          </p>
                          <div className="flex items-start gap-2 text-slate-600">
                            <MessageSquareText className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                            <div className="space-y-0.5">
                              <span className="font-medium text-slate-700">Suggested discussion: </span>
                              <span>{discussionPoints.join(' · ')}</span>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}

                  {filtered.length > 25 && (
                    <div className="p-3 text-center text-xs text-slate-500">
                      Showing top 25 of {filtered.length} outlets.{' '}
                      <Link
                        to={`/outlets?bdm=${encodeURIComponent(activeBdmCode)}`}
                        className="text-indigo-700 font-medium hover:underline"
                      >
                        Browse all in directory →
                      </Link>
                    </div>
                  )}
                </motion.div>
              )}
            </Card>
          </div>
        </FadeInUp>

        {/* Right Column: Today's Visit Timeline + Open Tasks + Recent Activity */}
        <div className="xl:col-span-4 space-y-6">
          <FadeInUp delay={0.16}>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-indigo-700" />
                    Today&apos;s visit timeline
                  </CardTitle>
                  <CardDescription>
                    Chronological log of app visits recorded today.
                  </CardDescription>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                  {todayTimeline.length}
                </span>
              </CardHeader>
              <CardContent>
                {todayTimeline.length === 0 ? (
                  <div className="py-7 px-3 text-center space-y-3 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                    <div className="w-10 h-10 mx-auto rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-700">
                      <CalendarClock className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        No visits recorded today yet
                      </p>
                      <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                        Uploaded CSVs contain historical logs only (no fixed daily route plan). Start checking in to build today&apos;s timeline automatically.
                      </p>
                    </div>
                    <Link
                      to="/visit/new"
                      className={buttonClasses({ variant: 'primary', size: 'sm' })}
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      Start first visit
                    </Link>
                  </div>
                ) : (
                  <ol className="relative border-l-2 border-slate-200 ml-2.5 space-y-4">
                    {todayTimeline.map((v) => {
                      const active = v.outcome_status === 'in_progress';
                      return (
                        <li key={v.id} className="ml-4 relative">
                          <span
                            className={`absolute -left-[23px] top-1.5 w-3 h-3 rounded-full ring-4 ring-white ${
                              active ? 'bg-indigo-600' : 'bg-emerald-600'
                            }`}
                          />
                          <div className="bg-slate-50/80 border border-slate-200/70 rounded-lg p-3 space-y-1.5 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <Link
                                to={`/visit/${v.id}`}
                                className="font-semibold text-slate-900 hover:text-indigo-700 leading-snug"
                              >
                                {v.outlet_name}
                              </Link>
                              <StatusTag tone={active ? 'indigo' : 'emerald'}>
                                {active ? 'In progress' : 'Completed'}
                              </StatusTag>
                            </div>
                            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-600 tabular-nums">
                              <span>
                                In: <strong className="font-mono text-slate-800">{formatTimeShort(v.check_in_at)}</strong>
                              </span>
                              <span>
                                Out:{' '}
                                <strong className="font-mono text-slate-800">
                                  {v.check_out_at ? formatTimeShort(v.check_out_at) : '—'}
                                </strong>
                              </span>
                              <span>
                                Duration:{' '}
                                <strong className="font-mono text-slate-800">
                                  {active ? 'Live' : `${v.duration_mins ?? 1} min`}
                                </strong>
                              </span>
                              <span>
                                Checklist:{' '}
                                <strong className="font-mono text-slate-800">
                                  {v.checklist_checked ?? 0}/{v.checklist_total ?? 5}
                                </strong>
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500">
                              {v.purpose} ·{' '}
                              <span
                                className={
                                  v.gps_status === 'captured' ? 'text-emerald-700' : 'text-amber-700'
                                }
                              >
                                {v.gps_status === 'captured'
                                  ? 'GPS supporting evidence'
                                  : v.gps_status === 'denied'
                                  ? 'GPS permission denied'
                                  : 'GPS unavailable'}
                              </span>
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </CardContent>
            </Card>
          </FadeInUp>

          <FadeInUp delay={0.2}>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Open follow-up tasks</CardTitle>
                  <CardDescription>Commitments awaiting action.</CardDescription>
                </div>
                <Link
                  to={`/actions?bdm=${encodeURIComponent(activeBdmCode)}&status=open`}
                  className="text-xs font-medium text-indigo-700 hover:underline"
                >
                  Manage
                </Link>
              </CardHeader>
              <CardContent>
                {openTasks.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    No open tasks for {activeBdm?.name ?? 'this BDM'}. Add follow-ups during check-out.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs">
                    {openTasks.slice(0, 5).map((task) => (
                      <li key={task.id} className="py-2.5 space-y-0.5">
                        <p className="font-medium text-slate-900">{task.description}</p>
                        <p className="text-slate-500">
                          <Link to={`/outlets/${task.outlet_code}`} className="hover:text-indigo-700">
                            {task.outlet_name}
                          </Link>
                          {task.due_date ? ` · Due ${formatDateShort(task.due_date)}` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </FadeInUp>

          {recentVisits.length > 0 && (
            <FadeInUp delay={0.24}>
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Recent app visits</CardTitle>
                    <CardDescription>Separate from historical CSV logs.</CardDescription>
                  </div>
                  <Link
                    to={`/visits?bdm=${encodeURIComponent(activeBdmCode)}`}
                    className="text-xs font-medium text-indigo-700 hover:underline"
                  >
                    View all
                  </Link>
                </CardHeader>
                <CardContent>
                  <ul className="divide-y divide-slate-100 text-xs">
                    {recentVisits.slice(0, 5).map((v) => (
                      <li key={v.id} className="py-2.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            to={`/visit/${v.id}`}
                            className="font-semibold text-slate-900 hover:text-indigo-700 truncate"
                          >
                            {v.outlet_name}
                          </Link>
                          <span className="font-mono text-slate-500 tabular-nums shrink-0">
                            {v.duration_mins ?? 1}m
                          </span>
                        </div>
                        <p className="text-slate-500 tabular-nums">
                          {formatDateTime(v.check_in_at)} · {v.purpose}
                        </p>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </FadeInUp>
          )}
        </div>
      </div>

      {/* Configure Daily Visit Target Dialog */}
      <Dialog
        open={targetDialogOpen}
        onClose={() => setTargetDialogOpen(false)}
        title="Configure daily visit target"
        description={`Saved per BDM in SQLite (${activeBdm?.name ?? activeBdmCode}). Used strictly for your Today's Activity progress indicator.`}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setTargetDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={savingTarget}
              onClick={handleSaveTarget}
            >
              {savingTarget ? 'Saving...' : 'Save target'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveTarget} className="space-y-3 pt-1">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">Visits per day (1–25)</span>
            <input
              type="number"
              min={1}
              max={25}
              value={targetDraft}
              onChange={(e) => setTargetDraft(Math.min(25, Math.max(1, parseInt(e.target.value, 10) || 1)))}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:border-indigo-600 focus:outline-none"
            />
          </label>
          <p className="text-[11px] text-slate-500">
            Note: The imported CSVs have no official daily quota. This setting is configurable for field planning.
          </p>
        </form>
      </Dialog>
    </div>
  );
}
