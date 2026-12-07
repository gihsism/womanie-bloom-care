// Period pain diary: a 0-10 pain score and "it kept me from my usual
// things" in the daily log, read back per period. Pure functions,
// unit-tested; the card is PeriodPainCard, the log field DailyLogging.
//
// Storage follows the other daily-log fields: segments in
// daily_health_signals.notes ("Pain: 7/10", "Pain limited activities"),
// so no schema change and older logs keep reading as before.
//
// When to suggest talking to a doctor follows NHS "Period pain" (see a
// GP if the pain is severe, affects daily life, or is not helped by
// painkillers) and NICE NG73 (endometriosis: period-related pain that
// affects daily activities and quality of life). It never diagnoses.

import { MAX_QUESTIONS, type VisitQuestion } from './visitQuestions';

export const PAIN_MAX = 10;
/** A score from here on counts as severe (the usual 0-10 cut-off). */
export const SEVERE_PAIN = 7;
/** A pain day this close before a period start counts towards that period. */
export const DAYS_BEFORE = 2;
/** ...and this many days from the start. */
export const DAYS_FROM_START = 7;
/** How many recent periods the card shows and the rule looks at. */
export const RECENT_PERIODS = 3;
export const SHOWN_PERIODS = 6;

const PAIN_RE = /Pain:\s*(\d{1,2})\/10/i;
const LIMITED_RE = /Pain limited activities/i;
const FLOW_RE = /Flow:\s*(spotting|light|medium|heavy)/i;

export const PAIN_SEGMENT = /^Pain:\s*\d{1,2}\/10$/i;
export const LIMITED_SEGMENT = /^Pain limited activities$/i;

export interface PainEntry {
  score: number | null;
  limited: boolean;
}

/** Read the pain segments out of a daily-log note. */
export function parsePain(notes: string | null | undefined): PainEntry {
  if (!notes) return { score: null, limited: false };
  const m = PAIN_RE.exec(notes);
  const n = m ? Number(m[1]) : NaN;
  return {
    score: Number.isInteger(n) && n >= 0 && n <= PAIN_MAX ? n : null,
    limited: LIMITED_RE.test(notes),
  };
}

/** The note segments for a score ('' = not logged) and the "limited" tick. */
export function painNoteParts(score: string, limited: boolean): string[] {
  const n = score === '' ? NaN : Number(score);
  const parts: string[] = [];
  if (Number.isInteger(n) && n >= 0 && n <= PAIN_MAX) parts.push(`Pain: ${n}/10`);
  if (limited) parts.push('Pain limited activities');
  return parts;
}

/** Words for a score, as on the log buttons. */
export function painWord(score: number): string {
  if (score === 0) return 'no pain';
  if (score <= 3) return 'mild';
  if (score < SEVERE_PAIN) return 'moderate';
  return 'severe';
}

export interface SignalNoteRow {
  signal_date: string; // YYYY-MM-DD
  notes: string | null;
}

export interface PeriodPain {
  /** Period start, YYYY-MM-DD. */
  start: string;
  /** Worst score logged around this period; null = no score logged. */
  worst: number | null;
  /** Days with a score logged around this period. */
  daysLogged: number;
  /** Days ticked "kept me from my usual things". */
  limitedDays: number;
}

export interface PainSummary {
  /** Newest first, at most SHOWN_PERIODS, only periods with something logged. */
  periods: PeriodPain[];
  /** Days with a pain score of 4 or more outside every period window. */
  otherPainDays: number;
  /** Any pain logged at all (decides whether the card shows). */
  hasData: boolean;
  /** Worst score and number of scored days over everything read, periods or not. */
  worstAny: number | null;
  scoredDays: number;
  /** Of the last RECENT_PERIODS periods with a log: how many reached SEVERE_PAIN. */
  severePeriods: number;
  /** ...and how many had a day that kept her from her usual things. */
  limitedPeriods: number;
  /** How many periods the two counts above look at. */
  recentLogged: number;
  /** Talk to a doctor: severe or limiting pain in 2+ of the recent periods, or regular pain outside the period. */
  raise: boolean;
}

const DAY = 86_400_000;
const dayNum = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
};

