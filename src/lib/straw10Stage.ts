import { differenceInCalendarDays, differenceInDays, differenceInMonths, parseISO } from 'date-fns';

// STRAW+10 staging for the Menopause and After-menopause stage pages
// (PerimenopauseStageCard). Pure, so the rules are testable.
//
// QA 2026-12-10 (Alena's decision): "cycles are still regular" (-3b) is
//  - never shown on After menopause: it contradicts the stage she chose;
//  - shown on Menopause only from 3 logged periods on, when the gaps
//    between them were actually measured. One period says nothing about
//    regularity.
//
// QA 2026-12-21 (docs/qa-2026-12-21-menopause.md), against the STRAW+10
// table (Harlow et al., Menopause 2012;19:387-395):
//  - "-1 late transition: interval of amenorrhea >= 60 days; FSH > 25 IU/L".
//    A high FSH with a period in the last 12 months is therefore -1, not
//    postmenopause (the final period is only known after 12 months), and
//    the 60 days count for the stretch running now, not only between two
//    logged periods. Gaps up to a year count (they were cut at 200 days).
//  - "+1a 1 year, +1b 1 year, +1c 3-6 years, +2 remaining lifespan": +1b
//    is the second year only; +1c runs to 5-8 years, +2 after (8+ years
//    here, so +2 is never called early).
//  - a bleed after 12+ months without one is bleeding after menopause, on
//    either page; on After menopause any period in the last 12 months says
//    what Home says (bodyMap.postMenopauseBleed), before any gap analysis.

export type Straw10Stage =
  | '-3b' // late reproductive: regular cycles, possibly subtle changes
  | '-2'  // early transition: >=7d SD variability in cycle length
  | '-1'  // late transition: >=60d cycle gap
  | '+1a' // early postmenopause: 0-12mo since FMP (final menstrual period)
  | '+1b' // early postmenopause: second year after the FMP
  | '+1c' // early postmenopause: year 3 to about 5-8 after the FMP
  | '+2'  // late postmenopause: here from 8 years after the FMP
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

/** Months 12+ after the last period → the STRAW+10 postmenopause sub-stage. */
function postStage(months: number): Straw10Stage {
  if (months <= 12) return '+1a';
  if (months <= 24) return '+1b';
  if (months <= 96) return '+1c';
  return '+2';
}

/** Days with no period that mark the late transition (STRAW+10 -1). */
export const LATE_TRANSITION_GAP_DAYS = 60;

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
  const lastDate = lastPeriod ? parseISO(lastPeriod.period_start_date) : null;
  const monthsSince = lastDate ? differenceInMonths(now, lastDate) : null;
  const daysSince = lastDate ? differenceInCalendarDays(now, lastDate) : null;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

  // A bleed after 12+ months without one: bleeding after menopause.
  if (monthsSince !== null && monthsSince < 12 && sorted.length >= 2 && lastDate) {
    const gapMonths = differenceInMonths(lastDate, parseISO(sorted[sorted.length - 2].period_start_date));
    if (gapMonths >= 12) {
      return {
        stage: 'recent-bleed',
        rationale: `Your last logged period came after ${gapMonths} months without one. If you really had no period in between, this counts as bleeding after menopause.`,
        monthsSinceLastPeriod: monthsSince,
      };
    }
  }

  // No period for 12+ months: the final period is confirmed (retrospectively).
  if (monthsSince !== null && monthsSince >= 12) {
    return {
      stage: postStage(monthsSince),
      rationale: `${monthsSince} months since your last logged period${opts.menopausalFsh ? ', and FSH in the menopausal range' : ''}. If you have had no period since (not just none logged), that meets the 12-month definition of menopause.`,
      monthsSinceLastPeriod: monthsSince,
    };
  }

  if (sorted.length > 0 && post) {
    // She chose After menopause but logged a period in the last 12 months:
    // never "cycles are still regular"; say what Home says about it.
    return {
      stage: 'recent-bleed',
      rationale: `Your last logged period was ${monthsSince === 0 ? 'less than a month' : plural(monthsSince ?? 0, 'month')} ago. Menopause is counted from 12 months without a period.`,
      monthsSinceLastPeriod: monthsSince,
    };
  }

  // FSH > 25 IU/L is a late-transition marker; the final period is only known after 12 months.
  if (opts.menopausalFsh && monthsSince !== null) {
    return {
      stage: '-1',
      rationale: `FSH in the menopausal range (above 25 IU/L) and last logged period ${monthsSince === 0 ? 'less than a month' : plural(monthsSince, 'month')} ago. FSH goes up and down in these years; menopause is confirmed only after 12 months without a period.`,
      monthsSinceLastPeriod: monthsSince,
    };
  }

  // The stretch running now: 60+ days with no period logged.
  if (daysSince !== null && daysSince >= LATE_TRANSITION_GAP_DAYS) {
    return {
      stage: '-1',
      rationale: `No period logged for ${daysSince} days. If you have had none since, that is a gap of 60+ days, the STRAW+10 marker of the late menopausal transition.`,
      monthsSinceLastPeriod: monthsSince,
    };
  }

  // Cycle gaps between logged periods (needs 3 periods = 2 gaps). A gap of
  // a year or more is a break in logging, not a cycle.
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const g = differenceInDays(parseISO(sorted[i].period_start_date), parseISO(sorted[i - 1].period_start_date));
    if (g > 0 && g < 365) gaps.push(g);
  }
  const enough = sorted.length >= MIN_PERIODS_FOR_REGULAR && gaps.length >= MIN_PERIODS_FOR_REGULAR - 1;
  const maxGap = gaps.length ? Math.max(...gaps) : 0;

  if (maxGap >= LATE_TRANSITION_GAP_DAYS) {
    return {
      stage: '-1',
      rationale: `Recent cycle gap of ${maxGap} days meets the 60-day threshold for late menopausal transition.`,
      monthsSinceLastPeriod: monthsSince,
    };
  }

  if (enough) {
    const mean = gaps.reduce((s, v) => s + v, 0) / gaps.length;
    const sd = Math.sqrt(gaps.map(v => (v - mean) ** 2).reduce((s, v) => s + v, 0) / gaps.length);
    if (sd >= 7) {
      return {
        stage: '-2',
        rationale: `Cycle length variability is ±${sd.toFixed(0)} days (≥7d threshold for early transition).`,
        monthsSinceLastPeriod: monthsSince,
      };
    }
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
