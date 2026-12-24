// Calendar-day arithmetic on this device's calendar.
//
// Dividing a millisecond difference by 86 400 000 is wrong twice a year in
// Switzerland: the March day has 23 hours and the October day 25, so a
// span across them is an hour short or long of whole days (floor then
// counts every later day one short; stepping 24 h at a time repeats a date
// in late October). It is also wrong for a date-only string ("2027-03-14"),
// which new Date() reads as UTC midnight, an hour or two off local
// midnight. Every "days between" / "day N" in the app goes through here
// (QA round 4, 2026-12-24).

import { differenceInCalendarDays } from 'date-fns';
import { localDay } from './localDay';

export type CalendarDay = Date | string;

const asLocal = (d: CalendarDay): Date | null => {
  const out = typeof d === 'string' ? localDay(d) : d;
  return out && !Number.isNaN(out.getTime()) ? out : null;
};

/**
 * Whole calendar days from `from` to `to` (negative when `to` is earlier).
 * Dates count by their local day, whatever the time of day; a stored
 * 'YYYY-MM-DD' (or UTC-midnight timestamp) counts as that day. NaN when
 * either is unreadable.
 */
export function calendarDaysBetween(from: CalendarDay, to: CalendarDay): number {
  const a = asLocal(from);
  const b = asLocal(to);
  return a && b ? differenceInCalendarDays(b, a) : Number.NaN;
}

/** Local midnight `n` calendar days after `d` (before, when negative). */
export function addCalendarDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Day of a repeating cycle (1..length) on `now`, day 1 = `lastStart`. */
export function cycleDayOn(lastStart: CalendarDay, cycleLength: number, now: CalendarDay): number {
  const len = Math.max(1, Math.round(cycleLength));
  const elapsed = calendarDaysBetween(lastStart, now);
  return (((elapsed % len) + len) % len) + 1;
}
