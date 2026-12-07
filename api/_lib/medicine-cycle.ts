// Medicines taken only on some days of the cycle: during the period
// (e.g. a painkiller or iron), in the second half (e.g. cyclic
// progesterone or luteal-phase dosing a doctor prescribed), or on the
// cycle days her doctor gave her. Columns cycle_day_from / cycle_day_to
// on medications (migration 030); to = null means "until my next period
// starts". Pure functions; the single source for the medicine card, Home's
// Today rows and the phone-reminder sender (browser: src/lib/medicineCycle.ts).
//
// Rule of thumb when the cycle is unknown (no period logged, or the last
// start is long ago): remind as every day. A missed reminder is worse
// than an extra one.

export interface CycleSchedule {
  cycle_day_from?: number | null;
  cycle_day_to?: number | null;
}

/** Beyond this many days since the last logged start, the log is treated as stale. */
export const STALE_AFTER_DAYS = 60;

const DAY = 86_400_000;
const dayNum = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
};

const asInt = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 60 ? n : null;
};

/** The schedule as stored, cleaned: null = every day. */
export function scheduleOf(m: CycleSchedule): { from: number; to: number | null } | null {
  const from = asInt(m.cycle_day_from);
  if (from === null) return null;
  const to = asInt(m.cycle_day_to);
  return { from, to: to !== null && to >= from ? to : null };
}

/** Cycle day (1 = first day of the period) of `todayIso` (YYYY-MM-DD), from the last logged start; null when unknown or stale. */
export function cycleDayOf(lastStartIso: string | null | undefined, todayIso: string): number | null {
  if (!lastStartIso || !/^\d{4}-\d{2}-\d{2}/.test(lastStartIso) || !/^\d{4}-\d{2}-\d{2}/.test(todayIso)) return null;
  const n = dayNum(todayIso) - dayNum(lastStartIso) + 1;
  return n >= 1 && n <= STALE_AFTER_DAYS ? n : null;
}

/** Whether today is one of the medicine's days. Unknown cycle day = yes. */
export function takenOnCycleDay(m: CycleSchedule, cycleDay: number | null): boolean {
  const s = scheduleOf(m);
  if (!s || cycleDay === null) return true;
  return cycleDay >= s.from && (s.to === null || cycleDay <= s.to);
}

/** "Cycle days 1 to 5", "From cycle day 15 until your period"; null = every day. */
export function scheduleLabel(m: CycleSchedule): string | null {
  const s = scheduleOf(m);
  if (!s) return null;
  if (s.to === null) return `From cycle day ${s.from} until your period`;
  return s.from === s.to ? `Cycle day ${s.from}` : `Cycle days ${s.from} to ${s.to}`;
}
