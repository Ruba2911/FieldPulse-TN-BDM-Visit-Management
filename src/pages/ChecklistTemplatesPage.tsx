import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Plus, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { EASE_ENTER, SPRING_CONTROL, useToast } from '../components/motion/MotionPrimitives.tsx';
import type { ChecklistTemplateItem, OutletType } from '../shared/types.ts';

interface EditableItem {
  key: string;
  label: string;
  helper_text: string;
}

const OUTLET_TYPES: OutletType[] = [
  'General Trade',
  'Mobile Specialist',
  'Premium Reseller',
  'Multi-Yard',
];

export function ChecklistTemplatesPage() {
  const [selectedType, setSelectedType] = useState<OutletType>('General Trade');
  const [allItems, setAllItems] = useState<ChecklistTemplateItem[]>([]);
  const [draft, setDraft] = useState<EditableItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const { showToast } = useToast();
  const reduced = useReducedMotion();

  const loadAll = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: ChecklistTemplateItem[] }>('/api/checklists');
      setAllItems(res.items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const filtered = allItems
      .filter((i) => i.outlet_type === selectedType)
      .sort((a, b) => a.item_order - b.item_order)
      .map((i) => ({
        key: `${i.id}`,
        label: i.label,
        helper_text: i.helper_text ?? '',
      }));
    setDraft(filtered);
    setMessage(null);
  }, [selectedType, allItems]);

  const handleAdd = () => {
    if (draft.length >= 5) return;
    setDraft((prev) => [...prev, { key: `new-${Date.now()}`, label: '', helper_text: '' }]);
  };

  const handleSave = async () => {
    const cleaned = draft.map((d) => ({
      label: d.label.trim(),
      helper_text: d.helper_text.trim() || null,
    }));
    if (cleaned.length === 0) {
      setMessage({ type: 'err', text: 'Keep at least 1 checklist item.' });
      return;
    }
    if (cleaned.some((c) => c.label.length < 3)) {
      setMessage({ type: 'err', text: 'Each checklist item needs at least 3 characters.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await apiFetch(`/api/checklists/${encodeURIComponent(selectedType)}`, {
        method: 'PUT',
        body: JSON.stringify({ items: cleaned }),
      });
      await loadAll();
      setMessage({ type: 'ok', text: `Saved ${selectedType} checklist (${cleaned.length} items). Future visits will use this template.` });
      showToast({
        kind: 'success',
        title: `${selectedType} template saved`,
        description: `${cleaned.length} checklist items active for future visits.`,
      });
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
      showToast({ kind: 'error', title: 'Could not save template' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Checklist templates</h1>
        <p className="mt-1 text-sm text-slate-600">
          Configure separate visit checklists for all four actual outlet types. Each template is strictly capped at <strong>5 items maximum</strong> so BDMs stay fast in the field.
        </p>
      </div>

      <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-1 bg-slate-50/40">
          {OUTLET_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSelectedType(t)}
              className={`relative px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                selectedType === t ? 'text-white' : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {selectedType === t && (
                <motion.span
                  layoutId="checklistTypeTab"
                  transition={reduced ? { duration: 0 } : SPRING_CONTROL}
                  className="absolute inset-0 bg-indigo-700 rounded-md"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{t}</span>
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{selectedType} checklist</h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {draft.length} of 5 items configured · Changes apply to newly started visits (past visit snapshots stay unchanged).
              </p>
            </div>
            <button
              type="button"
              disabled={draft.length >= 5}
              onClick={handleAdd}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap w-fit"
            >
              <Plus className="w-3.5 h-3.5" />
              Add item ({draft.length}/5)
            </button>
          </div>

          {message && (
            <div
              className={`rounded-md px-3 py-2 text-xs border ${
                message.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {message.text}
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-xs text-slate-500">Loading templates...</div>
          ) : (
            <AnimatePresence initial={false}>
              <div className="space-y-3">
                {draft.map((item, idx) => (
                  <motion.div
                    key={item.key}
                    layout
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_ENTER }}
                    className="border border-slate-200 rounded-md p-3.5 space-y-2"
                  >
                    <div className="flex items-start gap-3">
                      <span className="font-mono text-xs font-semibold text-slate-500 pt-2 w-5 shrink-0">
                        {idx + 1}.
                      </span>
                      <div className="flex-1 space-y-2">
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) =>
                            setDraft((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)),
                            )
                          }
                          placeholder="Checklist item prompt..."
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none transition-colors"
                        />
                        <input
                          type="text"
                          value={item.helper_text}
                          onChange={(e) =>
                            setDraft((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, helper_text: e.target.value } : x)),
                            )
                          }
                          placeholder="Optional short guidance note for BDMs..."
                          className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:border-indigo-700 focus:outline-none transition-colors"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={draft.length <= 1}
                        onClick={() => setDraft((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 text-slate-400 hover:text-red-700 disabled:opacity-30 transition-colors"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </div>
            </AnimatePresence>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 rounded-md"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : `Save ${selectedType} template`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
