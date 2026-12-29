// Pure helpers for the version 8 "body map" hero on the dashboard: each
// hotspot on the figure shows one live fact. Kept free of React and the
// database so the rules are unit-tested.

import { differenceInMonths } from 'date-fns';
import { babyAgeDays } from './babyAge';
import { localDay } from './localDay';
import { labNumber, parseLabRange, type LabParseContext } from './labValue';
import { calendarDaysBetween } from './calendarDays';

export interface LabLike {
  title: string;
  value: string | number | null;
  unit: string | null;
  reference_range: string | null;
  status: string | null;
}

export interface FlaggedLab {
  title: string;
  value: string;
  unit: string | null;
  range: string | null;
  direction: 'low' | 'high' | 'out';
  critical: boolean;
}

/**
 * Parse "15-150", "15 – 150", "5,0 - 7,0", "<5", ">30", "bis 5",
 * "Referenzbereich: 15 - 150", "F: 15-150 / M: 30-400" (hers = female) into
 * bounds via the shared lab parser. null = nothing numeric to compare with
 * ("siehe Kommentar", "negativ").
 */
export function parseRange(range: string | null | undefined, ctx: LabParseContext = {}): { low: number | null; high: number | null } | null {
  const r = parseLabRange(range, { sex: 'female', ...ctx });
  if (!r || (r.low == null && r.high == null)) return null;
  return { low: r.low, high: r.high };
}

/** The one lab result worth putting on the figure: critical first, then abnormal. */
export function pickFlaggedLab(labs: LabLike[]): FlaggedLab | null {
  const rank = (s: string | null) => (s === 'critical' ? 0 : s === 'abnormal' ? 1 : 9);
  const flagged = labs.filter(l => rank(l.status) < 9 && l.value != null && String(l.value).trim() !== '');
  if (!flagged.length) return null;
  flagged.sort((a, b) => rank(a.status) - rank(b.status));
  const l = flagged[0];
  const num = labNumber(l.value) ?? Number.NaN;
  const b = parseRange(l.reference_range);
  let direction: FlaggedLab['direction'] = 'out';
  if (b && Number.isFinite(num)) {
    if (b.low != null && num < b.low) direction = 'low';
    else if (b.high != null && num > b.high) direction = 'high';
  }
  return {
    title: l.title,
    value: String(l.value),
    unit: l.unit,
    range: l.reference_range,
    direction,
    critical: l.status === 'critical',
  };
}

