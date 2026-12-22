import { differenceInCalendarDays } from 'date-fns';
import { MAX_LATE_DAYS } from './todayItems';
import { localDay } from './localDay';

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

// Red flags when a period is late (QA 2026-12-22, trying to conceive).
// The card used to end "With strong pain or heavy bleeding, get medical
// help straight away": no number, no pregnancy-specific signs. A late
// period can be an early pregnancy, and an ectopic pregnancy shows in
// exactly these weeks. Sources (fetched 2026-12-22):
// - NHS "Ectopic pregnancy": "a missed period and other signs of
//   pregnancy", "tummy pain low down on one side", "vaginal bleeding or a
//   brown watery discharge", "pain in the tip of your shoulder",
//   "discomfort when peeing or pooing" -> "Contact your GP or call NHS 111
//   if you have a combination of any of the above symptoms and you might
//   be pregnant"; 999 for "a sharp, sudden and intense pain in your
//   tummy", "feeling very dizzy or fainting".
// - NHS "Miscarriage": 999 when pregnant with bleeding and "severe pain in
//   your tummy", "pain in your shoulder", "you feel sick, faint, dizzy or
//   lose consciousness", "the bleeding is heavy (soaking a period pad soon
//   after putting it on)".
// Triage: a late period is already one of the signs, so any one more is
// "today". NHS lists the 999 signs as "a combination"; we send any one of
// them to 144 (the Swiss emergency number), the safer reading.
export const PERIOD_LATE_TODAY_LINE =
  'If you could be pregnant and notice pain low down on one side of your tummy, pain in the tip of your shoulder, light bleeding or a brown watery discharge, or discomfort when you pee or poo, contact your doctor or gynaecologist today: these can be early signs of a pregnancy outside the womb (ectopic pregnancy) or a miscarriage.';
export const PERIOD_LATE_144_LINE =
  'Call 144 straight away with sudden or severe tummy pain, if you feel faint or very dizzy, or if you could be pregnant and are bleeding heavily (soaking a pad soon after putting it on) or have bleeding with shoulder pain.';
const STAGES: readonly string[] = ['menstrual-cycle', 'conception'];

export interface PeriodLateHelp {
  lateBy: number;
  title: string;
  lines: string[];
}

export function periodLateHelp(mode: string | null | undefined, periodDaysUntil: number | null | undefined): PeriodLateHelp | null {
  if (!mode || !STAGES.includes(mode) || periodDaysUntil == null) return null;
  const lateBy = -periodDaysUntil;
  if (lateBy < LATE_HELP_FROM_DAYS || lateBy > MAX_LATE_DAYS) return null;
  return {
    lateBy,
    title: `Your period is ${lateBy} days later than predicted`,
    lines: [
      'Predictions are estimates. Cycles often shift by several days, for example with stress, illness, travel, or changes in sleep, exercise or weight.',
      'If you could be pregnant, a home pregnancy test is one way to find out. Tests are most reliable from the day your period was due; if the result is negative and your period still has not come, you can repeat it after a few days.',
      'Ask your doctor if your period stays away, if this keeps happening, or if you are unsure what a result means.',
      PERIOD_LATE_TODAY_LINE,
      PERIOD_LATE_144_LINE,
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
