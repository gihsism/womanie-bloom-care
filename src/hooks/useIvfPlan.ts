import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { emitHealthDataChange, onHealthDataChange } from '@/lib/data-events';
import { EMPTY_IVF_PLAN, IVF_PLAN_LOCAL_KEY, parseIvfPlan, type IvfPlan } from '@/lib/ivfJourney';
import { savePlanMerged } from '@/lib/planSave';

// Her IVF treatment dates (src/lib/ivfJourney.ts), saved to her account
// (ivf_plans, migration 022) with a device copy in localStorage. Before
// the migration is applied the dates simply stay on this device, and the
// trigger-shot phone reminder cannot be sent (the app says so).
//
// Saves are a merge on the server (POST /api/me/plan, QA 2026-12-22): the
// hook sends the plan as it last saw it in her account (`base`) with the
// new one, so a date or trigger time saved in another tab or device stays.
// A stale tab never moves a newer trigger time: the server keeps the
// stored one, the hook shows it and returns 'conflict' so the card can say
// so.

export type IvfSaveState = 'idle' | 'saving' | 'saved' | 'device' | 'conflict';

function readLocal(userId: string): IvfPlan | null {
  try {
    const raw = localStorage.getItem(IVF_PLAN_LOCAL_KEY(userId));
    return raw ? parseIvfPlan(raw) : null;
  } catch { return null; }
}

export function useIvfPlan() {
  const { user } = useAuth();
  const userId = user?.id;
  const [plan, setPlan] = useState<IvfPlan>(EMPTY_IVF_PLAN);
  const [loaded, setLoaded] = useState(false);
  const [serverOk, setServerOk] = useState(true);
  const [saveState, setSaveState] = useState<IvfSaveState>('idle');
  // The plan as last seen in her account (null = no row seen, or not read yet).
  const baseRef = useRef<IvfPlan | null>(null);
  const saveSeq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const local = readLocal(userId);
    if (local) setPlan(local);
    const { data, error } = await db.from('ivf_plans').select('plan').eq('user_id', userId).maybeSingle();
    if (error) { setServerOk(false); setLoaded(true); return; }
    setServerOk(true);
    const row = data as { plan: unknown } | null;
    if (row) {
      const p = parseIvfPlan(row.plan);
      baseRef.current = p;
      setPlan(p);
      try { localStorage.setItem(IVF_PLAN_LOCAL_KEY(userId), JSON.stringify(p)); } catch { /* private mode */ }
    }
    setLoaded(true);
  }, [userId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => onHealthDataChange(() => { void load(); }), [load]);

  const save = useCallback(async (next: IvfPlan): Promise<IvfSaveState> => {
    const clean = parseIvfPlan(next);
    setPlan(clean);
    if (!userId) return 'device';
    try { localStorage.setItem(IVF_PLAN_LOCAL_KEY(userId), JSON.stringify(clean)); } catch { /* private mode */ }
    setSaveState('saving');
    const seq = ++saveSeq.current;
    const r = await savePlanMerged('ivf_plans', baseRef.current, clean);
    let state: IvfSaveState;
    if (!r.ok) {
      state = 'device';
      setServerOk(false);
    } else {
      state = r.triggerKept ? 'conflict' : 'saved';
      // Only the latest save's answer is shown and becomes the base; an
      // earlier answer arriving late would show an older merge.
      if (seq === saveSeq.current) {
        const stored = parseIvfPlan(r.plan);
        baseRef.current = stored;
        setPlan(stored);
        try { localStorage.setItem(IVF_PLAN_LOCAL_KEY(userId), JSON.stringify(stored)); } catch { /* private mode */ }
      }
      setServerOk(true);
    }
    setSaveState(state);
    // Other cards re-read the plan from her account only when it changed
    // there: after a failed save the re-read would show the older account
    // copy over the dates she just entered on this device.
    if (state !== 'device') emitHealthDataChange();
    return state;
  }, [userId]);

  return { plan, loaded, serverOk, saveState, save };
}
