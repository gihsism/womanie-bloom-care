import { differenceInDays, differenceInMonths, parseISO } from 'date-fns';

// STRAW+10 staging for the Menopause and After-menopause stage pages
// (PerimenopauseStageCard). Pure, so the rules are testable.
//
// QA 2026-12-10 (Alena's decision): "cycles are still regular" (-3b) is
//  - never shown on After menopause: it contradicts the stage she chose;
//  - shown on Menopause only from 3 logged periods on, when the gaps
//    between them were actually measured. One period says nothing about
//    regularity.

export type Straw10Stage =
  | '-3b' // late reproductive: regular cycles, possibly subtle changes
  | '-2'  // early transition: >=7d SD variability in cycle length
  | '-1'  // late transition: >=60d cycle gap
  | '+1a' // early postmenopause: 0-12mo since FMP (final menstrual period)
  | '+1b' // early postmenopause: 1-6yr since FMP
  | 'too-few' // menopause page, fewer than 3 logged periods
  | 'recent-bleed' // after-menopause page, a period logged in the last 12 months
  | 'unknown';

/** Logged periods needed before cycles can be called regular. */
export const MIN_PERIODS_FOR_REGULAR = 3;

export interface Straw10Result {
  stage: Straw10Stage;
  rationale: string;
  monthsSinceLastPeriod: number | null;
}

export function straw10Stage(
  records: Array<{ period_start_date: string }>,
  opts: { menopausalFsh: boolean; mode: string; now?: Date },
): Straw10Result {
  const now = opts.now ?? new Date();
  const post = opts.mode === 'post-menopause';
  const sorted = [...records]
    .filter(r => !Number.isNaN(Date.parse(r.period_start_date)))
    .sort((a, b) => Date.parse(a.period_start_date) - Date.parse(b.period_start_date));

  const lastPeriod = sorted.length > 0 ? sorted[sorted.length - 1] : null;
  const monthsSince = lastPeriod ? differenceInMonths(now, parseISO(lastPeriod.period_start_date)) : null;

  // Postmenopausal FSH (>25 IU/L) is the cleanest signal of having
  // crossed the FMP. If we also see no period for 12+ months, +1a;
  // if 1-6 years, +1b.
  if (opts.menopausalFsh && monthsSince !== null) {
    if (monthsSince >= 12 && monthsSince <= 72) {
      return {
        stage: monthsSince <= 12 ? '+1a' : '+1b',
        rationale: `FSH in menopausal range and last logged period ${monthsSince} months ago.`,
        monthsSinceLastPeriod: monthsSince,
      };
    }
    if (monthsSince >= 0 && monthsSince < 12) {
      return {
        stage: '+1a',
        rationale: `FSH in menopausal range and last logged period only ${monthsSince} months ago.`,
        monthsSinceLastPeriod: monthsSince,
      };
    }
  }

  // No-period-for-12-months rule (FMP confirmed retrospectively).
  // Boundary mirrors the FSH path: ≤12 months → +1a (first year), 13-72 → +1b (1-6 years).
  if (monthsSince !== null && monthsSince >= 12) {
    return {
      stage: monthsSince <= 12 ? '+1a' : '+1b',
      rationale: `${monthsSince} months since your last logged period meets the 12-month definition of menopause.`,
      monthsSinceLastPeriod: monthsSince,
    };
  }

  // Cycle gaps between logged periods (needs 3 periods = 2 gaps).
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const g = differenceInDays(parseISO(sorted[i].period_start_date), parseISO(sorted[i - 1].period_start_date));
    if (g > 0 && g < 200) gaps.push(g);
  }
  const enough = sorted.length >= MIN_PERIODS_FOR_REGULAR && gaps.length >= MIN_PERIODS_FOR_REGULAR - 1;

  if (enough) {
    const maxGap = Math.max(...gaps);
    if (maxGap >= 60) {
      return {
        stage: '-1',
        rationale: `Recent cycle gap of ${maxGap} days meets the 60-day threshold for late menopausal transition.`,
        monthsSinceLastPeriod: monthsSince,
      };
    }
    const mean = gaps.reduce((s, v) => s + v, 0) / gaps.length;
    const sd = Math.sqrt(gaps.map(v => (v - mean) ** 2).reduce((s, v) => s + v, 0) / gaps.length);
    if (sd >= 7) {
      return {
        stage: '-2',
        rationale: `Cycle length variability is ±${sd.toFixed(0)} days (≥7d threshold for early transition).`,
        monthsSinceLastPeriod: monthsSince,
      };
    }
  }

  if (sorted.length > 0 && post) {
    // She chose After menopause but logged a period in the last 12 months:
    // never "cycles are still regular"; say what Home says about it.
    return {
      stage: 'recent-bleed',
      rationale: `Your last logged period was ${monthsSince === 0 ? 'less than a month' : `${monthsSince} month${monthsSince === 1 ? '' : 's'}`} ago. Menopause is counted from 12 months without a period.`,
      monthsSinceLastPeriod: monthsSince,
    };
  }
  if (enough) {
    return {
      stage: '-3b',
      rationale: 'Cycles are still in the regular range. Hormone shifts may still be detectable in labs.',
      monthsSinceLastPeriod: monthsSince,
    };
  }
  if (sorted.length > 0) {
    return {
      stage: 'too-few',
      rationale: `${sorted.length} logged period${sorted.length === 1 ? '' : 's'} so far; ${MIN_PERIODS_FOR_REGULAR} are needed to see how regular your cycles are.`,
      monthsSinceLastPeriod: monthsSince,
    };
  }
  return {
    stage: 'unknown',
    rationale: 'Add at least one period entry (or an estimated last-period date) to enable staging.',
    monthsSinceLastPeriod: monthsSince,
  };
}
