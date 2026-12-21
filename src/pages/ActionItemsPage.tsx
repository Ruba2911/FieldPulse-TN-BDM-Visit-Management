import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Plus } from 'lucide-react';
import { useBdm } from '../context/BdmContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatDateShort } from '../lib/format.ts';
import {
  AnimatedCheckbox,
  SPRING_CONTROL,
  TableSkeleton,
  useToast,
} from '../components/motion/MotionPrimitives.tsx';
import type { ActionItem, OutletSummary } from '../shared/types.ts';

export function ActionItemsPage() {
  const { bdms, activeBdmCode } = useBdm();
  const { showToast } = useToast();
  const reduced = useReducedMotion();
  const [items, setItems] = useState<ActionItem[]>([]);
  const [outlets, setOutlets] = useState<OutletSummary[]>([]);
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'done'>(() => {
    const s = searchParams.get('status');
    return s === 'all' || s === 'done' || s === 'open' ? s : 'open';
  });
  const [bdmFilter, setBdmFilter] = useState(() => searchParams.get('bdm') ?? '');

  const [newOutlet, setNewOutlet] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newDue, setNewDue] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (bdmFilter) params.set('bdm', bdmFilter);
    apiFetch<{ items: ActionItem[] }>(`/api/action-items?${params.toString()}`)
      .then((res) => setItems(res.items))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [statusFilter, bdmFilter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!activeBdmCode) return;
    apiFetch<{ items: OutletSummary[] }>(`/api/outlets?bdm=${encodeURIComponent(activeBdmCode)}&pageSize=100`)
      .then((res) => {
        setOutlets(res.items);
        if (res.items.length > 0 && !newOutlet) setNewOutlet(res.items[0].outlet_code);
      })
      .catch(() => undefined);
  }, [activeBdmCode, newOutlet]);

  const handleToggle = async (item: ActionItem) => {
    const nextStatus = item.status === 'open' ? 'done' : 'open';
    await apiFetch(`/api/action-items/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    showToast({
      kind: nextStatus === 'done' ? 'success' : 'info',
      title: nextStatus === 'done' ? 'Action item completed' : 'Action item reopened',
    });
    load();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOutlet || newDesc.trim().length < 3 || !activeBdmCode) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/action-items', {
        method: 'POST',
        body: JSON.stringify({
          outlet_code: newOutlet,
          assigned_bdm_code: activeBdmCode,
          description: newDesc.trim(),
          due_date: newDue || null,
        }),
      });
      setNewDesc('');
      setNewDue('');
      showToast({ kind: 'success', title: 'Action item added' });
      load();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Action items</h1>
        <p className="mt-1 text-sm text-slate-600">
          Follow-up commitments agreed with retail outlets during field visits.
        </p>
      </div>

      {/* Add standalone action item */}
      <form onSubmit={handleCreate} className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <label className="md:col-span-3 space-y-1 text-xs font-medium text-slate-600">
          Outlet
          <select
            value={newOutlet}
            onChange={(e) => setNewOutlet(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 text-slate-900"
          >
            {outlets.map((o) => (
              <option key={o.outlet_code} value={o.outlet_code}>
                {o.outlet_name} ({o.outlet_code})
              </option>
            ))}
          </select>
        </label>
        <label className="md:col-span-5 space-y-1 text-xs font-medium text-slate-600">
          Action description
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="e.g. Confirm festival display stand delivery"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none"
          />
        </label>
        <label className="md:col-span-2 space-y-1 text-xs font-medium text-slate-600">
          Due date
          <input
            type="date"
            value={newDue}
            onChange={(e) => setNewDue(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 text-slate-900"
          />
        </label>
        <button
          type="submit"
          disabled={submitting || newDesc.trim().length < 3}
          className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 rounded-md"
        >
          <Plus className="w-3.5 h-3.5" />
          Add task
        </button>
      </form>

      <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
            {(['open', 'done', 'all'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`relative px-3 py-1.5 text-xs font-medium rounded capitalize transition-colors ${
                  statusFilter === s ? 'text-slate-900' : 'text-slate-600'
                }`}
              >
                {statusFilter === s && (
                  <motion.span
                    layoutId="actionStatusTab"
                    transition={reduced ? { duration: 0 } : SPRING_CONTROL}
                    className="absolute inset-0 bg-white rounded shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{s}</span>
              </button>
            ))}
          </div>

          <select
            value={bdmFilter}
            onChange={(e) => setBdmFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700"
            aria-label="Filter action items by BDM"
          >
            <option value="">All BDMs</option>
            {bdms.map((b) => (
              <option key={b.bdm_code} value={b.bdm_code}>
                {b.name} ({b.territory})
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={4} />
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No {statusFilter === 'all' ? '' : statusFilter} action items yet. Create one above or during any outlet check-out.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((a) => (
              <div key={a.id} className="p-4 flex items-start justify-between gap-4 hover:bg-slate-50/60 transition-colors">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5">
                    <AnimatedCheckbox
                      checked={a.status === 'done'}
                      size="sm"
                      variant="success"
                      ariaLabel={a.status === 'done' ? 'Mark open' : 'Mark complete'}
                      onToggle={() => handleToggle(a)}
                    />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <p className={`text-sm font-medium ${a.status === 'done' ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                      {a.description}
                    </p>
                    <p className="text-xs text-slate-500">
                      <Link to={`/outlets/${a.outlet_code}`} className="hover:text-indigo-700 font-medium">
                        {a.outlet_name} ({a.outlet_code})
                      </Link>
                      <span className="mx-1.5 text-slate-300">·</span>
                      {a.assigned_bdm_name}
                      {a.due_date && (
                        <>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="tabular-nums">Due {formatDateShort(a.due_date)}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <span className={`text-xs shrink-0 ${a.status === 'done' ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}`}>
                  {a.status === 'done' ? 'Done' : 'Open'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
