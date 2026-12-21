import { useCallback, useEffect, useState } from 'react';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { onHealthDataChange } from '@/lib/data-events';
import { medicineContext, type MedicationInput, type MedicineContext } from '@/lib/menopauseInsights';

// Her current HRT / hormonal contraception from the medicine list, for the
// menopause bleeding and 12-month texts (medical review 2026-12-21). If the
// list cannot be read she is treated as on neither: the bleeding text then
// stays the red-flag one, the safer error.
export function useMedicineContext(): MedicineContext & { loaded: boolean } {
  const { user } = useAuth();
  const [meds, setMeds] = useState<MedicationInput[]>([]);
  // Screens wait for this, so the red-flag text does not flash before the HRT text.
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    if (!user) return;
    try {
      const { data, error } = await db.from('medications').select('*').eq('user_id', user.id);
      setMeds(error ? [] : ((data ?? []) as MedicationInput[]));
    } catch {
      setMeds([]);
    } finally {
      setLoaded(true);
    }
  }, [user]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => onHealthDataChange(() => { void load(); }), [load]);
  return { ...medicineContext(meds), loaded };
}
