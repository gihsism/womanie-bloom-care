import { useCallback, useEffect, useState } from 'react';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { onHealthDataChange } from '@/lib/data-events';
import { medicineContext, type MedicationInput, type MedicineContext } from '@/lib/menopauseInsights';

// Her current HRT / hormonal contraception from the medicine list, for the
// menopause bleeding and 12-month texts (medical review 2026-12-21). If the
// list cannot be read she is treated as on neither: the bleeding text then
// stays the red-flag one, the safer error.
export function useMedicineContext(): MedicineContext {
  const { user } = useAuth();
  const [meds, setMeds] = useState<MedicationInput[]>([]);
  const load = useCallback(async () => {
    if (!user) return;
    try {
      const { data, error } = await db.from('medications').select('*').eq('user_id', user.id);
      setMeds(error ? [] : ((data ?? []) as MedicationInput[]));
    } catch {
      setMeds([]);
    }
  }, [user]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => onHealthDataChange(() => { void load(); }), [load]);
  return medicineContext(meds);
}
