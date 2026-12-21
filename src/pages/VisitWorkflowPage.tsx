import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Clock,
  MapPin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useBdm } from '../context/BdmContext.tsx';
import { apiFetch } from '../lib/api.ts';
import {
  assignmentLabel,
  formatDateShort,
  formatDateTime,
  formatDistance,
  formatElapsed,
  formatInrCompact,
  formatMonthShort,
  gpsStatusLabel,
  priorityTextClass,
} from '../lib/format.ts';
import {
  AnimatedCheckbox,
  EASE_ENTER,
  FadeInUp,
  GpsPulseIcon,
  SkeletonBlock,
  SuccessStamp,
  useToast,
} from '../components/motion/MotionPrimitives.tsx';
import { Button } from '../components/ui/button.tsx';
import { Dialog } from '../components/ui/dialog.tsx';
import type {
  FieldVisit,
  GpsStatus,
  OutletDetail,
  OutletSummary,
} from '../shared/types.ts';

const PURPOSES = [
  'Routine visit',
  'Order',
  'Collection',
  'Follow up',
  'Stock check',
  'Complaint',
  'New onboarding',
];

const VISIT_STAGES = [
  { id: 1, label: 'Select outlet' },
  { id: 2, label: 'Check in & GPS' },
  { id: 3, label: 'Checklist' },
  { id: 4, label: 'Notes & actions' },
  { id: 5, label: 'Check out' },
];

interface PendingActionItem {
  key: string;
  description: string;
  due_date: string;
}

interface GpsCaptureResult {
  gps_status: GpsStatus;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_accuracy_m: number | null;
  gps_note: string | null;
}

function captureBrowserGps(): Promise<GpsCaptureResult> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({
        gps_status: 'unavailable',
        gps_lat: null,
        gps_lng: null,
        gps_accuracy_m: null,
        gps_note: 'Browser does not support Geolocation API.',
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          gps_status: 'captured',
          gps_lat: pos.coords.latitude,
          gps_lng: pos.coords.longitude,
          gps_accuracy_m: Math.round(pos.coords.accuracy),
          gps_note: null,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            gps_status: 'denied',
            gps_lat: null,
            gps_lng: null,
            gps_accuracy_m: null,
            gps_note: 'Location permission denied by browser or device.',
          });
        } else {
          resolve({
            gps_status: 'unavailable',
            gps_lat: null,
            gps_lng: null,
            gps_accuracy_m: null,
            gps_note: err.message || 'Location unavailable or timed out.',
          });
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 },
    );
  });
}

