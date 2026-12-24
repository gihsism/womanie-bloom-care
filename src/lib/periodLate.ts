import { differenceInCalendarDays } from 'date-fns';
import { MAX_LATE_DAYS } from './todayItems';
import { localDay } from './localDay';
import { LATE_PERIOD_144_LINE, LATE_PERIOD_TODAY_LINE } from './earlyPregnancyFlags';

// Home's "Period late?" helper card: shown when the period is several days
// past the predicted date (period tracking and trying to conceive). Pure,
// so the threshold and the wording are unit-tested.
//
// Wording rule: neutral and factual. Predictions are estimates, a home
// pregnancy test is one option if a pregnancy is possible, and "ask your
// doctor". Never a diagnosis and never a cause named as hers.
//
// LATE_HELP_FROM_DAYS: the Today row and the dial already say "Period N
// days late?" from day 1. The card adds the longer note only once the
// period is clearly later than the usual few days of variation. It stops
// at MAX_LATE_DAYS like the row: beyond that the log is likely just stale.

export const LATE_HELP_FROM_DAYS = 5;

// Red flags when a period is late (QA 2026-12-22, trying to conceive):
// the old closing line "With strong pain or heavy bleeding, get medical
// help straight away" had no number and no early-pregnancy signs. The
// lines and their sources live in lib/earlyPregnancyFlags.ts (shared with
// the pregnancy warning signs card). 144 comes first.
export { LATE_PERIOD_TODAY_LINE as PERIOD_LATE_TODAY_LINE, LATE_PERIOD_144_LINE as PERIOD_LATE_144_LINE } from './earlyPregnancyFlags';

/**
 * Trying to conceive: the card (with the red flags) from 1 day late, as
 * any late period may be an early pregnancy (review open point 2). Period
 * tracking keeps LATE_HELP_FROM_DAYS.
 */
export const CONCEPTION_LATE_HELP_FROM_DAYS = 1;
const STAGES: readonly string[] = ['menstrual-cycle', 'conception'];

export interface PeriodLateHelp {
  lateBy: number;
  title: string;
  lines: string[];
}

export function periodLateHelp(mode: string | null | undefined, periodDaysUntil: number | null | undefined): PeriodLateHelp | null {
  if (!mode || !STAGES.includes(mode) || periodDaysUntil == null) return null;
  const lateBy = -periodDaysUntil;
  const from = mode === 'conception' ? CONCEPTION_LATE_HELP_FROM_DAYS : LATE_HELP_FROM_DAYS;
  if (lateBy < from || lateBy > MAX_LATE_DAYS) return null;
  return {
    lateBy,
    title: `Your period is ${lateBy} ${lateBy === 1 ? 'day' : 'days'} later than predicted`,
    lines: [
      'Predictions are estimates. Cycles often shift by several days, for example with stress, illness, travel, or changes in sleep, exercise or weight.',
      'If you could be pregnant, a home pregnancy test is one way to find out. Tests are most reliable from the day your period was due; if the result is negative and your period still has not come, you can repeat it after a few days.',
      LATE_PERIOD_144_LINE,
      LATE_PERIOD_TODAY_LINE,
      'Ask your doctor if your period stays away, if this keeps happening, or if you are unsure what a result means.',
    ],
  };
}

/** Device key: the period start she hid the card for (it comes back next cycle). */
export const periodLateHiddenKey = (userId: string) => `womanie_period_late_hidden_${userId}`;

/**
 * The cycle length stored on her last period row. A row without one (or
 * with an unreadable value) made Home crash ("Invalid time value") and the
 * hero loop over an empty step: fall back to 28, as the stage page does.
 * The one length every "late" reads: Home (dial, Today row, this card),
 * the cycle calendar and the AI chat (QA 2026-12-21).
 */
export function storedCycleLength(raw: unknown): number {
  const n = Number(raw);
  return raw != null && raw !== '' && Number.isFinite(n) && n >= 15 && n <= 90 ? Math.round(n) : 28;
}