const sameDay = (iso: string, now: Date) => {
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

export interface MedSummary {
  total: number; // active medicines
  takenToday: number; // distinct medicines with a dose logged today
  lastName: string | null;
  lastAt: string | null; // ISO of the latest dose today
}

export function medsToday(
  meds: { id: string; name: string }[],
  doses: { occurred_at: string; data: { medication_id?: string; name?: string } }[],
  now: Date,
): MedSummary {
  const today = doses.filter(d => sameDay(d.occurred_at, now)).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  const ids = new Set(meds.map(m => m.id));
  const taken = new Set(today.map(d => d.data?.medication_id).filter((id): id is string => !!id && ids.has(id)));
  const last = today[0];
  const lastName = last ? (meds.find(m => m.id === last.data?.medication_id)?.name ?? last.data?.name ?? null) : null;
  return { total: meds.length, takenToday: taken.size, lastName, lastAt: last?.occurred_at ?? null };
}

/** Latest finished kick-count session today, if any. */
export function kicksToday(
  sessions: { occurred_at: string; ended_at?: string | null; data: { count?: number } }[],
  now: Date,
): { count: number; minutes: number | null } | null {
  const today = sessions.filter(s => sameDay(s.occurred_at, now)).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  if (!today.length) return null;
  const s = today[0];
  const minutes = s.ended_at ? Math.max(0, Math.round((Date.parse(s.ended_at) - Date.parse(s.occurred_at)) / 60000)) : null;
  return { count: Number(s.data?.count) || 0, minutes };
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty'];

/** 30 -> "thirty", 27 -> "twenty-seven" (weeks of pregnancy, 0-42). */
export function weekWord(n: number): string {
  if (n < 0 || n > 49 || !Number.isInteger(n)) return String(n);
  if (n < 20) return WORDS[n];
  const t = Math.floor(n / 10);
  const u = n % 10;
  return u ? `${TENS[t]}-${WORDS[u]}` : TENS[t];
}

/** Format grams as "780 g" or "1.4 kg". */
export function fmtGrams(g: number): { value: string; unit: string } {
  if (g < 1000) return { value: String(Math.round(g)), unit: 'g' };
  return { value: (g / 1000).toFixed(1), unit: 'kg' };
}

// ---- Baby (postpartum) body map ------------------------------------------

type Ev = { occurred_at: string; ended_at?: string | null; data: Record<string, unknown> };

export interface LastFeed {
  minutesAgo: number;
  method: string; // breast_l | breast_r | bottle | ...
  durationMin: number | null;
  ml: number | null;
  nextSide: 'left' | 'right' | null; // suggest the other breast after a breast feed
}

/**
 * A feed stamped up to a minute ahead still counts as just now: another
 * phone's clock, or this one being corrected, must not hide the feed she
 * just logged behind the one before it.
 */
const CLOCK_SLACK_MS = 60_000;

export function lastFeed(feeds: Ev[], now: Date): LastFeed | null {
  const past = feeds.filter(f => Date.parse(f.occurred_at) <= now.getTime() + CLOCK_SLACK_MS).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  const f = past[0];
  if (!f) return null;
  const method = String(f.data?.method ?? '');
  const dur = f.ended_at ? Math.round((Date.parse(f.ended_at) - Date.parse(f.occurred_at)) / 60000) : null;
  const ml = Number(f.data?.ml);
  return {
    minutesAgo: Math.max(0, Math.round((now.getTime() - Date.parse(f.occurred_at)) / 60000)),
    method,
    durationMin: dur != null && dur > 0 && dur < 180 ? dur : null,
    ml: Number.isFinite(ml) && ml > 0 ? ml : null,
    nextSide: method === 'breast_l' ? 'right' : method === 'breast_r' ? 'left' : null,
  };
}

export function countToday(events: Ev[], now: Date): number {
  return events.filter(e => sameDay(e.occurred_at, now)).length;
}

export function nappiesToday(nappies: Ev[], now: Date): { wet: number; dirty: number } {
  let wet = 0; let dirty = 0;
  for (const n of nappies) {
    if (!sameDay(n.occurred_at, now)) continue;
    const t = n.data?.type;
    if (t === 'wet' || t === 'both') wet += 1;
    if (t === 'dirty' || t === 'both') dirty += 1;
  }
  return { wet, dirty };
}

// Finished sleeps that are believable (not a timer left running): 0-16 h.
const realSleep = (e: Ev) => {
  if (!e.ended_at) return null;
  const a = Date.parse(e.occurred_at); const b = Date.parse(e.ended_at);
  return b > a && b - a < 16 * 3600_000 ? { a, b } : null;
};
const midnight = (now: Date) => new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

/**
 * Minutes asleep today (since local midnight), from finished sleeps: a night
 * sleep from 22:00 to 06:00 counts its 6 hours after midnight today, and its
 * 2 hours before midnight belong to yesterday. Home and the Sleep tab agree.
 */
export function sleepTodayMin(sleeps: Ev[], now: Date): number {
  const from = midnight(now); const to = now.getTime();
  return sleeps.reduce((s, e) => {
    const r = realSleep(e);
    if (!r) return s;
    const m = (Math.min(r.b, to) - Math.max(r.a, from)) / 60000;
    return m > 0 ? s + m : s;
  }, 0);
}

/** Finished sleeps with some of their time today (the "Naps today" count). */
export function sleepsToday(sleeps: Ev[], now: Date): number {
  const from = midnight(now); const to = now.getTime();
  return sleeps.filter(e => { const r = realSleep(e); return !!r && r.b > from && r.a < to; }).length;
}

/** "1h 20" / "42 min" for compact labels; a day or more reads "2 days"
 *  (live: an old last feed showed as "217h 25 ago"). */
export function fmtAgo(min: number): { value: string; unit: string } {
  if (min < 60) return { value: String(min), unit: 'min' };
  if (min >= 24 * 60) {
    const d = Math.floor(min / (24 * 60));
    return { value: String(d), unit: d === 1 ? 'day' : 'days' };
  }
  const h = Math.floor(min / 60); const m = min % 60;
  return { value: m ? `${h}h ${String(m).padStart(2, '0')}` : `${h}h`, unit: '' };
}

/** Post-menopause with a period logged in the last 12 months: bleeding
 *  after menopause should be checked, so Home says that instead of the
 *  "12 months in a row marks menopause" countdown. */
// QA 2026-12-21: was "worth checking". Bleeding after menopause is a red
// flag to investigate (NICE NG12 1.5.12: suspected-cancer referral for
// endometrial cancer from 55 with post-menopausal bleeding; 1.5.14: consider
// it under 55). Medical review 2026-12-21: NG12 leaves out bleeding that can
// be attributed to HRT, and unscheduled bleeding on HRT follows the BMS
// guidance, so on HRT the text explains the expected withdrawal bleed (B1).
export const POST_MENOPAUSE_BLEED_TEXT = 'Bleeding after menopause, even spotting or just once, should be checked by your doctor soon.';
export const HRT_BLEED_TEXT = 'On HRT with a monthly progestogen, a regular bleed around the end of each pack is expected. Bleeding at other times, heavier or longer bleeds, or any bleeding after the first 6 months of continuous HRT should be checked by your doctor soon.';
export const postMenopauseBleedText = (onHrt: boolean) => (onHrt ? HRT_BLEED_TEXT : POST_MENOPAUSE_BLEED_TEXT);

/**
 * Does 12 months without a period confirm menopause for her? (Medical
 * review 2026-12-21, NICE NG23 1.3.1/1.3.2/1.3.6.) Not on hormonal
 * contraception or a hormonal coil, which can stop periods; under 40 it is a
 * reason to see a doctor (possible premature ovarian insufficiency); from 40
 * to 45 a doctor may confirm it with an FSH test.
 */
export const CONTRACEPTION_12M_TEXT = 'Hormonal contraception, a hormonal coil or progestogen tablets can stop periods, so 12 months without one does not confirm menopause. Ask your doctor.';
export const CONTRACEPTION_GAP_TEXT = 'Hormonal contraception, a hormonal coil or progestogen tablets can stop periods or make them irregular, so a gap without one does not show your stage. Ask your doctor.';
// Re-review 2026-12-21 B2: NICE NG23 1.7.2 diagnoses premature ovarian
// insufficiency under 40 on no or infrequent periods plus a raised FSH on 2
// samples 4-6 weeks apart (1.7.3: not one test), so this shows from 60 days.
export const UNDER_40_TEXT = 'Under 40, missed or infrequent periods are a reason to see your doctor: it can be premature ovarian insufficiency, which needs its own care.';
export const ON_HRT_STAGE_TEXT = 'On HRT, your bleeds are withdrawal bleeds, so they cannot show your stage.';
/** Under 40: missed or infrequent periods are a reason to see a doctor (NG23 1.7.2). */
export const under40 = (age: number | null | undefined) => typeof age === 'number' && age < 40;
export const AGE_40_45_TEXT = 'Between 40 and 45, your doctor may confirm menopause with an FSH blood test.';
/**
 * Home hero, under 12 months: the note that replaces "N months without a
 * period; 12 in a row marks menopause", or null. On HRT (Menopause mode) the
 * bleeds are withdrawal bleeds; with contraception from 2 months the gap text;
 * under 40 from 2 months the POI text (NG23 1.7.2).
 */
export function menopauseHeroNote(o: { months: number | null; mode: string; onHrt: boolean; contraception: string | null; age: number | null | undefined }): string | null {
  if (o.months == null || o.months >= 12) return null;
  if (o.onHrt && o.mode !== 'post-menopause') return ON_HRT_STAGE_TEXT;
  if (o.months < 2) return null;
  if (o.contraception) return CONTRACEPTION_GAP_TEXT;
  if (under40(o.age)) return UNDER_40_TEXT;
  return null;
}

export function menopauseConfirmation(o: { age?: number | null; contraception?: string | null }): { reached: boolean; note: string | null } {
  if (o.contraception) return { reached: false, note: CONTRACEPTION_12M_TEXT };
  if (typeof o.age === 'number' && o.age < 40) return { reached: false, note: UNDER_40_TEXT };
  // FSH note only under 45: from 45 no test is needed (NG23 1.3.1, re-review point 4).
  if (typeof o.age === 'number' && o.age < 45) return { reached: true, note: AGE_40_45_TEXT };
  return { reached: true, note: null };
}
export function postMenopauseBleed(mode: string, months: number | null): boolean {
  return mode === 'post-menopause' && months != null && months < 12;
}

/** Day of life, birth day = day 0 (same count as "N weeks old"; src/lib/babyAge.ts). */
export function dayOfLife(birthDate: string | null | undefined, now: Date): number | null {
  return babyAgeDays(birthDate, now);
}

// ---- Cycle dial (period / conception) -------------------------------------

export interface CycleDialData {
  day: number; // 1-based day of the current cycle
  length: number;
  periodDays: number;
  ovulationDay: number; // 1-based
  fertileStart: number; // 1-based, inclusive
  fertileEnd: number; // = ovulation day + 1 (egg survives ~1 day)
  phase: 'period' | 'follicular' | 'fertile' | 'luteal' | 'pms';
  daysToPeriod: number;
  nextPeriod: Date;
  daysToFertile: number | null; // null once the window has passed this cycle
}

export function cycleDial(lastStart: Date, cycleLength: number, now: Date, periodDays = 5, ovulationDayOverride?: number): CycleDialData {
  const length = Math.max(15, Math.min(60, Math.round(cycleLength)));
  const start = new Date(lastStart.getFullYear(), lastStart.getMonth(), lastStart.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Calendar days (lib/calendarDays): 24-hour steps counted every day after
  // the March clock change one short.
  const elapsed = calendarDaysBetween(start, today);
  const day = (((elapsed % length) + length) % length) + 1;
  // Her own ovulation day when the prediction knows it (LH / temperature /
  // learned luteal length); otherwise the textbook 14 days before the period.
  const ovulationDay = Math.max(periodDays + 1, Math.min(length - 1, Math.round(ovulationDayOverride ?? length - 14)));
  const fertileStart = Math.max(periodDays + 1, ovulationDay - 5);
  const fertileEnd = Math.min(length, ovulationDay + 1);
  let phase: CycleDialData['phase'] = 'luteal';
  if (day <= periodDays) phase = 'period';
  else if (day < fertileStart) phase = 'follicular';
  else if (day <= fertileEnd) phase = 'fertile';
  else if (day > length - 5) phase = 'pms';
  const daysToPeriod = length - day + 1;
  const nextPeriod = new Date(today.getFullYear(), today.getMonth(), today.getDate() + daysToPeriod);
  return {
    day, length, periodDays, ovulationDay, fertileStart, fertileEnd, phase, daysToPeriod, nextPeriod,
    daysToFertile: day < fertileStart ? fertileStart - day : day <= fertileEnd ? 0 : null,
  };
}

// ---- Pill ring (contraception) --------------------------------------------

export type PillMark = 'taken' | 'late' | 'missed' | 'none' | 'future';

export interface PillRing {
  packDay: number | null; // 1-28 when the pack start is known
  pills: { index: number; date: string; mark: PillMark; placebo: boolean; today: boolean }[];
  streak: number;
  todayMark: PillMark;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Parse "Pill: on-time|late|missed" out of a daily-signal note. */
export function pillFromNotes(notes: string | null | undefined): 'taken' | 'late' | 'missed' | null {
  const m = (notes ?? '').match(/Pill:\s*(on-time|late|missed)/i);
  if (!m) return null;
  const s = m[1].toLowerCase();
  return s === 'on-time' ? 'taken' : (s as 'late' | 'missed');
}

/**
 * 28 pills. With a known pack start the ring is the current pack (days
 * after lastHormoneDay are the break / placebo days: 22-28 for 21/7, 25-28
 * for 24/4, none for mini-pills taken every day; lib/pillLog.ts
 * lastHormonePillDay); without one it is the last 28 days ending today.
 */
export function pillRing(byDate: Map<string, 'taken' | 'late' | 'missed'>, packStart: string | null, now: Date, lastHormoneDay = 21): PillRing {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let packDay: number | null = null;
  let first: Date;
  if (packStart) {
    const ps = new Date(`${packStart.slice(0, 10)}T00:00:00`);
    const days = calendarDaysBetween(ps, today);
    if (Number.isFinite(days) && days >= 0) {
      packDay = (days % 28) + 1;
      first = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (packDay - 1));
    } else {
      first = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 27);
    }
  } else {
    first = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 27);
  }
  const pills = Array.from({ length: 28 }, (_, i) => {
    const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
    const key = ymd(d);
    const isToday = key === ymd(today);
    const future = d.getTime() > today.getTime();
    return {
      index: i + 1,
      date: key,
      mark: (future ? 'future' : byDate.get(key) ?? 'none') as PillMark,
      placebo: packDay != null && i >= lastHormoneDay,
      today: isToday,
    };
  });
  let streak = 0;
  for (let i = 0; i < 400; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const s = byDate.get(ymd(d));
    if (!s || s === 'missed') { if (i === 0 && !s) continue; break; }
    streak++;
  }
  return { packDay, pills, streak, todayMark: byDate.get(ymd(today)) ?? 'none' };
}

// ---- Menopause body map ---------------------------------------------------

/** Hot flushes logged in daily-signal notes ("Hot flashes: N"). */
export function hotFlushes(signals: { signal_date: string; notes: string | null }[], now: Date): { today: number | null; total7: number; daysLogged7: number } {
  const todayKey = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
  let today: number | null = null; let total7 = 0; let daysLogged7 = 0;
  for (const s of signals) {
    const m = (s.notes ?? '').match(/Hot flashes:\s*(\d+)/i);
    if (!m) continue;
    const n = parseInt(m[1], 10);
    const key = String(s.signal_date).slice(0, 10);
    const t = new Date(`${key}T00:00:00`).getTime();
    if (key === todayKey) today = n;
    if (t >= weekAgo && t <= now.getTime()) { total7 += n; daysLogged7 += 1; }
  }
  return { today, total7, daysLogged7 };
}

/** Whole months from a stored last-period day ('yyyy-MM-dd') to today, counted on local days. */
// One 12-month rule (review point 4): calendar months, as straw10Stage.
export function lastPeriodMonths(lastStart: string | null | undefined, now: Date): number | null {
  const d = localDay(lastStart);
  return d ? Math.max(0, differenceInMonths(now, d)) : null;
}

/** Whole months between the last period start and today. */
export function monthsSince(lastStart: Date | null, now: Date): number | null {
  if (!lastStart) return null;
  let m = (now.getFullYear() - lastStart.getFullYear()) * 12 + (now.getMonth() - lastStart.getMonth());
  if (now.getDate() < lastStart.getDate()) m -= 1;
  return Math.max(0, m);
}