/** Animated 5-stage visit progress bar across the complete BDM visit workflow */
function VisitProgressBar({ currentStage }: { currentStage: number }) {
  const reduced = useReducedMotion();
  const pct = Math.min(100, Math.max(0, ((currentStage - 1) / (VISIT_STAGES.length - 1)) * 100));

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="relative">
        {/* Track */}
        <div className="hidden sm:block absolute top-3 left-6 right-6 h-0.5 bg-slate-200" aria-hidden="true" />
        <motion.div
          className="hidden sm:block absolute top-3 left-6 h-0.5 bg-indigo-700 origin-left"
          initial={false}
          animate={{ width: `calc((100% - 3rem) * ${pct / 100})` }}
          transition={{ duration: reduced ? 0 : 0.45, ease: EASE_ENTER }}
          aria-hidden="true"
        />

        <ol className="relative flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
          {VISIT_STAGES.map((stage) => {
            const done = currentStage > stage.id;
            const active = currentStage === stage.id;
            return (
              <li key={stage.id} className="flex sm:flex-col items-center gap-1.5 sm:gap-1 min-w-0">
                <motion.span
                  initial={false}
                  animate={{
                    scale: active && !reduced ? 1.08 : 1,
                    backgroundColor: done || active ? '#4338CA' : '#FFFFFF',
                    borderColor: done || active ? '#4338CA' : '#CBD5E1',
                    color: done || active ? '#FFFFFF' : '#64748B',
                  }}
                  transition={{ duration: reduced ? 0 : 0.25, ease: EASE_ENTER }}
                  className="w-6 h-6 rounded-full border text-[11px] font-mono font-semibold flex items-center justify-center shrink-0"
                >
                  {done ? '✓' : stage.id}
                </motion.span>
                <span
                  className={`text-[11px] whitespace-nowrap transition-colors ${
                    active ? 'font-semibold text-indigo-700' : done ? 'font-medium text-slate-800' : 'text-slate-400'
                  }`}
                >
                  {stage.label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

export function VisitWorkflowPage() {
  const { visitId } = useParams<{ visitId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { activeBdmCode, activeBdm, refreshDraftVisit, notifyVisitChanged } = useBdm();
  const { showToast } = useToast();
  const reduced = useReducedMotion();

  // New-visit selection state
  const [allOutlets, setAllOutlets] = useState<OutletSummary[]>([]);
  const [outletSearch, setOutletSearch] = useState('');
  const [selectedCode, setSelectedCode] = useState<string>(searchParams.get('outlet') ?? '');
  const [outletScope, setOutletScope] = useState<'territory' | 'all'>('territory');
  const [selectedDetail, setSelectedDetail] = useState<OutletDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [purpose, setPurpose] = useState('Routine visit');
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkinError, setCheckinError] = useState<string | null>(null);

  // Active visit state
  const [visit, setVisit] = useState<FieldVisit | null>(null);
  const [loadingVisit, setLoadingVisit] = useState(false);
  const [visitError, setVisitError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [savingDraft, setSavingDraft] = useState(false);
  const [retryingGps, setRetryingGps] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  // Editable form state during visit
  const [salesDiscussion, setSalesDiscussion] = useState('');
  const [issuesNoted, setIssuesNoted] = useState('');
  const [paymentDiscussion, setPaymentDiscussion] = useState('');
  const [nextOrderPlan, setNextOrderPlan] = useState('');
  const [notes, setNotes] = useState('');
  const [checklistState, setChecklistState] = useState<
    { id: number; item_order: number; label_snapshot: string; checked: boolean; remark: string }[]
  >([]);
  const [pendingActions, setPendingActions] = useState<PendingActionItem[]>([]);
  const [newActionText, setNewActionText] = useState('');
  const [newActionDue, setNewActionDue] = useState('');

  const isExistingVisit = Boolean(visitId && visitId !== 'new');

  // Load outlet list when starting a new visit
  useEffect(() => {
    if (isExistingVisit) return;
    let cancelled = false;
    const query =
      outletScope === 'territory' && activeBdmCode
        ? `/api/outlets?bdm=${encodeURIComponent(activeBdmCode)}&sort=priority&pageSize=200`
        : `/api/outlets?sort=priority&pageSize=200`;

    apiFetch<{ items: OutletSummary[] }>(query)
      .then((res) => {
        if (cancelled) return;
        setAllOutlets(res.items);
        if (!selectedCode && !searchParams.get('outlet') && res.items.length > 0) {
          setSelectedCode(res.items[0].outlet_code);
        }
      })
      .catch(() => {
        // handled silently
      });
    return () => {
      cancelled = true;
    };
  }, [isExistingVisit, outletScope, activeBdmCode, searchParams, selectedCode]);

  // Load selected outlet brief
  useEffect(() => {
    const code = isExistingVisit ? visit?.outlet_code : selectedCode;
    if (!code) {
      setSelectedDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    apiFetch<OutletDetail>(`/api/outlets/${encodeURIComponent(code)}`)
      .then((detail) => {
        if (!cancelled) setSelectedDetail(detail);
      })
      .catch(() => {
        if (!cancelled) setSelectedDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isExistingVisit, visit?.outlet_code, selectedCode]);

  // Load existing visit by ID
  const loadVisit = useCallback(async (id: string) => {
    setLoadingVisit(true);
    setVisitError(null);
    try {
      const res = await apiFetch<{ visit: FieldVisit }>(`/api/visits/${id}`);
      const v = res.visit;
      setVisit(v);
      setPurpose(v.purpose);
      setSalesDiscussion(v.sales_discussion);
      setIssuesNoted(v.issues_noted);
      setPaymentDiscussion(v.payment_discussion);
      setNextOrderPlan(v.next_order_plan);
      setNotes(v.notes);
      setChecklistState(
        (v.checklist ?? []).map((c) => ({
          id: c.id,
          item_order: c.item_order,
          label_snapshot: c.label_snapshot,
          checked: c.checked,
          remark: c.remark,
        })),
      );
    } catch (err) {
      setVisitError(err instanceof Error ? err.message : 'Could not load visit.');
    } finally {
      setLoadingVisit(false);
    }
  }, []);

  useEffect(() => {
    if (isExistingVisit && visitId) {
      loadVisit(visitId);
    } else {
      setVisit(null);
    }
  }, [isExistingVisit, visitId, loadVisit]);

  // Live timer for in-progress visit
  useEffect(() => {
    if (!visit || visit.outcome_status !== 'in_progress') return;
    const calc = () => {
      const start = new Date(visit.check_in_at).getTime();
      if (Number.isNaN(start)) return;
      setElapsedSec(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    };
    calc();
    const timer = window.setInterval(calc, 1000);
    return () => window.clearInterval(timer);
  }, [visit]);

  const filteredOutlets = useMemo(() => {
    const q = outletSearch.trim().toLowerCase();
    if (!q) return allOutlets;
    return allOutlets.filter(
      (o) =>
        o.outlet_code.toLowerCase().includes(q) ||
        o.outlet_name.toLowerCase().includes(q) ||
        o.owner_name.toLowerCase().includes(q) ||
        o.town_normalized.toLowerCase().includes(q),
    );
  }, [allOutlets, outletSearch]);

  const handleCheckIn = async (skipGps = false) => {
    if (!selectedCode || !activeBdmCode) return;
    setCheckingIn(true);
    setCheckinError(null);
    try {
      const gps: GpsCaptureResult = skipGps
        ? {
            gps_status: 'unavailable',
            gps_lat: null,
            gps_lng: null,
            gps_accuracy_m: null,
            gps_note: 'BDM checked in without GPS request.',
          }
        : await captureBrowserGps();

      const res = await apiFetch<{ visit: FieldVisit }>('/api/visits/checkin', {
        method: 'POST',
        body: JSON.stringify({
          bdm_code: activeBdmCode,
          outlet_code: selectedCode,
          purpose,
          ...gps,
        }),
      });
      await refreshDraftVisit();
      notifyVisitChanged();
      showToast({
        kind: 'success',
        title: 'Checked in successfully',
        description:
          gps.gps_status === 'captured'
            ? `${res.visit.outlet_name} · GPS captured as supporting evidence.`
            : `${res.visit.outlet_name} · ${gps.gps_status === 'denied' ? 'Location permission denied.' : 'GPS unavailable.'}`,
      });
      navigate(`/visit/${res.visit.id}`);
    } catch (err) {
      setCheckinError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleRetryGps = async () => {
    if (!visit) return;
    setRetryingGps(true);
    try {
      const gps = await captureBrowserGps();
      const res = await apiFetch<{ visit: FieldVisit }>(`/api/visits/${visit.id}`, {
        method: 'PATCH',
        body: JSON.stringify(gps),
      });
      setVisit(res.visit);
      showToast({
        kind: gps.gps_status === 'captured' ? 'success' : 'info',
        title: gps.gps_status === 'captured' ? 'GPS coordinates updated' : 'GPS still unavailable',
        description: gps.gps_note ?? 'Recorded as supporting visit evidence.',
      });
    } finally {
      setRetryingGps(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!visit) return;
    setSavingDraft(true);
    try {
      const res = await apiFetch<{ visit: FieldVisit }>(`/api/visits/${visit.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          purpose,
          sales_discussion: salesDiscussion,
          issues_noted: issuesNoted,
          payment_discussion: paymentDiscussion,
          next_order_plan: nextOrderPlan,
          notes,
          checklist: checklistState.map((c) => ({
            id: c.id,
            checked: c.checked,
            remark: c.remark,
          })),
        }),
      });
      setVisit(res.visit);
      showToast({
        kind: 'success',
        title: 'Draft saved',
        description: 'Your checklist and notes are stored in SQLite.',
      });
    } catch (err) {
      setVisitError(err instanceof Error ? err.message : 'Could not save draft.');
      showToast({ kind: 'error', title: 'Could not save draft' });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleAddActionItem = () => {
    const desc = newActionText.trim();
    if (desc.length < 3) return;
    setPendingActions((prev) => [
      ...prev,
      { key: `${Date.now()}-${Math.random()}`, description: desc, due_date: newActionDue },
    ]);
    setNewActionText('');
    setNewActionDue('');
  };

  const handleCheckOut = async () => {
    if (!visit) return;
    setCheckingOut(true);
    setVisitError(null);
    try {
      const actionsToSave = [...pendingActions];
      if (newActionText.trim().length >= 3) {
        actionsToSave.push({
          key: 'inline-last',
          description: newActionText.trim(),
          due_date: newActionDue,
        });
      }

      const res = await apiFetch<{ visit: FieldVisit }>(`/api/visits/${visit.id}/checkout`, {
        method: 'POST',
        body: JSON.stringify({
          purpose,
          sales_discussion: salesDiscussion,
          issues_noted: issuesNoted,
          payment_discussion: paymentDiscussion,
          next_order_plan: nextOrderPlan,
          notes,
          checklist: checklistState.map((c) => ({
            id: c.id,
            checked: c.checked,
            remark: c.remark,
          })),
          action_items: actionsToSave.map((a) => ({
            description: a.description,
            due_date: a.due_date || null,
          })),
        }),
      });
      setVisit(res.visit);
      setPendingActions([]);
      setNewActionText('');
      setNewActionDue('');
      await refreshDraftVisit();
      notifyVisitChanged();
      showToast({
        kind: 'success',
        title: 'Visit checked out & saved',
        description: `${res.visit.duration_mins ?? 1} mins · Checklist ${res.visit.checklist_checked ?? 0}/${res.visit.checklist_total ?? 5}`,
      });
    } catch (err) {
      setVisitError(err instanceof Error ? err.message : 'Check-out failed.');
      showToast({ kind: 'error', title: 'Check-out failed' });
    } finally {
      setCheckingOut(false);
    }
  };

  const handleCancelDraft = async () => {
    if (!visit) return;
    try {
      await apiFetch(`/api/visits/${visit.id}`, { method: 'DELETE' });
      await refreshDraftVisit();
      notifyVisitChanged();
      showToast({ kind: 'info', title: 'Draft visit discarded' });
      navigate('/');
    } catch (err) {
      setVisitError(err instanceof Error ? err.message : 'Could not discard draft.');
    }
  };

  // --- VIEW 1: NEW VISIT (SELECT OUTLET & CHECK IN) ---
  if (!isExistingVisit) {
    const o = selectedDetail?.outlet;
    const chartData = (selectedDetail?.billing ?? []).map((b) => ({
      label: formatMonthShort(b.month),
      valueLakhs: Math.round((b.value / 1e5) * 10) / 10,
      units: b.units,
    }));
    const newStage = checkingIn || selectedCode ? 2 : 1;

    return (
      <div className="space-y-6 pb-24 lg:pb-0">
        <FadeInUp className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Start a field visit</h1>
            <p className="mt-1 text-sm text-slate-600">
              Choose an outlet, review its sales brief, and check in to start your live visit timer.
            </p>
          </div>
          {activeBdm && (
            <p className="text-xs text-slate-500">
              Logging as <span className="font-semibold text-slate-800">{activeBdm.name}</span> ({activeBdm.territory})
            </p>
          )}
        </FadeInUp>

        <VisitProgressBar currentStage={newStage} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Outlet picker */}
          <FadeInUp delay={0.05} className="lg:col-span-5 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">Choose outlet</h2>
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                  {(['territory', 'all'] as const).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      onClick={() => setOutletScope(scope)}
                      className={`relative px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                        outletScope === scope ? 'text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      {outletScope === scope && (
                        <motion.span
                          layoutId="outletScopeTab"
                          transition={reduced ? { duration: 0 } : { duration: 0.2, ease: EASE_ENTER }}
                          className="absolute inset-0 bg-white rounded shadow-xs"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">
                        {scope === 'territory' ? 'My territory' : 'All outlets'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={outletSearch}
                  onChange={(e) => setOutletSearch(e.target.value)}
                  placeholder="Search by name, code, owner, town..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div className="max-h-[440px] overflow-y-auto divide-y divide-slate-100">
              {filteredOutlets.slice(0, 60).map((item) => {
                const active = item.outlet_code === selectedCode;
                return (
                  <button
                    key={item.outlet_code}
                    type="button"
                    onClick={() => setSelectedCode(item.outlet_code)}
                    className={`w-full text-left px-4 py-3 transition-colors duration-150 cursor-pointer ${
                      active ? 'bg-indigo-50/90' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 truncate">{item.outlet_name}</span>
                      <span className={`text-xs shrink-0 ${priorityTextClass(item.priority_tier)}`}>
                        {item.priority_tier}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      <span className="font-mono">{item.outlet_code}</span> · {item.type} · {item.town_normalized}
                    </p>
                  </button>
                );
              })}
              {filteredOutlets.length === 0 && (
                <p className="p-6 text-center text-xs text-slate-500">No outlets found.</p>
              )}
            </div>
          </FadeInUp>

          {/* Right: Outlet Brief + Check-In Form */}
          <FadeInUp delay={0.1} className="lg:col-span-7 bg-white border border-slate-200/90 rounded-xl p-5 space-y-5">
            {loadingDetail ? (
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <SkeletonBlock className="h-6 w-56" />
                  <SkeletonBlock className="h-3.5 w-72" />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <SkeletonBlock className="h-16 w-full rounded-md" />
                  <SkeletonBlock className="h-16 w-full rounded-md" />
                  <SkeletonBlock className="h-16 w-full rounded-md" />
                </div>
                <SkeletonBlock className="h-36 w-full rounded-md" />
              </div>
            ) : !o ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Select an outlet from the list to inspect its billing history and start your check-in.
              </div>
            ) : (
              <motion.div
                key={o.outlet_code}
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: EASE_ENTER }}
                className="space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold text-slate-900">{o.outlet_name}</h2>
                    <p className="text-xs text-slate-600">
                      <span className="font-mono">{o.outlet_code}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      {o.type}
                      <span className="mx-1.5 text-slate-300">·</span>
                      {o.town_normalized}
                      <span className="mx-1.5 text-slate-300">·</span>
                      Owner: {o.owner_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      Credit terms: {o.credit_days !== null ? (o.credit_days === 0 ? 'COD (0 days)' : `${o.credit_days} days`) : 'Not recorded'}
                      <span className="mx-1.5 text-slate-300">·</span>
                      Assignment: {assignmentLabel(o.assignment_source)}
                    </p>
                  </div>
                  <span className={`text-xs shrink-0 ${priorityTextClass(o.priority_tier)}`}>
                    {o.priority_tier} priority
                  </span>
                </div>

                {(o.has_shared_gps || o.is_possible_duplicate || o.assignment_needs_review || o.latitude === null) && (
                  <div className="bg-amber-50 border border-amber-200 rounded-md p-3 text-xs text-amber-900 space-y-1">
                    {o.has_shared_gps && (
                      <p>
                        <strong>Shared GPS location:</strong> Another outlet shares exact coordinates ({o.duplicate_group_codes.join(', ')}). GPS check-in is supporting evidence only — confirm store signage/owner directly.
                      </p>
                    )}
                    {!o.has_shared_gps && o.is_possible_duplicate && (
                      <p><strong>Possible duplicate / branch:</strong> {o.duplicate_notes}</p>
                    )}
                    {o.assignment_needs_review && (
                      <p><strong>Assignment needs review:</strong> {assignmentLabel(o.assignment_source)}.</p>
                    )}
                    {o.latitude === null && (
                      <p><strong>No stored GPS coordinates:</strong> Distance to outlet cannot be calculated, but you can still check in.</p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-slate-50 rounded-md p-3">
                    <p className="text-slate-500">6-month sales</p>
                    <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                      {formatInrCompact(o.total_value_6m)}
                    </p>
                    <p className="text-slate-500 tabular-nums">{o.total_units_6m} units</p>
                  </div>
                  <div className="bg-slate-50 rounded-md p-3">
                    <p className="text-slate-500">Latest month (Jul 2026)</p>
                    <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                      {o.july_value > 0 ? formatInrCompact(o.july_value) : '₹0'}
                    </p>
                    <p className="text-slate-500">{o.billing_bucket}</p>
                  </div>
                  <div className="bg-slate-50 rounded-md p-3">
                    <p className="text-slate-500">Last visit & remark</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {o.last_any_visit_date ? formatDateShort(o.last_any_visit_date) : 'Never visited'}
                    </p>
                    <p className="text-slate-500 truncate">{o.last_hist_visit_remark ?? 'No remark logged'}</p>
                  </div>
                </div>

                {chartData.length > 0 && (
                  <div className="h-36 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} unit="L" />
                        <Tooltip
                          formatter={(val: unknown) => [`₹${val} L`, 'Billing']}
                          contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                        />
                        <Bar
                          dataKey="valueLakhs"
                          fill="#4338CA"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={!reduced}
                          animationDuration={550}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-4 space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-700">Visit purpose</p>
                    <div className="flex flex-wrap gap-2">
                      {PURPOSES.map((p) => (
                        <motion.button
                          key={p}
                          type="button"
                          whileTap={reduced ? undefined : { scale: 0.96 }}
                          onClick={() => setPurpose(p)}
                          className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors ${
                            purpose === p
                              ? 'bg-indigo-700 text-white border-indigo-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {p}
                        </motion.button>
                      ))}
                    </div>
                  </div>

                  {checkinError && (
                    <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5">
                      {checkinError}
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <motion.button
                      type="button"
                      disabled={checkingIn}
                      whileHover={reduced || checkingIn ? undefined : { y: -1 }}
                      whileTap={reduced || checkingIn ? undefined : { scale: 0.98 }}
                      onClick={() => handleCheckIn(false)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-80 rounded-md transition-colors shadow-xs"
                    >
                      {checkingIn ? (
                        <GpsPulseIcon className="w-4 h-4 text-white" />
                      ) : (
                        <MapPin className="w-4 h-4" />
                      )}
                      {checkingIn ? 'Capturing GPS location...' : 'Check In Now (with GPS)'}
                    </motion.button>
                    <motion.button
                      type="button"
                      disabled={checkingIn}
                      whileTap={reduced ? undefined : { scale: 0.98 }}
                      onClick={() => handleCheckIn(true)}
                      className="px-4 py-3 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md transition-colors"
                    >
                      Check in without GPS
                    </motion.button>
                  </div>
                  <p className="text-xs text-slate-500">
                    GPS is recorded strictly as supporting visit evidence. If location permission is denied or unavailable, your visit can still be saved honestly.
                  </p>
                </div>
              </motion.div>
            )}
          </FadeInUp>
        </div>

        {/* Mobile one-handed sticky Check-In bar */}
        {o && (
          <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-slate-200 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(15,23,42,0.06)]">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={checkingIn}
                onClick={() => handleCheckIn(false)}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-75 rounded-lg shadow-xs active:scale-[0.98] transition-all"
              >
                {checkingIn ? (
                  <GpsPulseIcon className="w-4 h-4 text-white" />
                ) : (
                  <MapPin className="w-4 h-4" />
                )}
                <span className="truncate">{checkingIn ? 'Capturing GPS...' : 'Check In Now'}</span>
              </button>
              <button
                type="button"
                disabled={checkingIn}
                onClick={() => handleCheckIn(true)}
                className="min-h-[44px] px-3 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0 active:scale-[0.98] transition-all"
              >
                No GPS
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- VIEW 2: LOADING / ERROR FOR EXISTING VISIT ---
  if (loadingVisit) {
    return (
      <div className="space-y-6">
        <SkeletonBlock className="h-14 w-full rounded-lg" />
        <SkeletonBlock className="h-24 w-full rounded-lg" />
        <SkeletonBlock className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  if (visitError && !visit) {
    return (
      <div className="bg-white border border-slate-200/90 rounded-xl p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-red-700">{visitError}</p>
        <Link to="/visit/new" className="inline-block px-4 py-2 text-xs font-semibold bg-indigo-700 text-white rounded-md">
          Start a new visit
        </Link>
      </div>
    );
  }

  if (!visit) return null;

  const gpsInfo = gpsStatusLabel(visit.gps_status);
  const completedCount = checklistState.filter((c) => c.checked).length;
  const checklistPct = checklistState.length > 0 ? Math.round((completedCount / checklistState.length) * 100) : 0;

  // --- VIEW 3: COMPLETED VISIT RECEIPT ---
  if (visit.outcome_status === 'completed') {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <VisitProgressBar currentStage={5} />

        <FadeInUp className="bg-white border border-slate-200/90 rounded-xl p-6 space-y-5 shadow-xs">
          <div className="flex items-center gap-4">
            <SuccessStamp size={48} />
            <div>
              <h1 className="text-xl font-bold text-slate-900">Visit saved successfully</h1>
              <p className="mt-0.5 text-sm text-slate-600">
                {visit.outlet_name} ({visit.outlet_code}) · {visit.outlet_type} · {visit.town_normalized}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-y border-slate-100 py-4">
            <div>
              <p className="text-slate-500">Check-in</p>
              <p className="mt-1 font-mono font-medium text-slate-900">{formatDateTime(visit.check_in_at)}</p>
            </div>
            <div>
              <p className="text-slate-500">Check-out</p>
              <p className="mt-1 font-mono font-medium text-slate-900">{formatDateTime(visit.check_out_at)}</p>
            </div>
            <div>
              <p className="text-slate-500">Duration</p>
              <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">{visit.duration_mins ?? 1} mins</p>
            </div>
            <div>
              <p className="text-slate-500">Checklist</p>
              <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                {visit.checklist_checked ?? 0}/{visit.checklist_total ?? 5}
              </p>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <p className="font-semibold text-slate-700">GPS evidence status</p>
            <p className={gpsInfo.colorClass}>
              {gpsInfo.label}
              {visit.gps_accuracy_m !== null ? ` · ±${visit.gps_accuracy_m}m accuracy` : ''}
              {visit.distance_to_outlet_m !== null ? ` · ${formatDistance(visit.distance_to_outlet_m)} from stored coordinates` : ''}
            </p>
            {visit.gps_note && <p className="text-slate-500">{visit.gps_note}</p>}
          </div>

          {(visit.checklist ?? []).length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Checklist summary ({visit.outlet_type})</p>
              <ul className="divide-y divide-slate-100 border border-slate-100 rounded-md">
                {(visit.checklist ?? []).map((c) => (
                  <li key={c.id} className="px-3 py-2 text-xs flex items-start justify-between gap-3">
                    <div>
                      <span className={c.checked ? 'text-slate-900 font-medium' : 'text-slate-500'}>
                        {c.item_order}. {c.label_snapshot}
                      </span>
                      {c.remark && <p className="text-slate-500 mt-0.5">{c.remark}</p>}
                    </div>
                    <span className={c.checked ? 'text-emerald-700 font-semibold shrink-0' : 'text-slate-400 shrink-0'}>
                      {c.checked ? 'Done' : 'Skipped'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(visit.sales_discussion || visit.issues_noted || visit.payment_discussion || visit.next_order_plan || visit.notes) && (
            <div className="space-y-2 text-xs">
              <p className="font-semibold text-slate-700">Discussion notes</p>
              <div className="bg-slate-50 rounded-md p-3 space-y-1.5 text-slate-700">
                {visit.sales_discussion && <p><strong>Sales:</strong> {visit.sales_discussion}</p>}
                {visit.issues_noted && <p><strong>Issues:</strong> {visit.issues_noted}</p>}
                {visit.payment_discussion && <p><strong>Payment/credit:</strong> {visit.payment_discussion}</p>}
                {visit.next_order_plan && <p><strong>Next order:</strong> {visit.next_order_plan}</p>}
                {visit.notes && <p><strong>General notes:</strong> {visit.notes}</p>}
              </div>
            </div>
          )}

          {(visit.action_items ?? []).length > 0 && (
            <div className="space-y-2 text-xs">
              <p className="font-semibold text-slate-700">Follow-up action items created</p>
              <ul className="space-y-1">
                {(visit.action_items ?? []).map((a) => (
                  <li key={a.id} className="text-slate-700">
                    • {a.description} {a.due_date ? `(due ${formatDateShort(a.due_date)})` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              to="/"
              className="px-4 py-2.5 text-xs font-semibold bg-indigo-700 text-white hover:bg-indigo-800 rounded-md transition-colors"
            >
              Back to BDM Dashboard
            </Link>
            <Link
              to="/visit/new"
              className="px-4 py-2.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md transition-colors"
            >
              Start another visit
            </Link>
            <Link
              to={`/outlets/${visit.outlet_code}`}
              className="px-4 py-2.5 text-xs font-medium text-indigo-700 hover:underline"
            >
              Open outlet page
            </Link>
          </div>
        </FadeInUp>
      </div>
    );
  }

  // --- VIEW 4: ACTIVE IN-PROGRESS VISIT ---
  const hasNotes = Boolean(
    salesDiscussion.trim() || issuesNoted.trim() || paymentDiscussion.trim() || nextOrderPlan.trim() || notes.trim(),
  );
  const activeStage = hasNotes || pendingActions.length > 0 ? 4 : completedCount === checklistState.length && checklistState.length > 0 ? 4 : 3;

  return (
    <div className="space-y-6 pb-24 lg:pb-0">
      <VisitProgressBar currentStage={activeStage} />

      {/* Header + live elapsed timer */}
      <FadeInUp className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-indigo-700">Active field visit · {visit.purpose}</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {visit.outlet_name}
          </h1>
          <p className="text-xs text-slate-600">
            <span className="font-mono">{visit.outlet_code}</span>
            <span className="mx-1.5 text-slate-300">·</span>
            {visit.outlet_type}
            <span className="mx-1.5 text-slate-300">·</span>
            {visit.town_normalized}
            <span className="mx-1.5 text-slate-300">·</span>
            Checked in {formatDateTime(visit.check_in_at)}
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <p className="text-xs text-slate-500 flex items-center justify-end gap-1">
              <Clock className="w-3.5 h-3.5" />
              Elapsed time
            </p>
            <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {formatElapsed(elapsedSec)}
            </p>
          </div>
        </div>
      </FadeInUp>

      {/* GPS Supporting Evidence Bar */}
      <FadeInUp delay={0.04} className="bg-white border border-slate-200/90 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 text-xs">
          <p className={`font-semibold flex items-center gap-2 ${gpsInfo.colorClass}`}>
            {retryingGps && <GpsPulseIcon className="w-3.5 h-3.5 text-indigo-700" />}
            <span>{retryingGps ? 'Capturing GPS location...' : gpsInfo.label}</span>
          </p>
          <p className="text-slate-600 tabular-nums">
            {visit.gps_status === 'captured' && visit.gps_lat !== null && visit.gps_lng !== null ? (
              <>
                {visit.gps_lat.toFixed(5)}, {visit.gps_lng.toFixed(5)}
                {visit.gps_accuracy_m !== null ? ` · ±${visit.gps_accuracy_m}m accuracy` : ''}
                {visit.distance_to_outlet_m !== null ? ` · ${formatDistance(visit.distance_to_outlet_m)} from stored outlet coordinates` : ' · Outlet has no stored coordinates'}
              </>
            ) : (
              visit.gps_note ?? 'Location not captured.'
            )}
          </p>
          <p className="text-slate-500">
            {visit.has_shared_gps
              ? 'Warning: this outlet shares GPS coordinates with another outlet. GPS cannot confirm which specific shop was visited.'
              : 'Supporting evidence only — management reviews GPS alongside duration, checklist, and discussion notes.'}
          </p>
        </div>
        {visit.gps_status !== 'captured' && (
          <motion.button
            type="button"
            disabled={retryingGps}
            whileTap={reduced ? undefined : { scale: 0.97 }}
            onClick={handleRetryGps}
            className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0 transition-colors"
          >
            {retryingGps && <GpsPulseIcon className="w-3.5 h-3.5 text-indigo-700" />}
            {retryingGps ? 'Requesting GPS...' : 'Retry GPS capture'}
          </motion.button>
        )}
      </FadeInUp>

      {visitError && (
        <div className="bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-700">{visitError}</div>
      )}

      {/* Checklist Section (max 5 items from outlet type) */}
      <FadeInUp delay={0.08} className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-4">
        <div className="space-y-3 border-b border-slate-100 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {visit.outlet_type} checklist
              </h2>
              <p className="text-xs text-slate-500">
                Configured for this outlet type (maximum 5 items). Check off each discussion completed.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
              {completedCount} of {checklistState.length} completed
            </span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <motion.div
              className={`h-full rounded-full ${completedCount === checklistState.length && checklistState.length > 0 ? 'bg-emerald-600' : 'bg-indigo-700'}`}
              initial={false}
              animate={{ width: `${checklistPct}%` }}
              transition={{ duration: reduced ? 0 : 0.3, ease: EASE_ENTER }}
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {checklistState.map((item, idx) => (
            <div key={item.id} className="py-3.5 space-y-2">
              <div className="flex items-start gap-3">
                <div className="mt-0.5">
                  <AnimatedCheckbox
                    checked={item.checked}
                    ariaLabel={`Mark "${item.label_snapshot}" complete`}
                    onToggle={() =>
                      setChecklistState((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, checked: !c.checked } : c)),
                      )
                    }
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setChecklistState((prev) =>
                      prev.map((c, i) => (i === idx ? { ...c, checked: !c.checked } : c)),
                    )
                  }
                  className={`text-left text-sm font-medium transition-colors ${
                    item.checked ? 'text-slate-900' : 'text-slate-700'
                  }`}
                >
                  {item.item_order}. {item.label_snapshot}
                </button>
              </div>
              <div className="pl-9">
                <input
                  type="text"
                  value={item.remark}
                  onChange={(e) =>
                    setChecklistState((prev) =>
                      prev.map((c, i) => (i === idx ? { ...c, remark: e.target.value } : c)),
                    )
                  }
                  placeholder="Optional remark for this item..."
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none transition-colors"
                />
              </div>
            </div>
          ))}
        </div>
      </FadeInUp>

      {/* Structured Discussion Notes */}
      <FadeInUp delay={0.12} className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-900">Discussion notes</h2>
          <p className="text-xs text-slate-500">
            Note: Invoice-level pending payment dues are not in the imported CSVs. Record verbal payment discussions here.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Previous month sales discussion</span>
            <textarea
              rows={3}
              value={salesDiscussion}
              onChange={(e) => setSalesDiscussion(e.target.value)}
              placeholder="e.g. Retailer sold through 14 units last month, slow demand on entry model..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none transition-colors"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Issues / objections affecting sales</span>
            <textarea
              rows={3}
              value={issuesNoted}
              onChange={(e) => setIssuesNoted(e.target.value)}
              placeholder="e.g. Asking for better margin, display shelf repair needed..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none transition-colors"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Payment & credit terms discussion</span>
            <textarea
              rows={3}
              value={paymentDiscussion}
              onChange={(e) => setPaymentDiscussion(e.target.value)}
              placeholder="e.g. Confirmed 30-day cycle, promised cheque clearance Friday..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none transition-colors"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Next order plan</span>
            <textarea
              rows={3}
              value={nextOrderPlan}
              onChange={(e) => setNextOrderPlan(e.target.value)}
              placeholder="e.g. Expected order of 10 units next Tuesday..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none transition-colors"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-700">General visit remarks</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Any extra context (owner availability, shop renovation, competitor notes)..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none transition-colors"
          />
        </label>
      </FadeInUp>

      {/* Action Items */}
      <FadeInUp delay={0.16} className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-900">Follow-up action items</h2>
          <p className="text-xs text-slate-500">Add tasks agreed with the outlet owner to track after this visit.</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newActionText}
            onChange={(e) => setNewActionText(e.target.value)}
            placeholder="e.g. Send revised scheme sheet on WhatsApp"
            className="flex-1 px-3 py-2.5 text-sm border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none transition-colors"
          />
          <input
            type="date"
            value={newActionDue}
            onChange={(e) => setNewActionDue(e.target.value)}
            className="px-3 py-2.5 text-sm border border-slate-200 rounded-md bg-slate-50 text-slate-700"
            aria-label="Action item due date"
          />
          <motion.button
            type="button"
            whileTap={reduced ? undefined : { scale: 0.97 }}
            onClick={handleAddActionItem}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-800 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add item
          </motion.button>
        </div>

        <AnimatePresence initial={false}>
          {pendingActions.length > 0 && (
            <motion.ul
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              className="divide-y divide-slate-100 border border-slate-100 rounded-md overflow-hidden"
            >
              {pendingActions.map((item) => (
                <motion.li
                  key={item.key}
                  layout
                  initial={reduced ? false : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: EASE_ENTER }}
                  className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-medium text-slate-900">{item.description}</span>
                    {item.due_date && (
                      <span className="ml-2 text-slate-500 tabular-nums">Due {formatDateShort(item.due_date)}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingActions((prev) => prev.filter((x) => x.key !== item.key))}
                    className="p-1 text-slate-400 hover:text-red-700 transition-colors"
                    aria-label="Remove action item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </motion.li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </FadeInUp>

      {/* Bottom Save & Check-out Controls */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div>
          <button
            type="button"
            onClick={() => setConfirmCancel(true)}
            className="px-3 py-2 text-xs font-medium text-slate-500 hover:text-red-700 transition-colors cursor-pointer"
          >
            Discard draft
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <Button
            variant="outline"
            size="lg"
            disabled={savingDraft || checkingOut}
            onClick={handleSaveDraft}
          >
            {savingDraft ? 'Saving...' : 'Save draft'}
          </Button>
          <Button
            variant="success"
            size="lg"
            disabled={checkingOut}
            onClick={handleCheckOut}
          >
            {checkingOut ? 'Saving & checking out...' : 'Check Out & Save Visit'}
          </Button>
        </div>
      </div>

      <Dialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="Discard draft visit?"
        description={`This will permanently remove your in-progress check-in at ${visit.outlet_name} (${visit.outlet_code}). Saved historical logs will not be affected.`}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmCancel(false)}>
              Keep working
            </Button>
            <Button variant="destructive" size="sm" onClick={handleCancelDraft}>
              Yes, discard draft
            </Button>
          </>
        }
      />

      {/* Mobile one-handed sticky Save & Check-Out bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-slate-200 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(15,23,42,0.06)]">
        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="lg"
            className="min-h-[44px] shrink-0"
            disabled={savingDraft || checkingOut}
            onClick={handleSaveDraft}
          >
            {savingDraft ? 'Saving...' : 'Save'}
          </Button>
          <Button
            variant="success"
            size="lg"
            className="min-h-[44px] flex-1"
            disabled={checkingOut}
            onClick={handleCheckOut}
          >
            {checkingOut ? 'Checking out...' : 'Check Out & Save'}
          </Button>
        </div>
      </div>
    </div>
  );
}
