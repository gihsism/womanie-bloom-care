// Pure helpers for the doctor's patient chart (PatientDetails).

import { currentFlagged, isOutsideRange } from './labFlags';
import { normalizeLifeStage } from './lifeStage';
import { localDay } from './localDay';
import { differenceInCalendarDays } from 'date-fns';

export interface LabRow {
  id: string;
  title: string;
  status: string | null;
  date_recorded: string | null;
}

export interface VisitRow {
  id: string;
  scheduled_at: string;
  status: string | null;
}

// Severity rank: lower = more urgent. "abnormal", "high" and "low" share a
// tier because extraction does not always normalise to one word.
export function statusRank(status: string | null): number {
  const s = (status || '').toLowerCase();
  if (s === 'critical') return 0;
  if (s === 'high' || s === 'low' || s === 'abnormal') return 1;
  if (s === 'borderline' || s === 'informational') return 2;
  return 3;
}

// Outside the range, by the shared definition (labFlags): critical,
// abnormal, high, low... Borderline is not.
export function isFlagged(status: string | null): boolean {
  return isOutsideRange(status);
}

// Flagged results, most urgent first, newest first within a tier. Only
// the newest reading per test counts (shared rule, labFlags), so a high
// TSH that was re-tested normal does not keep shouting from the summary.
export function flaggedResults<T extends LabRow>(rows: T[]): T[] {
  return currentFlagged(rows);
}

// Pregnancy week from the due date (40 weeks = 280 days), clamped 0-42.
export function pregnancyWeek(dueDate: string | null, now: number): { week: number; daysToDue: number } | null {
  if (!dueDate) return null;
  // Her calendar day, not UTC midnight: Date.parse('2027-01-15') is 01:00
  // in Zurich, and rounding ms / 24 h moved the week at about 13:00 (QA 2026-12-21).
  const due = localDay(dueDate);
  if (!due) return null;
  const daysToDue = differenceInCalendarDays(due, now);
  const week = Math.max(0, Math.min(42, Math.floor((280 - daysToDue) / 7)));
  return { week, daysToDue };
}

// The pregnancy week only while she is pregnant. Switching to "After
// birth" (or any other stage) in Settings keeps the old due date on the
// profile; the chart then said "After birth · Week 42 (60 days past due)".
export function pregnancyWeekFor(lifeStage: string | null | undefined, dueDate: string | null, now: number): { week: number; daysToDue: number } | null {
  return lifeStage && normalizeLifeStage(lifeStage) === 'pregnancy' ? pregnancyWeek(dueDate, now) : null;
}

// Last visit that happened (not cancelled / no-show) and the next booked one.
export function visitSummary<T extends VisitRow>(visits: T[], now: number): { last: T | null; next: T | null } {
  let last: T | null = null;
  let next: T | null = null;
  for (const v of visits) {
    const s = (v.status || '').toLowerCase();
    if (s === 'cancelled') continue;
    const t = Date.parse(v.scheduled_at);
    if (!Number.isFinite(t)) continue;
    if (t <= now) {
      if (s === 'no_show') continue;
      if (!last || t > Date.parse(last.scheduled_at)) last = v;
    } else if (!next || t < Date.parse(next.scheduled_at)) {
      next = v;
    }
  }
  return { last, next };
}

export type PatientTab = 'summary' | 'trends' | 'results' | 'documents' | 'notes' | 'visits';
export const PATIENT_TABS: readonly PatientTab[] = ['summary', 'trends', 'results', 'documents', 'notes', 'visits'];

// ?tab= deep links. Old names keep working: overview/health -> summary,
// labs -> results.
export function normalizePatientTab(raw: string | null): PatientTab | null {
  const v = (raw || '').trim().toLowerCase();
  if ((PATIENT_TABS as readonly string[]).includes(v)) return v as PatientTab;
  if (v === 'overview' || v === 'health') return 'summary';
  if (v === 'labs') return 'results';
  if (v === 'appointments') return 'visits';
  if (v === 'charts' || v === 'trend') return 'trends';
  return null;
}

// ---- "Before the visit" brief (top of the Summary tab) ----

// Stages where a cycle day means something to a gynaecologist.
const CYCLE_STAGES = new Set(['menstrual-cycle', 'contraception', 'conception', 'ivf', 'pre-menstrual']);

/**
 * Day of her current cycle (day 1 = first day of the latest logged period),
 * or null when the stage has no cycle, nothing is logged, or the latest
 * period is more than 60 days old (then "cycle day 74" would mislead).
 */
export function cycleDay(
  periods: Array<{ period_start_date: string }>,
  lifeStage: string | null,
  now: number,
): number | null {
  if (lifeStage && !CYCLE_STAGES.has(lifeStage)) return null;
  // Calendar days on the doctor's device: "2026-12-10" parsed as UTC
  // midnight made it day 1 again from 00:00 to 01:00/02:00 Swiss time.
  const today = new Date(now);
  let latest: Date | null = null;
  for (const p of periods) {
    const d = localDay(p.period_start_date);
    if (d && differenceInCalendarDays(today, d) >= 0 && (!latest || d > latest)) latest = d;
  }
  if (!latest) return null;
  const day = differenceInCalendarDays(today, latest) + 1;
  return day >= 1 && day <= 60 ? day : null;
}

// Moods the patient can log that a clinician would want to notice.
export const LOW_MOODS: Readonly<Record<string, string>> = { sad: 'Sad', anxious: 'Anxious', irritable: 'Irritable' };
/** Days with a low mood (in the last 30) at which the brief marks the row. */
export const LOW_MOOD_ATTENTION_DAYS = 5;

export interface MoodSummary {
  /** Days she logged any mood. */
  loggedDays: number;
  /** Days with at least one low mood. */
  lowDays: number;
  /** Low moods by count, most frequent first. */
  low: Array<{ key: string; label: string; days: number }>;
  needsAttention: boolean;
}

export function moodSummary(signals: Array<{ mood: string[] | null }>): MoodSummary {
  let loggedDays = 0;
  let lowDays = 0;
  const counts: Record<string, number> = {};
  for (const s of signals) {
    const moods = Array.isArray(s.mood) ? [...new Set(s.mood)] : [];
    if (moods.length === 0) continue;
    loggedDays++;
    const lows = moods.filter(m => m in LOW_MOODS);
    if (lows.length) lowDays++;
    for (const m of lows) counts[m] = (counts[m] ?? 0) + 1;
  }
  const low = Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, days]) => ({ key, label: LOW_MOODS[key], days }));
  return { loggedDays, lowDays, low, needsAttention: lowDays >= LOW_MOOD_ATTENTION_DAYS };
}

export interface MedicineRow {
  name: string;
  dose: string | null;
  times_per_day: number | null;
}

/** "Iron 50 mg, 2× a day" - name, then dose and frequency when known. */
export function medicineLine(m: MedicineRow): string {
  const parts = [m.name.trim(), m.dose?.trim() || null].filter(Boolean).join(' ');
  const freq = m.times_per_day && m.times_per_day > 0 ? `${m.times_per_day}× a day` : null;
  return freq ? `${parts}, ${freq}` : parts;
}
