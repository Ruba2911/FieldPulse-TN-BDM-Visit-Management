import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { Bdm, FieldVisit } from '../shared/types.ts';

interface BdmContextValue {
  bdms: Bdm[];
  activeBdmCode: string;
  activeBdm: Bdm | null;
  setActiveBdmCode: (code: string) => void;
  dailyVisitTarget: number;
  updateDailyVisitTarget: (target: number) => Promise<void>;
  activeDraftVisit: FieldVisit | null;
  refreshDraftVisit: () => Promise<void>;
  visitVersion: number;
  notifyVisitChanged: () => void;
  loadingBdms: boolean;
}

const BdmContext = createContext<BdmContextValue | null>(null);
const STORAGE_KEY = 'fieldpulse_active_bdm';

export function BdmProvider({ children }: { children: React.ReactNode }) {
  const [bdms, setBdms] = useState<Bdm[]>([]);
  const [loadingBdms, setLoadingBdms] = useState(true);
  const [activeBdmCode, setActiveBdmCodeState] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) || 'BDM001';
    } catch {
      return 'BDM001';
    }
  });
  const [activeDraftVisit, setActiveDraftVisit] = useState<FieldVisit | null>(null);
  const [visitVersion, setVisitVersion] = useState(0);

  const loadBdms = useCallback(async () => {
    try {
      const res = await apiFetch<{ bdms: Bdm[] }>('/api/bdms');
      setBdms(res.bdms);
      if (res.bdms.length > 0 && !res.bdms.some((b) => b.bdm_code === activeBdmCode)) {
        setActiveBdmCodeState(res.bdms[0].bdm_code);
      }
    } catch {
      // leave empty; UI shows fallback
    } finally {
      setLoadingBdms(false);
    }
  }, [activeBdmCode]);

  useEffect(() => {
    loadBdms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshDraftVisit = useCallback(async () => {
    if (!activeBdmCode) return;
    try {
      const res = await apiFetch<{ visits: FieldVisit[] }>(
        `/api/visits?bdm=${encodeURIComponent(activeBdmCode)}&status=in_progress`,
      );
      setActiveDraftVisit(res.visits[0] ?? null);
    } catch {
      setActiveDraftVisit(null);
    }
  }, [activeBdmCode]);

  useEffect(() => {
    refreshDraftVisit();
  }, [refreshDraftVisit, visitVersion]);

  const notifyVisitChanged = useCallback(() => {
    setVisitVersion((v) => v + 1);
  }, []);

  const setActiveBdmCode = useCallback((code: string) => {
    setActiveBdmCodeState(code);
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateDailyVisitTarget = useCallback(
    async (target: number) => {
      if (!activeBdmCode) return;
      const safe = Math.min(25, Math.max(1, Math.round(target)));
      await apiFetch(`/api/bdms/${encodeURIComponent(activeBdmCode)}/preferences`, {
        method: 'PUT',
        body: JSON.stringify({ daily_visit_target: safe }),
      });
      setBdms((prev) =>
        prev.map((b) =>
          b.bdm_code === activeBdmCode ? { ...b, daily_visit_target: safe } : b,
        ),
      );
    },
    [activeBdmCode],
  );

  const activeBdm = bdms.find((b) => b.bdm_code === activeBdmCode) ?? bdms[0] ?? null;
  const dailyVisitTarget = activeBdm?.daily_visit_target ?? 6;

  return (
    <BdmContext.Provider
      value={{
        bdms,
        activeBdmCode,
        activeBdm,
        setActiveBdmCode,
        dailyVisitTarget,
        updateDailyVisitTarget,
        activeDraftVisit,
        refreshDraftVisit,
        visitVersion,
        notifyVisitChanged,
        loadingBdms,
      }}
    >
      {children}
    </BdmContext.Provider>
  );
}

export function useBdm() {
  const ctx = useContext(BdmContext);
  if (!ctx) throw new Error('useBdm must be used inside BdmProvider');
  return ctx;
}