export interface PeriodTiming {
  /** Calendar days since her last logged start (0 = it started today). */
  daysSince: number;
  /** Days past the expected start, 1..MAX_LATE_DAYS; 0 when not late (or stale). */
  lateBy: number;
  /** More than MAX_LATE_DAYS late: "No period logged for N days", no predictions. */
  stale: boolean;
  /** Days to the expected start (0 = due today, negative = late). */
  daysUntil: number;
}

/**
 * Where she is against her expected period, in local calendar days. The
 * expected start is last logged start + stored cycle length
 * (storedCycleLength), or, when given, `ovulationBasedStart`: the start the
 * prediction worked out from an ovulation found in this cycle's LH /
 * temperature logs (CyclePrediction.ovulationBasedStart). A late ovulation
 * moves the period, so lateness then counts from that day, also once it
 * has passed (QA 2026-12-21). null for an unreadable start.
 */
export function periodTiming(
  lastStart: string,
  cycleLength: number,
  now = new Date(),
  ovulationBasedStart: Date | null = null,
): PeriodTiming | null {
  const start = localDay(lastStart);
  if (!start || !(cycleLength > 0)) return null;
  const daysSince = differenceInCalendarDays(now, start);
  const due = ovulationBasedStart ? differenceInCalendarDays(now, ovulationBasedStart) : daysSince - cycleLength;
  const stale = due > MAX_LATE_DAYS;
  return { daysSince, lateBy: due > 0 && !stale ? due : 0, stale, daysUntil: -due };
}

/**
 * Days her period is late (see periodTiming), 0 when not late or once the
 * log is clearly stale (beyond MAX_LATE_DAYS, as Home's row and dial). The
 * cycle calendar's late note read the prediction, which has already rolled
 * on to the next cycle by then, so it never showed (QA 2026-12-21).
 */
export function periodLateBy(lastStart: string | null | undefined, cycleLength: number, now = new Date(), ovulationBasedStart: Date | null = null): number {
  if (!lastStart) return 0;
  return periodTiming(lastStart, cycleLength, now, ovulationBasedStart)?.lateBy ?? 0;
}

/**
 * Home's days-to-period (Today row, this card, PMS row): the stored-length
 * count, unless the prediction moved the period from an ovulation found in
 * this cycle; then it counts to (or, once passed, from) that day, as the
 * dial, the calendar and the AI chat do (periodTiming), so none says "late"
 * while the others show a period still to come (QA 2026-12-21).
 */
export function periodDaysUntilWithOvulation(
  storedDaysUntil: number | null | undefined,
  prediction: { ovulationBasedStart: Date | null } | null,
  now = new Date(),
): number | null {
  if (storedDaysUntil == null) return null;
  if (prediction?.ovulationBasedStart) return differenceInCalendarDays(prediction.ovulationBasedStart, now);
  return storedDaysUntil;
}

/** Stages where "late" / "no period logged" is sent and shown: tracking a cycle or trying to conceive. */
export const LATE_PERIOD_STAGES: readonly string[] = ['menstrual-cycle', 'conception'];

/**
 * After this many days without a logged period the AI chat gets no cycle
 * line at all: FIGO System 1 counts 90 days without bleeding as absent
 * periods, and past that an old log says nothing about today.
 */
export const NO_PERIOD_LINE_MAX_DAYS = 90;

/**
 * More than MAX_LATE_DAYS past the expected start: Home's hero says "No
 * period logged for N days" and shows no predictions. The calendar, the
 * "Next 3 cycles" forecast and the PMS card read the prediction, which has
 * rolled on by whole cycles, so they still painted a fertile window and a
 * "period in 0 days" next to it (QA 2026-12-24). They ask this instead.
 * Same inputs as Home: newest logged start, its stored cycle length, and an
 * ovulation found this cycle (which moves the expected start).
 */
export function predictionsPaused(
  records: ReadonlyArray<{ period_start_date: string; cycle_length?: unknown }>,
  ovulationBasedStart: Date | null = null,
  now = new Date(),
): boolean {
  if (records.length === 0) return false;
  const newest = records.reduce((a, b) => (String(b.period_start_date).slice(0, 10) > String(a.period_start_date).slice(0, 10) ? b : a));
  const start = String(newest.period_start_date).slice(0, 10);
  return periodTiming(start, storedCycleLength(newest.cycle_length), now, ovulationBasedStart)?.stale ?? false;
}
