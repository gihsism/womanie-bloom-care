// Today's log (DailyLogging) -> a period start. Home's "Period N days
// late? Log it if it started" row and the "period late" card open today's
// log, whose only period field is the flow. Saving a flow used to write a
// note and nothing else, so no period was logged: the late row stayed,
// the dial kept counting and the prediction never moved.
//
// Rule (pure, unit-tested): a light, medium or heavy flow logged in the
// cycle stages starts a period today, unless a period already started in
// the last PERIOD_START_GAP_DAYS days (she is logging day 2, 3 ... of the
// same one). Spotting never starts a period, and nothing happens in the
// other stages (bleeding on the pill or after birth is not a cycle).

export const PERIOD_START_GAP_DAYS = 15;
const CYCLE_STAGES: readonly string[] = ['menstrual-cycle', 'conception'];
const STARTING_FLOWS: readonly string[] = ['light', 'medium', 'heavy'];

export interface LatestPeriodRow {
  period_start_date: string;
  period_end_date: string | null;
  cycle_length: number | string | null;
}

function dayNumber(raw: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : null;
}

/** Same 15-60 day bounds as usableCycleLength (hooks/useStageProfile); otherwise 28. */
function cycleLengthFrom(raw: unknown): number {
  const n = Number(raw);
  return raw != null && raw !== '' && Number.isFinite(n) && n >= 15 && n <= 60 ? Math.round(n) : 28;
}

export function periodStartFromFlow({ mode, flow, today, latest }: {
  mode: string | null | undefined;
  flow: string;
  /** Her local day, 'YYYY-MM-DD'. */
  today: string;
  latest: LatestPeriodRow | null;
}): { start: string; cycleLength: number } | null {
  if (!mode || !CYCLE_STAGES.includes(mode) || !STARTING_FLOWS.includes(flow)) return null;
  const t = dayNumber(today);
  if (t == null) return null;
  if (latest) {
    const last = dayNumber(String(latest.period_start_date));
    if (last != null && t - last < PERIOD_START_GAP_DAYS) return null;
  }
  return { start: today, cycleLength: cycleLengthFrom(latest?.cycle_length) };
}
