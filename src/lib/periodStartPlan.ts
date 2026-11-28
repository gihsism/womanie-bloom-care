import { PERIOD_START_GAP_DAYS } from './periodFromFlow';

// Calendar -> "My period started" on a day: what to write. Pure, so the
// rules are unit-tested.
//
// - A period that is now her latest is saved open (no end), as before; she
//   confirms the end later.
// - A period added before a later logged one (a month she forgot) gets her
//   usual length, ending at the latest the day before the next one. Saved
//   open, it became the "active" period: the calendar said "Period is
//   active" from months ago and hid "My period started" for every day.
// - An open period from before the new start (she never ended it) is
//   closed at her usual length, the days the calendar already showed.

interface Row { period_start_date: string; period_end_date: string | null }

const DAY = 86_400_000;
function dayNum(raw: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY : NaN;
}
function dayStr(n: number): string {
  return new Date(n * DAY).toISOString().slice(0, 10);
}

export function planPeriodStart({ date, records, periodLength }: {
  /** The tapped day, 'YYYY-MM-DD'. */
  date: string;
  records: readonly Row[];
  periodLength: number;
}): { end: string | null; close: Array<{ start: string; end: string }> } {
  const d = dayNum(date);
  const len = Math.max(1, Math.round(periodLength) || 5);
  const later = records.map(r => dayNum(String(r.period_start_date))).filter(s => s > d);
  const end = later.length ? dayStr(Math.min(d + len - 1, Math.min(...later) - 1)) : null;
  const close = records
    .filter(r => r.period_end_date == null && dayNum(String(r.period_start_date)) < d)
    .map(r => {
      const s = dayNum(String(r.period_start_date));
      return { start: dayStr(s), end: dayStr(Math.min(s + len - 1, d - 1)) };
    });
  return { end, close };
}

/**
 * "My period started" on `date` while a period is open from `activeStart`:
 * not during that period, but again from a cycle after it began (she forgot
 * to end it) and on an earlier month she forgot to log.
 */
export function canStartPeriodOn(date: string, activeStart: string | null | undefined): boolean {
  if (!activeStart) return true;
  return Math.abs(dayNum(date) - dayNum(String(activeStart))) >= PERIOD_START_GAP_DAYS;
}
