// Shared cycle-phase computation.
//
// Turns a short history of logged periods into a coarse, conservative
// description of where the user is in their cycle right now — used to
// ground the AI doctor's answers ("why am I so bloated this week?") in
// the actual phase rather than asking the user to repeat herself.
//
// Deliberately conservative: returns null whenever the prediction would
// be unreliable (no data, implausible cycle length, or the most recent
// period is so old that we'd have to roll the prediction forward past a
// full extra cycle — i.e. the user simply stopped logging). Sending a
// stale or invented phase to a medical assistant is worse than sending
// nothing.

import { differenceInCalendarDays } from 'date-fns';
import { localDay } from './localDay';

export interface PeriodInput {
  period_start_date: string;
  cycle_length: number | null;
}

export type CyclePhase =
  | 'menstrual'
  | 'follicular'
  | 'ovulation'
  | 'luteal'
  | 'late-luteal';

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

const MIN_VALID_CYCLE = 18;
const MAX_VALID_CYCLE = 60;
const PMS_WINDOW_LEN = 5;
const MENSTRUAL_LEN = 5;

const PHASE_NOTE: Record<CyclePhase, string> = {
  menstrual: 'menstrual phase',
  follicular: 'follicular phase',
  ovulation: 'ovulation window',
  luteal: 'luteal phase',
  'late-luteal': 'late-luteal / PMS window',
};


/**
 * Compute the current cycle phase from a list of recent periods.
 * `now` is injectable for testing/determinism; defaults to the caller's
 * supplied value (callers pass Date.now()-derived values).
 *
 * Returns null when no reliable prediction can be made.
 */
export function computeCyclePhase(
  periods: PeriodInput[],
  nowMs: number,
): CyclePhaseResult | null {
  if (!periods || periods.length === 0) return null;

  const sorted = [...periods].sort(
    (a, b) => Date.parse(b.period_start_date) - Date.parse(a.period_start_date),
  );
  // Her local calendar day, not UTC midnight (QA 2026-12-21): the ms
  // difference to UTC midnight put the cycle day one behind after local
  // midnight east of UTC and one ahead in the evening west of it.
  const lastStart = localDay(sorted[0].period_start_date);
  if (!lastStart) return null;

  const cycleLength = sorted[0].cycle_length ?? 28;
  if (cycleLength < MIN_VALID_CYCLE || cycleLength > MAX_VALID_CYCLE) return null;

  const daysSinceLastPeriod = differenceInCalendarDays(new Date(nowMs), lastStart);
  // Future-dated or absurd input → bail.
  if (daysSinceLastPeriod < 0) return null;
  // If the user stopped logging more than a full cycle + grace ago, any
  // prediction would be fabricated. Stay silent.
  if (daysSinceLastPeriod > cycleLength + 7) return null;

  // Past the predicted day with no new period logged: she is late, not on
  // day 1-7 of a new cycle. The % wrap told the AI "Currently menstruating"
  // for the whole grace week (QA 2026-12-21).
  if (daysSinceLastPeriod >= cycleLength) {
    const lateBy = daysSinceLastPeriod - cycleLength;
    const when = lateBy === 0 ? 'today' : `${lateBy} day${lateBy === 1 ? '' : 's'} ago`;
    return {
      phase: 'late-luteal',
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
