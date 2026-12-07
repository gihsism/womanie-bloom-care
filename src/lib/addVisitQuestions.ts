import { format, parseISO } from 'date-fns';
import { db } from '@/integrations/db/client';
import { emitHealthDataChange } from '@/lib/data-events';
import { WEEKDAY_DAY_MONTH_FMT } from '@/lib/dateFormat';
import { mergePainQuestions } from '@/lib/periodPain';
import { parseQuestions, UNSCHEDULED_VISIT_ID } from '@/lib/visitQuestions';

// Puts suggested questions on "Questions to bring" (visit_questions): the
// next booked visit when there is one (her doctor there sees them), else
// the unscheduled list. Own ids get fresh wording, her ticks stay
// (mergePainQuestions). Used by the period and PMS cards.

export type AddResult =
  | { ok: true; added: number; visit: string | null }
  | { ok: false; message: string };

export async function addQuestionsToNextVisit(userId: string, questions: Array<{ id: string; text: string }>): Promise<AddResult> {
  const resp = await fetch('/api/me/appointments?upcoming=true')
    .then(r => (r.ok ? r.json() : { appointments: [] }))
    .catch(() => ({ appointments: [] }));
  const apts = Array.isArray(resp?.appointments) ? resp.appointments : [];
  const next = apts.find((a: { scheduled_at: string }) => Date.parse(a.scheduled_at) > Date.now()) as
    | { id: string | number; scheduled_at: string }
    | undefined;
  const appointmentId = next ? String(next.id) : UNSCHEDULED_VISIT_ID;
  const { data, error } = await db.from('visit_questions')
    .select('questions')
    .eq('user_id', userId)
    .eq('appointment_id', appointmentId)
    .maybeSingle();
  if (error) return { ok: false, message: 'Could not reach your questions list. Check your connection and try again.' };
  const existing = parseQuestions((data as { questions?: unknown } | null)?.questions);
  const { list, added, changed } = mergePainQuestions(existing, questions);
  if (changed) {
    const { error: upErr } = await db.from('visit_questions').upsert(
      { user_id: userId, appointment_id: appointmentId, questions: JSON.stringify(list), updated_at: new Date().toISOString() },
      { onConflict: 'user_id,appointment_id' },
    );
    if (upErr) return { ok: false, message: 'Could not save. Check your connection and try again.' };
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
