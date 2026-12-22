import { format, parseISO } from 'date-fns';
import { db } from '@/integrations/db/client';
import { emitHealthDataChange } from '@/lib/data-events';
import { WEEKDAY_DAY_MONTH_FMT } from '@/lib/dateFormat';
import { mergePainQuestions } from '@/lib/periodPain';
import { nextVisitAhead } from '@/lib/visitAhead';
import { carriedOwnQuestions, parseQuestions, UNSCHEDULED_VISIT_ID, type VisitQuestion } from '@/lib/visitQuestions';

// The one way a card or the chat puts questions on "Questions to bring"
// (visit_questions): the period, PMS, postpartum contraception and
// menopause cards and Ask AI's "Ask my doctor about this".
//
// - The visit is the one the Visits card calls "Your next visit"
//   (nextVisitAhead over all her visits): a visit that started 10 minutes
//   ago still counts, a cancelled or completed one does not. Her doctor
//   for that visit sees the list in the patient chart.
// - No visit ahead: the unscheduled list, which moves to the visit when
//   she books one.
// - Her visits could not be read: nothing is saved and she is told so.
//   (Before, a failed read saved to the unscheduled list as if no visit
//   was booked, where her doctor never sees it.)
// - The first list saved for a visit starts with her own questions the
//   card already showed for it (unscheduled and not asked at an earlier
//   visit, with her device ticks), as the card's own first save does;
//   the unscheduled list is then cleared, so they are not shown twice.

export type AddResult =
  | { ok: true; added: number; visit: string | null }
  | { ok: false; message: string };

/** Adds `questions` to `existing`; `changed` says whether there is anything to save. */
export type MergeQuestions<Q> = (existing: VisitQuestion[], questions: Q[]) => { list: VisitQuestion[]; added: number; changed?: boolean };

const CHECKED_KEY = (userId: string) => `womanie_visit_prep_checked_${userId}`;
const READ_FAILED = 'Could not reach your questions list. Check your connection and try again.';
const SAVE_FAILED = 'Could not save. Check your connection and try again.';

type Visit = { id: string | number; scheduled_at: string; status?: string | null; duration?: number | null };

/** All her visits, or null when they could not be read (never "no visits" on a failure). */
async function readVisits(): Promise<Visit[] | null> {
  try {
    // All visits, not ?upcoming=true, as the Visits card reads them: that
    // one drops a visit the moment it starts.
    const r = await fetch('/api/me/appointments');
    if (!r.ok) return null;
    const body = await r.json();
    return Array.isArray(body?.appointments) ? body.appointments as Visit[] : null;
  } catch {
    return null;
  }
}

function deviceTicks(userId: string): Record<string, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem(CHECKED_KEY(userId)) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, boolean> : {};
  } catch {
    return {};
  }
}

export async function addQuestionsToNextVisit<Q = { id: string; text: string }>(
  userId: string,
  questions: Q[],
  merge: MergeQuestions<Q> = mergePainQuestions as unknown as MergeQuestions<Q>,
  now: number = Date.now(),
): Promise<AddResult> {
  const visits = await readVisits();
  if (!visits) return { ok: false, message: READ_FAILED };
  const next = nextVisitAhead(visits, now);
  const appointmentId = next ? String(next.id) : UNSCHEDULED_VISIT_ID;

  const { data, error } = await db.from('visit_questions')
    .select('appointment_id, questions')
    .eq('user_id', userId);
  if (error) return { ok: false, message: READ_FAILED };
  const rows = (Array.isArray(data) ? data : []) as Array<{ appointment_id: string; questions: unknown }>;
  const row = rows.find(r => String(r.appointment_id) === appointmentId);

  // A visit's first list starts with what the card showed for it.
  const carried = next && !row ? carriedOwnQuestions(rows, visits, appointmentId, now, deviceTicks(userId)) : [];
  const existing = row ? parseQuestions(row.questions) : carried;
  const { list, added, changed = added > 0 } = merge(existing, questions);
  if (changed) {
    const { error: upErr } = await db.from('visit_questions').upsert(
      { user_id: userId, appointment_id: appointmentId, questions: JSON.stringify(list), updated_at: new Date(now).toISOString() },
      { onConflict: 'user_id,appointment_id' },
    );
    if (upErr) return { ok: false, message: SAVE_FAILED };
    // Her unscheduled questions now live on this visit (as the card does).
    const unscheduledOpen = parseQuestions(rows.find(r => String(r.appointment_id) === UNSCHEDULED_VISIT_ID)?.questions)
      .some(q => !q.asked);
    if (next && !row && unscheduledOpen) {
      await db.from('visit_questions').delete().eq('user_id', userId).eq('appointment_id', UNSCHEDULED_VISIT_ID);
    }
    emitHealthDataChange();
  }
  return { ok: true, added, visit: next ? format(parseISO(next.scheduled_at), WEEKDAY_DAY_MONTH_FMT) : null };
}

/** The line shown after adding, as on the menopause and period cards. */
export function addedLine(added: number, visit: string | null): string {
  return added === 0
    ? 'These questions are already in your Questions to bring.'
    : `Added ${added} ${added === 1 ? 'question' : 'questions'} to Questions to bring${visit ? ` for your visit on ${visit}` : ''}.`;
}
