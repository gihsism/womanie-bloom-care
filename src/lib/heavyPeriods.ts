// Heavy period signs: two ticks in the daily log on bleeding days, read
// back per period together with how many days she bled. Pure functions,
// unit-tested; shown in PeriodPainCard ("Your period pain and bleeding"),
// on the visit prep sheet and in the doctor's tracking summary.
//
// The signs follow NHS "Heavy periods" (the same wording the cycle
// nutrition card already uses): changing a pad or tampon every 1-2 hours
// (or bleeding through to clothes or bedding), clots larger than about
// 2.5 cm, a period lasting more than 7 days. NICE NG88 bases the
// decision on how the bleeding affects her life, so this only suggests a
// conversation (and an iron check, as heavy periods often lower it); it
// never says she has a condition.
//
// Storage: segments in daily_health_signals.notes, like the other
// daily-log fields ("Soaked through in 2h", "Clots 2.5cm+"). Adding the
// questions to a visit uses mergePainQuestions (same merge).

import type { SignalNoteRow } from './periodPain';

export const SOAKED_SEGMENT = /^Soaked through in 2h$/i;
export const CLOTS_SEGMENT = /^Clots 2\.5cm\+$/i;
const SOAKED_RE = /Soaked through in 2h/i;
const CLOTS_RE = /Clots 2\.5cm\+/i;
const FLOW_RE = /Flow:\s*(light|medium|heavy)/i;

/** A period lasting more than this many bleeding days is a heavy-period sign (NHS). */
export const LONG_PERIOD_DAYS = 7;
/** Bleeding days counted for a period: from the day before the start up to day 14. */
const BEFORE = 1;
const WINDOW = 14;
const RECENT = 3;

export interface BleedingEntry {
  soaked: boolean;
  clots: boolean;
  /** A light, medium or heavy flow logged (spotting does not count as a bleeding day). */
  bleeding: boolean;
}

export function parseBleeding(notes: string | null | undefined): BleedingEntry {
  const n = notes ?? '';
  return { soaked: SOAKED_RE.test(n), clots: CLOTS_RE.test(n), bleeding: FLOW_RE.test(n) };
}

export function bleedingNoteParts(soaked: boolean, clots: boolean): string[] {
  return [soaked && 'Soaked through in 2h', clots && 'Clots 2.5cm+'].filter((x): x is string => !!x);
}

export interface PeriodBleeding {
  start: string;
  bleedingDays: number;
  soakedDays: number;
  clotDays: number;
  /** Which NHS signs this period showed, in words. */
  signs: string[];
}

export interface BleedingSummary {
  /** Newest first, only periods with any flow or tick logged. */
  periods: PeriodBleeding[];
  /** Of the last 3 such periods, how many showed at least one sign. */
  heavyPeriods: number;
  recentLogged: number;
  /** Signs in 2 or more of the recent periods. */
  raise: boolean;
}

const DAY = 86_400_000;
const dayNum = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
};

export function summariseBleeding(
  signals: ReadonlyArray<SignalNoteRow>,
  periodStarts: ReadonlyArray<string>,
): BleedingSummary {
  const entries = signals
    .map(s => ({ day: dayNum(s.signal_date), ...parseBleeding(s.notes) }))
    .filter(e => e.bleeding || e.soaked || e.clots);
  const starts = [...new Set(periodStarts.map(s => s.slice(0, 10)))]
    .filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s))
    .sort((a, b) => (a < b ? 1 : -1));
  const used = new Set<number>();
  const periods: PeriodBleeding[] = [];
  for (let k = 0; k < starts.length; k++) {
    const s = dayNum(starts[k]);
    // Never reach into the next (newer) period's window.
    const end = k > 0 ? Math.min(s + WINDOW, dayNum(starts[k - 1]) - BEFORE) : s + WINDOW;
    let bleedingDays = 0, soakedDays = 0, clotDays = 0;
    entries.forEach((e, i) => {
      if (used.has(i) || e.day < s - BEFORE || e.day >= end) return;
      used.add(i);
      if (e.bleeding) bleedingDays++;
      if (e.soaked) soakedDays++;
      if (e.clots) clotDays++;
    });
    if (bleedingDays + soakedDays + clotDays === 0) continue;
    const signs: string[] = [];
    if (soakedDays > 0) signs.push('soaking through within 2 hours');
    if (clotDays > 0) signs.push('clots of 2.5 cm or more');
    if (bleedingDays > LONG_PERIOD_DAYS) signs.push(`bleeding for ${bleedingDays} days`);
    periods.push({ start: starts[k], bleedingDays, soakedDays, clotDays, signs });
  }
  const recent = periods.slice(0, RECENT);
  const heavyPeriods = recent.filter(p => p.signs.length > 0).length;
  return { periods, heavyPeriods, recentLogged: recent.length, raise: heavyPeriods >= 2 };
}

/** Neutral questions for "Questions to bring". Empty when no sign was logged. */
export function bleedingQuestions(s: BleedingSummary): Array<{ id: string; text: string }> {
  if (s.heavyPeriods === 0) return [];
  const signs = [...new Set(s.periods.slice(0, RECENT).flatMap(p => p.signs.map(x => x.replace(/ for \d+ days$/, ' for more than 7 days'))))];
  const list = signs.length <= 1 ? signs.join('') : `${signs.slice(0, -1).join(', ')} and ${signs[signs.length - 1]}`;
  const where = s.recentLogged === 1 ? 'in my last period'
    : s.heavyPeriods === s.recentLogged ? `in each of my last ${s.recentLogged} periods`
      : `in ${s.heavyPeriods} of my last ${s.recentLogged} periods`;
  return [
    { id: 'bleeding:signs', text: `I logged ${list} ${where}. Could my periods be heavy, and what could be causing it?` },
    { id: 'bleeding:iron', text: 'Should we check my iron (ferritin) and blood count, because of my periods?' },
    { id: 'bleeding:options', text: 'What options are there to make my periods lighter?' },
  ];
}