export function summarisePeriodPain(
  signals: ReadonlyArray<SignalNoteRow>,
  periodStarts: ReadonlyArray<string>,
): PainSummary {
  const entries = signals
    .map(s => ({ day: dayNum(s.signal_date), bleeding: FLOW_RE.test(s.notes ?? ''), ...parsePain(s.notes) }))
    .filter(e => e.score !== null || e.limited);
  const starts = [...new Set(periodStarts.map(s => s.slice(0, 10)))]
    .filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s))
    .sort((a, b) => (a < b ? 1 : -1)); // newest first

  const used = new Set<number>();
  const periods: PeriodPain[] = [];
  for (const start of starts) {
    const s = dayNum(start);
    let worst: number | null = null;
    let daysLogged = 0;
    let limitedDays = 0;
    entries.forEach((e, i) => {
      if (used.has(i) || e.day < s - DAYS_BEFORE || e.day >= s + DAYS_FROM_START) return;
      used.add(i);
      if (e.score !== null) {
        daysLogged++;
        worst = worst === null ? e.score : Math.max(worst, e.score);
      }
      if (e.limited) limitedDays++;
    });
    if (daysLogged > 0 || limitedDays > 0) periods.push({ start, worst, daysLogged, limitedDays });
  }
  // A day she logged bleeding on is a period day even without a logged period start (the pill stages).
  const otherPainDays = entries.filter((e, i) => !used.has(i) && !e.bleeding && (e.score ?? 0) >= 4).length;

  const scored = entries.map(e => e.score).filter((n): n is number => n !== null);
  const recent = periods.slice(0, RECENT_PERIODS);
  const severePeriods = recent.filter(p => (p.worst ?? 0) >= SEVERE_PAIN).length;
  const limitedPeriods = recent.filter(p => p.limitedDays > 0).length;
  const raise = severePeriods >= 2 || limitedPeriods >= 2 || otherPainDays >= 3;
  return {
    periods: periods.slice(0, SHOWN_PERIODS),
    otherPainDays,
    hasData: entries.length > 0,
    worstAny: scored.length ? Math.max(...scored) : null,
    scoredDays: scored.length,
    severePeriods,
    limitedPeriods,
    recentLogged: recent.length,
    raise,
  };
}

export interface PainQuestion {
  id: string;
  text: string;
}

/** Neutral questions for "Questions to bring", from what she logged. Questions only, never advice. */
export function painQuestions(s: PainSummary): PainQuestion[] {
  const out: PainQuestion[] = [];
  const worstEver = Math.max(0, ...s.periods.map(p => p.worst ?? 0));
  if (s.severePeriods > 0) {
    out.push({
      id: 'pain:severe',
      text: `My period pain reached ${worstEver}/10 ${
        s.recentLogged === 1 ? 'in my last period'
          : s.severePeriods === s.recentLogged ? `in each of my last ${s.recentLogged} periods`
            : `in ${s.severePeriods} of my last ${s.recentLogged} periods`
      }. What could be causing it, and should we look into it further?`,
    });
  } else if (worstEver > 0) {
    out.push({ id: 'pain:severe', text: `My period pain is up to ${worstEver}/10. What could be causing it?` });
  }
  if (s.limitedPeriods > 0) {
    out.push({
      id: 'pain:limited',
      text: 'On some period days the pain kept me from my usual things. What treatment options are there for me?',
    });
  }
  if (s.otherPainDays > 0) {
    out.push({
      id: 'pain:other-days',
      text: `I also had pain on ${s.otherPainDays} day${s.otherPainDays === 1 ? '' : 's'} outside my period. Is that worth checking?`,
    });
  }
  out.push({ id: 'pain:painkillers', text: 'Which painkillers can I take for period pain, and how and when should I take them?' });
  return out;
}

/** Add the questions to a saved list, skipping ones already there (same id or text). Keeps her ticks and order. */
export function mergePainQuestions(existing: VisitQuestion[], qs: PainQuestion[]): { list: VisitQuestion[]; added: number; changed: boolean } {
  const list = [...existing];
  let added = 0;
  let changed = false;
  for (const q of qs) {
    if (list.length >= MAX_QUESTIONS) break;
    const t = q.text.trim().toLowerCase();
    // Same id: replace the wording (the numbers change as she logs more), keep the tick.
    const at = list.findIndex(x => x.id === q.id);
    if (at >= 0) {
      if (list[at].text !== q.text) { list[at] = { ...list[at], text: q.text }; changed = true; }
      continue;
    }
    if (list.some(x => x.text.trim().toLowerCase() === t)) continue;
    list.push({ id: q.id, text: q.text, asked: false });
    added++;
    changed = true;
  }
  return { list, added, changed };
}
