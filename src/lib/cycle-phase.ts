// Shared cycle-phase computation.
//
// Turns a short history of logged periods into a coarse, conservative
// description of where the user is in their cycle right now — used to
// ground the AI doctor's answers ("why am I so bloated this week?") in
// the actual phase rather than asking the user to repeat herself.
//
// Deliberately conservative: null without data or with a future start;
// past the expected start it says she is late (up to 14 days, as Home),
// beyond that only "no period logged for N days". Never a phase rolled on
// from a prediction she has not confirmed: a stale or invented phase sent
// to a medical assistant is worse than none (QA 2026-12-21).

import { differenceInCalendarDays } from 'date-fns';
import { localDay } from './localDay';
import { LATE_PERIOD_STAGES, NO_PERIOD_LINE_MAX_DAYS, periodTiming, storedCycleLength } from './periodLate';

export interface PeriodInput {
  period_start_date: string;
  cycle_length: number | null;
}

export type CyclePhase =
  | 'menstrual'
  | 'follicular'
  | 'ovulation'
  | 'luteal'
  | 'late-luteal'
  // Past the expected start, up to MAX_LATE_DAYS (14) days, as Home.
  | 'late'
  // More than 14 days late: no period logged for a while; no prediction.
  | 'no-recent-period';

export interface CyclePhaseResult {
  phase: CyclePhase;
  // Days until the next predicted period start (0 = predicted today).
  daysToNextPeriod: number;
  // Days since the last logged period start.
  daysSinceLastPeriod: number;
  cycleLength: number;
  // A one-line, human-readable summary safe to drop into a prompt.
  summary: string;
}

const PMS_WINDOW_LEN = 5;
const MENSTRUAL_LEN = 5;

const PHASE_NOTE: Record<CyclePhase, string> = {
  menstrual: 'menstrual phase',
  follicular: 'follicular phase',
  ovulation: 'ovulation window',
  luteal: 'luteal phase',
  'late-luteal': 'late-luteal / PMS window',
  late: 'period late',
  'no-recent-period': 'no recent period logged',
};


/**
 * Compute the current cycle phase from a list of recent periods.
 * `now` is injectable for testing/determinism; defaults to the caller's
 * supplied value (callers pass Date.now()-derived values).
 *
 * Returns null when no reliable prediction can be made.
 */
export interface CyclePhaseOptions {
  /** Her life stage. "Late" and "no period logged" only for 'menstrual-cycle' / 'conception'. */
  lifeStage?: string | null;
  /** CyclePrediction.predictedPeriodStart when periodFromOvulation: the period this cycle's ovulation points to. */
  periodFromOvulation?: Date | null;
}

export function computeCyclePhase(
  periods: PeriodInput[],
  nowMs: number,
  { lifeStage = null, periodFromOvulation = null }: CyclePhaseOptions = {},
): CyclePhaseResult | null {
  if (!periods || periods.length === 0) return null;

  const sorted = [...periods].sort(
    (a, b) => Date.parse(b.period_start_date) - Date.parse(a.period_start_date),
  );

  // The same stored length Home and the cycle calendar read "late" from
  // (storedCycleLength: 15-90 days, else 28), so the three cannot disagree
  // (QA 2026-12-21).
  // A period this cycle's ovulation moved later is the expected one, as on
  // Home and the calendar (lib/periodLate.ts).
  const lastStart = localDay(sorted[0].period_start_date);
  const fromOvLen = lastStart && periodFromOvulation ? differenceInCalendarDays(periodFromOvulation, lastStart) : null;
  const cycleLength = fromOvLen != null && fromOvLen >= 15 && fromOvLen <= 90 ? fromOvLen : storedCycleLength(sorted[0].cycle_length);
  // Local calendar days, not ms to UTC midnight (QA 2026-12-21): that put
  // the cycle day one behind after local midnight east of UTC and one
  // ahead in the evening west of it.
  const timing = periodTiming(sorted[0].period_start_date, cycleLength, new Date(nowMs));
  if (!timing) return null;
  const daysSinceLastPeriod = timing.daysSince;
  // Future-dated or absurd input → bail.
  if (daysSinceLastPeriod < 0) return null;
  // "Late" and "no period logged" only where a monthly period is expected
  // (tracking, trying to conceive). In perimenopause, on a hormonal IUD or
  // in IVF a missing period is no news and the line would mislead; the
  // server enforces the same (api/_lib/chat-context.ts). After 90 days
  // nothing at all (QA 2026-12-21).
  const pastExpected = timing.stale || daysSinceLastPeriod >= cycleLength;
  if (pastExpected && !LATE_PERIOD_STAGES.includes(lifeStage ?? '')) return null;
  if (daysSinceLastPeriod >= NO_PERIOD_LINE_MAX_DAYS) return null;

  // More than 14 days past the expected start: say so plainly rather than
  // invent a phase from a wrapped prediction (she may also have stopped logging).
  if (timing.stale) {
    return {
      phase: 'no-recent-period',
      daysToNextPeriod: 0,
      daysSinceLastPeriod,
      cycleLength,
      summary: `No period logged for ${daysSinceLastPeriod} days (stored cycle ~${cycleLength} days); she may be late or may have stopped logging`,
    };
  }
  // Past the predicted day with no new period logged: she is late, not on
  // day 1-7 of a new cycle. The % wrap told the AI "Currently menstruating"
  // (QA 2026-12-21).
  if (daysSinceLastPeriod >= cycleLength) {
    const lateBy = daysSinceLastPeriod - cycleLength;
    const when = lateBy === 0 ? 'today' : `${lateBy} day${lateBy === 1 ? '' : 's'} ago`;
    return {
      phase: lateBy === 0 ? 'late-luteal' : 'late',
      daysToNextPeriod: 0,
      daysSinceLastPeriod,
      cycleLength,
      summary: `Cycle day ${daysSinceLastPeriod + 1}; next period was predicted ${when} (~${cycleLength}-day cycle) and has not been logged yet`,
    };
  }

  // Days into the current cycle, and days until the next predicted start.
  const cycleDay = daysSinceLastPeriod;
  const daysToNextPeriod = cycleLength - cycleDay;

  const ovulationDay = cycleLength - 14; // luteal phase is ~14 days

  let phase: CyclePhase;
  if (cycleDay < MENSTRUAL_LEN) {
    phase = 'menstrual';
  } else if (daysToNextPeriod <= PMS_WINDOW_LEN) {
    phase = 'late-luteal';
  } else if (cycleDay >= ovulationDay - 1 && cycleDay <= ovulationDay + 1) {
    phase = 'ovulation';
  } else if (cycleDay < ovulationDay) {
    phase = 'follicular';
  } else {
    phase = 'luteal';
  }

  const summary =
    phase === 'menstrual'
      ? `Currently menstruating (cycle day ${cycleDay + 1}, ~${cycleLength}-day cycle)`
      : `Cycle day ${cycleDay + 1} of ~${cycleLength}, ${PHASE_NOTE[phase]}, next period predicted in ~${daysToNextPeriod} day${daysToNextPeriod === 1 ? '' : 's'}`;

  return { phase, daysToNextPeriod, daysSinceLastPeriod, cycleLength, summary };
}
