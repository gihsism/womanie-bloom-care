import { db } from '@/integrations/db/client';

/**
 * True when the signed-in account has the doctor role (user_roles row,
 * read through /api/db, which scopes it to the session user). A failed
 * read (offline, server error) counts as "not a doctor": the caller then
 * opens the patient app, as before.
 */
export async function isDoctorAccount(): Promise<boolean> {
  try {
    const { data, error } = await db.from('user_roles').select('role').eq('role', 'doctor').maybeSingle();
    return !error && !!data;
  } catch {
    return false;
  }
}
