// Bleeding outside the period: bleeding after sex (a tick in the daily
// log) and bleeding between periods (any flow or spotting logged on a day
// that belongs to no period), read from daily_health_signals. Pure
// functions, unit-tested; shown in PeriodPainCard, on the visit prep sheet
// and in the doctor's tracking summary.
//
// When to suggest a doctor follows NHS "Bleeding after sex" and "Bleeding
// between periods" (see a GP if it happens after sex, or if bleeding
// between periods keeps happening or is new for you). NICE NG12 (checked
// 2026-12-24) has no recommendation on bleeding after sex: its cervical
// recommendation 1.5.16 starts from how the cervix looks "on
// examination", so it does not itself say that bleeding after sex is a
// reason for an examination (the NHS "Heavy periods" page does: "See a
// GP if ... you bleed between periods or after sex"). Most causes are
// harmless; the card says so and never names a condition.
//
// Storage: "Bleeding after sex" as a note segment, like the other log
// fields; flow and spotting are the existing "Flow: ..." segment and the
// calendar's discharge value.

import type { SignalNoteRow } from './periodPain';

export const AFTER_SEX_SEGMENT = /^Bleeding after sex$/i;
const AFTER_SEX_RE = /Bleeding after sex/i;
const FLOW_RE = /Flow:\s*(spotting|light|medium|heavy)/i;

/** A day belongs to a period from 1 day before its start to day 9 (FIGO: up to 8 bleeding days is normal). */
const BEFORE = 1;
const PERIOD_DAYS = 9;
/** Spotting in the 3 days before a period starts is part of it (common premenstrual spotting). */
const PRE_PERIOD_SPOTTING = 3;
/** Bleeding days at most this far apart are one episode. */
const EPISODE_GAP = 2;
/** The look-back for the doctor suggestion. */
export const WINDOW_DAYS = 180;

export function afterSexNoteParts(ticked: boolean): string[] {
  return ticked ? ['Bleeding after sex'] : [];
}

export function parseAfterSex(notes: string | null | undefined): boolean {
  return AFTER_SEX_RE.test(notes ?? '');
}

export interface BleedingRow extends SignalNoteRow {
  /** The calendar's discharge field: 'spotting' / 'light-red' / 'heavy-red' count as bleeding. */
  discharge?: string | null;
}

export interface UnexpectedBleeding {
  /** Days she ticked "Bleeding after sex" in the window, newest first (YYYY-MM-DD). */
  afterSexDays: string[];
  /** Episodes of bleeding between periods in the window, newest first. */
  betweenEpisodes: Array<{ from: string; to: string; days: number }>;
  /** Suggest a doctor: any bleeding after sex, or 2+ episodes between periods. */
  raise: boolean;
}

const DAY = 86_400_000;
const dayNum = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
};
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

const bleedingDay = (r: BleedingRow) =>
  FLOW_RE.test(r.notes ?? '') || ['spotting', 'light-red', 'heavy-red'].includes(String(r.discharge ?? '').toLowerCase());

export function summariseUnexpected(
  signals: ReadonlyArray<BleedingRow>,
  periodStarts: ReadonlyArray<string>,
  todayIso: string,
): UnexpectedBleeding {
  const today = dayNum(todayIso);
  const from = today - WINDOW_DAYS;
  const starts = [...new Set(periodStarts.map(s => s.slice(0, 10)))]
    .filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s))
    .map(dayNum)
    .sort((a, b) => a - b);
  const inPeriod = (d: number) =>
    starts.some(s => d >= s - BEFORE && d < s + PERIOD_DAYS) || starts.some(s => d < s && d >= s - PRE_PERIOD_SPOTTING);

  const rows = signals.filter(r => /^\d{4}-\d{2}-\d{2}/.test(r.signal_date)).map(r => ({ day: dayNum(r.signal_date), r }))
    .filter(x => x.day >= from && x.day <= today);

  const afterSexDays = rows.filter(x => parseAfterSex(x.r.notes)).map(x => x.day).sort((a, b) => b - a).map(isoOf);

  // With no period logged at all there is nothing to be "between".
  const between = starts.length === 0 ? [] : rows
    .filter(x => bleedingDay(x.r) && !inPeriod(x.day))
    .map(x => x.day)
    .sort((a, b) => a - b);
  const episodes: Array<{ from: number; to: number; days: number }> = [];
  for (const d of between) {
    const last = episodes[episodes.length - 1];
    if (last && d - last.to <= EPISODE_GAP) { last.to = d; last.days++; }
    else episodes.push({ from: d, to: d, days: 1 });
  }
  const betweenEpisodes = episodes.reverse().map(e => ({ from: isoOf(e.from), to: isoOf(e.to), days: e.days }));
  return { afterSexDays, betweenEpisodes, raise: afterSexDays.length > 0 || betweenEpisodes.length >= 2 };
}

/** Neutral questions for "Questions to bring"; empty when nothing was logged. */
export function unexpectedQuestions(u: UnexpectedBleeding, opts: { screening?: boolean } = {}): Array<{ id: string; text: string }> {
  const out: Array<{ id: string; text: string }> = [];
  const n = u.afterSexDays.length;
  if (n > 0) out.push({ id: 'bleed:after-sex', text: `I had bleeding after sex ${n === 1 ? 'once' : `${n} times`} in the last 6 months. Could we look into why?` });
  const e = u.betweenEpisodes.length;
  if (e > 0) out.push({ id: 'bleed:between', text: `I had bleeding between my periods ${e === 1 ? 'once' : `${e} times`} in the last 6 months. What could be causing it?` });
  // No cervical-screening question where it does not apply ("Before first period").
  if (out.length && opts.screening !== false) out.push({ id: 'bleed:screening', text: 'Am I up to date with my cervical screening, and do I need an examination?' });
  return out;
}
