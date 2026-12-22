// "Questions to bring", saved per upcoming visit (table visit_questions,
// migration 012). The patient owns the row; the doctor of that visit
// reads it read-only in the patient chart. Pure helpers, unit-tested.

import { nextVisitAhead } from './visitAhead';

export interface VisitQuestion {
  id: string;
  text: string;
  asked: boolean;
}

export const MAX_QUESTIONS = 20;
export const MAX_QUESTION_CHARS = 300;
/** Where questions go when no visit is booked yet. The print summary reads every row; doctors only see rows joined to their own appointment. */
export const UNSCHEDULED_VISIT_ID = 'unscheduled';

/** Parse the stored questions (JSONB may arrive parsed or as a string); drops junk. */
export function parseQuestions(raw: unknown): VisitQuestion[] {
  let v = raw;
  if (typeof v === 'string') {
    try { v = JSON.parse(v); } catch { return []; }
  }
  if (!Array.isArray(v)) return [];
  const out: VisitQuestion[] = [];
  const seen = new Set<string>();
  for (const q of v) {
    if (!q || typeof q !== 'object') continue;
    const { id, text, asked } = q as Record<string, unknown>;
    if (typeof text !== 'string' || !text.trim()) continue;
    const key = typeof id === 'string' && id ? id : `q:${text.trim().slice(0, 40)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: key, text: text.trim().slice(0, MAX_QUESTION_CHARS), asked: asked === true });
  }
  return out.slice(0, MAX_QUESTIONS);
}

/** The suggested list as first saved: keeps the ticks she made before saving. */
export function fromSuggestions(
  suggestions: Array<{ id: string; text: string }>,
  checked: Record<string, boolean>,
): VisitQuestion[] {
  return suggestions.map(s => ({ id: s.id, text: s.text, asked: !!checked[s.id] })).slice(0, MAX_QUESTIONS);
}

/** Add her own question (trimmed, capped, no exact duplicates). */
export function addQuestion(list: VisitQuestion[], text: string, now = Date.now()): VisitQuestion[] {
  const t = text.trim().replace(/\s+/g, ' ').slice(0, MAX_QUESTION_CHARS);
  if (!t || list.length >= MAX_QUESTIONS) return list;
  if (list.some(q => q.text.toLowerCase() === t.toLowerCase())) return list;
  return [...list, { id: `own:${now.toString(36)}`, text: t, asked: false }];
}

export const toggleAsked = (list: VisitQuestion[], id: string): VisitQuestion[] =>
  list.map(q => (q.id === id ? { ...q, asked: !q.asked } : q));

export const removeQuestion = (list: VisitQuestion[], id: string): VisitQuestion[] => list.filter(q => q.id !== id);

/** "today", "tomorrow" or "in N days", in calendar days (a visit tomorrow morning is not "0 days away"). */
export function visitDaysAway(when: Date, now = new Date()): string {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const n = Math.round((day(when) - day(now)) / 86_400_000);
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  return `in ${n} days`;
}

/** At most this many unasked questions come back from earlier visits. */
export const MAX_CARRIED = 5;

/**
 * Questions she saved to a visit that is now over (or was cancelled) and
 * never ticked as asked: they come back on the list for her next visit
 * instead of being lost with the old visit. Newest visit first, no
 * duplicates (by text), at most MAX_CARRIED. The rows of the next visit
 * and of the "unscheduled" list are not earlier visits and are skipped;
 * so is a row whose visit is not in her list or is still ahead.
 */
export function unaskedFromEarlierVisits(
  rows: ReadonlyArray<{ appointment_id: string; questions: unknown }>,
  visits: ReadonlyArray<{ id: string | number; scheduled_at: string; status?: string | null; duration?: number | null }>,
  nextVisitId: string | null,
  now: number = Date.now(),
): VisitQuestion[] {
  const byId = new Map(visits.map(v => [String(v.id), v]));
  const earlier: Array<{ questions: unknown; start: number }> = [];
  for (const r of rows) {
    const id = String(r.appointment_id);
    if (id === UNSCHEDULED_VISIT_ID || id === nextVisitId) continue;
    const v = byId.get(id);
    if (!v) continue;
    const start = Date.parse(v.scheduled_at);
    if (Number.isNaN(start)) continue;
    const cancelled = String(v.status ?? '').toLowerCase() === 'cancelled';
    if (!cancelled && start + (v.duration ?? 30) * 60_000 > now) continue;
    earlier.push({ questions: r.questions, start });
  }
  earlier.sort((a, b) => b.start - a.start);
  const out: VisitQuestion[] = [];
  const seen = new Set<string>();
  for (const { questions } of earlier) {
    for (const q of parseQuestions(questions)) {
      const key = q.text.toLowerCase();
      if (q.asked || seen.has(key)) continue;
      seen.add(key);
      out.push({ id: `earlier:${q.id}`, text: q.text, asked: false });
      if (out.length >= MAX_CARRIED) return out;
    }
  }
  return out;
}

/**
 * How many of her own questions are waiting for this visit, the number
 * Home's "Visit today / tomorrow" row shows. The same list Visits shows
 * under "Questions to bring", her suggestions left out (those are only
 * ideas until she saves them):
 *   - the visit has a saved list: its questions not ticked as asked;
 *   - no saved list yet and it is her next visit: the questions she wrote
 *     before booking ("unscheduled") and those not asked at an earlier
 *     visit, as the card puts them on top of the list, no duplicates;
 *     Like the card, ticks for that unsaved list live on her device
 *     (`checked`, by the card's id: `q.id` for her own, `earlier:<id>` for
 *     a carried one) and the list holds at most MAX_QUESTIONS;
 *   - otherwise 0 (a later visit, unscheduled questions go to the next one).
 */
export function questionsToBringCount(
  rows: ReadonlyArray<{ appointment_id: string; questions: unknown }>,
  visits: ReadonlyArray<{ id: string | number; scheduled_at: string; status?: string | null; duration?: number | null }>,
  visitId: string | number | null | undefined,
  now: number = Date.now(),
  checked: Readonly<Record<string, boolean>> = {},
): number {
  if (visitId === null || visitId === undefined || visitId === '') return 0;
  const id = String(visitId);
  const saved = rows.find(r => String(r.appointment_id) === id);
  if (saved) return parseQuestions(saved.questions).filter(q => !q.asked).length;
  const next = nextVisitAhead(visits, now);
  if (!next || String(next.id) !== id) return 0;
  return carriedOwnQuestions(rows, visits, id, now, checked).filter(q => !q.asked).length;
}

/**
 * Her own questions the Visits card shows for her next visit while it has
 * no saved list yet: the ones she wrote before booking ("unscheduled")
 * first, then those not asked at an earlier visit (`earlier:<id>`), no
 * duplicates, at most MAX_QUESTIONS, ticked from the card's device ticks
 * (`checked`). When something saves the first list for that visit, these
 * go in first, as the card's own first save does, so nothing she had on
 * the card disappears behind the new list and her doctor sees them too.
 */
export function carriedOwnQuestions(
  rows: ReadonlyArray<{ appointment_id: string; questions: unknown }>,
  visits: ReadonlyArray<{ id: string | number; scheduled_at: string; status?: string | null; duration?: number | null }>,
  nextVisitId: string,
  now: number = Date.now(),
  checked: Readonly<Record<string, boolean>> = {},
): VisitQuestion[] {
  const unscheduled = parseQuestions(rows.find(r => String(r.appointment_id) === UNSCHEDULED_VISIT_ID)?.questions)
    .filter(q => !q.asked);
  // The card's order and de-duplication: her own first, then the carried ones, first id kept.
  const seen = new Set<string>();
  const own: VisitQuestion[] = [];
  for (const q of [...unscheduled, ...unaskedFromEarlierVisits(rows, visits, nextVisitId, now)]) {
    const key = q.text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    own.push(q);
  }
  return own.slice(0, MAX_QUESTIONS).map(q => ({ ...q, asked: !!checked[q.id] }));
}
