import { format, parseISO } from 'date-fns';
import { db } from '@/integrations/db/client';
import { emitHealthDataChange } from '@/lib/data-events';
import { WEEKDAY_DAY_MONTH_FMT } from '@/lib/dateFormat';
import { nextVisitAhead } from '@/lib/visitAhead';
import { carriedOwnQuestions, MAX_QUESTIONS, parseQuestions, UNSCHEDULED_VISIT_ID, type VisitQuestion } from '@/lib/visitQuestions';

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
//   the questions copied from the unscheduled list leave it in the same
//   database step, so they are not shown twice (one added there meanwhile
//   stays).
// - The merge runs on the server (POST /api/me/visit-questions) on the
//   list as stored: two saves at the same moment both survive; duplicates
//   (same id, or same text in any case) are skipped; a full list (20)
//   says so instead of "already on your list".

export type AddResult =
  | { ok: true; added: number; visit: string | null; full?: number }
  | { ok: false; message: string };

/** A question to add: `id` (a card's own, e.g. pain:1) or none for one she wrote (a new own: id). */
export type NewQuestion = { id?: string; text: string; asked?: boolean };

const CHECKED_KEY = (userId: string) => `womanie_visit_prep_checked_${userId}`;
const READ_FAILED = 'Could not reach your questions list. Check your connection and try again.';
const SAVE_FAILED = 'Could not save. Check your connection and try again.';
/** Shown when nothing (or not everything) fitted: never "Already on your list". */
export const LIST_FULL = `Your Questions to bring list is full (${MAX_QUESTIONS} questions). Remove one under Visits to add more.`;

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

export type AppendBody = {
  appointmentId: string;
  items: NewQuestion[];
  /** The visit's first list starts with these, used only if it has no list yet. */
  seed?: NewQuestion[];
  /** Save the seed even when `items` adds nothing. */
  saveSeed?: boolean;
  /** Unscheduled questions in the seed: they leave that list when the visit's list is created. */
  moveIds?: string[];
  /** Same id already on the list: 'reword' updates its wording (default), 'skip' leaves it. */
  sameId?: 'reword' | 'skip';
  /** Her edits by id, applied on the list as stored (an id no longer there is left alone). */
  ops?: VisitQuestionOp[];
};
export type VisitQuestionOp =
  | { op: 'tick' | 'untick' | 'remove'; id: string }
  | { op: 'reword'; id: string; text: string };
/** `exists: false`: that list is not saved (any more), e.g. removed in another tab. */
export type AppendResponse = { list: VisitQuestion[]; added: number; changed: boolean; full: number; created: boolean; exists: boolean };

/**
 * Adds to or edits one list on the server (POST /api/me/visit-questions), merged
 * there on the row as stored, so a save from another tab or device at the
 * same moment is never overwritten; null when it could not be saved.
 */
export async function appendToVisitList(body: AppendBody): Promise<AppendResponse | null> {
  try {
    const r = await fetch('/api/me/visit-questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) return null;
    const out = await r.json();
    if (!out || typeof out !== 'object' || typeof out.added !== 'number') return null;
    return {
      list: parseQuestions(out.list), added: out.added, changed: out.changed === true,
      full: Number(out.full) || 0, created: out.created === true, exists: out.exists !== false,
    };
  } catch {
    return null;
  }
}

export async function addQuestionsToNextVisit(
  userId: string,
  questions: Array<NewQuestion | string>,
  opts: { sameId?: 'reword' | 'skip' } = {},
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

  // A visit's first list starts with what the card showed for it; the
  // unscheduled questions copied into it leave that list in the same step.
  const seed = next && !row ? carriedOwnQuestions(rows, visits, appointmentId, now, deviceTicks(userId)) : [];
  const moveIds = next && !row
    ? parseQuestions(rows.find(r => String(r.appointment_id) === UNSCHEDULED_VISIT_ID)?.questions).map(q => q.id)
    : [];
  const items: NewQuestion[] = questions.map((q, i) =>
    typeof q === 'string' ? { id: `own:${now.toString(36)}${i ? `-${i}` : ''}`, text: q } : q);
  const r = await appendToVisitList({ appointmentId, items, seed, moveIds, sameId: opts.sameId ?? 'reword' });
  if (!r) return { ok: false, message: SAVE_FAILED };
  if (r.changed) emitHealthDataChange();
  return { ok: true, added: r.added, full: r.full, visit: next ? format(parseISO(next.scheduled_at), WEEKDAY_DAY_MONTH_FMT) : null };
}

/** The line shown after adding, as on the menopause and period cards. */
export function addedLine(added: number, visit: string | null, full = 0): string {
  if (added === 0) return full > 0 ? LIST_FULL : 'These questions are already in your Questions to bring.';
  const line = `Added ${added} ${added === 1 ? 'question' : 'questions'} to Questions to bring${visit ? ` for your visit on ${visit}` : ''}.`;
  return full > 0 ? `${line} ${full} more did not fit: ${LIST_FULL}` : line;
}
