import { format } from 'date-fns';
import { WEEKDAY_DAY_MONTH_FMT } from './dateFormat';

// The accessible name of a cycle-calendar day button (CalendarGrid): the
// date, "today", what the day's colour shows (legend words; predictions
// said as estimates) and whether something is logged that day.

export type CalendarDayType =
  | 'regular' | 'period' | 'predicted-active-period' | 'predicted-period'
  | 'predicted-period-band' | 'fertile' | 'ovulation' | 'predicted-ovulation' | 'pms';

const MEANING: Record<CalendarDayType, string | null> = {
  regular: null,
  period: 'period',
  'predicted-active-period': 'period (expected)',
  'predicted-period': 'predicted period',
  'predicted-period-band': 'predicted period window',
  fertile: 'fertile window (estimate)',
  ovulation: 'ovulation',
  'predicted-ovulation': 'ovulation (estimate)',
  pms: 'PMS days (estimate)',
};

export function calendarDayLabel(date: Date, { type, isToday, logged = false, loggedKinds = [] }: { type: CalendarDayType; isToday: boolean; logged?: boolean; loggedKinds?: string[] }): string {
  const log = logged && (loggedKinds.length ? `log saved: ${loggedKinds.join(', ')}` : 'log saved');
  return [format(date, WEEKDAY_DAY_MONTH_FMT), isToday && 'today', MEANING[type], log]
    .filter(Boolean)
    .join(', ');
}
