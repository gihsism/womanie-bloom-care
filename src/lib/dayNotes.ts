import { db } from '@/integrations/db/client';
import { saveDayLog } from '@/lib/dayLog';

// One quick tick on a day's log (the contraceptive pill, an ovulation test,
// a temperature) lives as a segment of daily_health_signals.notes, next to
// everything else logged that day. Saving it is read -> change -> merge
// (only the changed segment is applied on the server, see lib/dayLog.ts).
//
// The db client does not throw when the server says no: it returns
// { error }. Before this helper, the pill and ovulation cards ignored that,
// so (1) a failed save still said "Logged!", and (2) a failed READ looked
// like an empty day, and the write that followed replaced the day's notes
// with the one new segment, dropping the rest of what she had logged.
// Here both steps throw, so the caller shows its error toast and nothing
// is overwritten.

export class DayNotesError extends Error {
  constructor(step: 'read' | 'save', cause: unknown) {
    super(`Could not ${step} the day's log`);
    this.name = 'DayNotesError';
    (this as { cause?: unknown }).cause = cause;
  }
}

/** Reads the day's notes, applies `change`, saves the result. Throws DayNotesError on a failed read or save. Returns the saved notes. */
export async function updateDayNotes(
  userId: string,
  day: string,
  change: (notes: string | null) => string | null,
): Promise<string | null> {
  const { data: existing, error: readError } = await db
    .from('daily_health_signals')
    .select('notes')
    .eq('user_id', userId)
    .eq('signal_date', day)
    .maybeSingle();
  if (readError) throw new DayNotesError('read', readError);

  const before = ((existing as { notes?: string | null } | null)?.notes ?? null);
  const notes = change(before);
  // Saved as a merge (lib/dayLog.ts): only this card's segment changes on
  // the day as stored, so a log saved meanwhile (the daily log form,
  // another device) between this read and this write is kept.
  const saved = await saveDayLog(day, { notes: before }, { notes });
  if (!saved.ok) throw new DayNotesError('save', new Error(saved.network ? 'network' : 'rejected'));
  return saved.row.notes ?? null;
}
