import { differenceInCalendarDays, differenceInDays, differenceInMonths, parseISO } from 'date-fns';
import { CONTRACEPTION_12M_TEXT, CONTRACEPTION_GAP_TEXT, HRT_BLEED_TEXT, menopauseConfirmation, under40, UNDER_40_TEXT } from './bodyMap';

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
//
// Medical review 2026-12-21 (same doc, "Review round"):
//  - on HRT a bleed is 'bleed-on-hrt' (expected withdrawal bleed text), not
//    the red flag (B1); on the Menopause page a bleed after a 12-month gap
//    is 'gap-bleed' ("if you really had no period ..."), the gap may be a
//    break in logging (B2); After menopause keeps 'recent-bleed';
//  - hormonal contraception / coil: no postmenopause stage and no -1 from a
//    gap ('contraception'), FSH ignored on the pill / injection (NG23
//    1.3.1/1.3.2/1.3.5); 40-44 adds the FSH note (NG23 1.3.6);
//  - re-review: under 40, 60+ days, a 60+ day gap, a high FSH or 12 months
//    → 'see-doctor' (NG23 1.7.2, possible POI); on HRT the Menopause page
//    says 'on-hrt' (withdrawal bleeds are not cycles), After menopause
//    keeps 'bleed-on-hrt';
//  - only gaps ending in the last 2 years, at most the last 10, count (an
//    old pregnancy / breastfeeding gap must not lock in -1); with 2+ such
//    gaps the cycles decide and FSH is supporting text.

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
  | 'gap-bleed' // menopause page, a period after 12+ months without one logged
  | 'bleed-on-hrt' // a bleed while she takes HRT
  | 'contraception' // hormonal contraception / coil: gaps do not stage
  | 'see-doctor' // under 40, missed or infrequent periods (possible POI)
  | 'on-hrt' // menopause page on HRT: bleeds are withdrawal bleeds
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

/** Gaps that count: ending in the last 2 years, at most the last 10. */
const RECENT_GAP_DAYS = 730;
const MAX_GAPS = 10;

export interface Straw10Options {
  menopausalFsh: boolean;
  mode: string;
  now?: Date;
  /** Taking HRT now (menopauseInsights.medicineContext). */
  onHrt?: boolean;
  /** A hormonal method she uses now (menopauseInsights.ContraceptionType). */
  contraception?: 'coil' | 'progestogen-only' | 'combined-or-high-dose' | null;
  age?: number | null;
}

export function straw10Stage(
  records: Array<{ period_start_date: string }>,
  opts: Straw10Options,
): Straw10Result {
  const now = opts.now ?? new Date();
  const post = opts.mode === 'post-menopause';
  const contraception = opts.contraception ?? null;
  // NICE NG23 1.3.5: FSH says nothing on combined contraception or high-dose progestogen.
  const fsh = opts.menopausalFsh && contraception !== 'combined-or-high-dose';
  const young = under40(opts.age);
  const sorted = [...records]
    .filter(r => !Number.isNaN(Date.parse(r.period_start_date)))
    .sort((a, b) => Date.parse(a.period_start_date) - Date.parse(b.period_start_date));

  const lastPeriod = sorted.length > 0 ? sorted[sorted.length - 1] : null;
  const lastDate = lastPeriod ? parseISO(lastPeriod.period_start_date) : null;
  const monthsSince = lastDate ? differenceInMonths(now, lastDate) : null;
  const daysSince = lastDate ? differenceInCalendarDays(now, lastDate) : null;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const result = (stage: Straw10Stage, rationale: string): Straw10Result => ({ stage, rationale, monthsSinceLastPeriod: monthsSince });

  // Menopause page on HRT: the bleeds she logs are withdrawal bleeds.
  if (!post && opts.onHrt && sorted.length > 0) return result('on-hrt', HRT_BLEED_TEXT);

  // A bleed after 12+ months without one.
  if (monthsSince !== null && monthsSince < 12 && sorted.length >= 2 && lastDate) {
    const gapMonths = differenceInMonths(lastDate, parseISO(sorted[sorted.length - 2].period_start_date));
    if (gapMonths >= 12) {
      const said = `Your last logged period came after ${gapMonths} months without one.`;
      if (opts.onHrt) return result('bleed-on-hrt', `${said} You are logging HRT.`);
      if (!post && young) return result('see-doctor', `${said} ${UNDER_40_TEXT}`);
      if (post) return result('recent-bleed', `${said} If you really had no period in between, this counts as bleeding after menopause.`);
      return result('gap-bleed', `${said} The gap may also be a break in logging.`);
    }
  }

  // No period for 12+ months: the final period is confirmed (retrospectively).
  if (monthsSince !== null && monthsSince >= 12) {
    if (contraception) return result('contraception', CONTRACEPTION_12M_TEXT);
    const conf = menopauseConfirmation({ age: opts.age });
    const why = `${monthsSince} months since your last logged period${fsh ? ', and FSH in the menopausal range' : ''}.`;
    if (!conf.reached) return result('see-doctor', `${why} ${conf.note}`);
    return result(postStage(monthsSince), `${why} If you have had no period since (not just none logged), that meets the 12-month definition of menopause.${conf.note ? ` ${conf.note}` : ''}`);
  }

  if (sorted.length > 0 && post) {
    // She chose After menopause but logged a period in the last 12 months:
    // never "cycles are still regular"; say what Home says about it.
    const when = `Your last logged period was ${monthsSince === 0 ? 'less than a month' : plural(monthsSince ?? 0, 'month')} ago.`;
    if (opts.onHrt) return result('bleed-on-hrt', `${when} You are logging HRT.`);
    return result('recent-bleed', `${when} Menopause is counted from 12 months without a period.`);
  }

  const fshNote = fsh ? ' Your FSH was also in the menopausal range; FSH goes up and down in these years, and menopause is confirmed only after 12 months without a period.' : '';

  // The stretch running now: 60+ days with no period logged.
  if (daysSince !== null && daysSince >= LATE_TRANSITION_GAP_DAYS) {
    if (contraception) return result('contraception', CONTRACEPTION_GAP_TEXT);
    if (young) return result('see-doctor', `No period logged for ${daysSince} days. ${UNDER_40_TEXT}`);
    return result('-1', `No period logged for ${daysSince} days. If you have had none since, that is a gap of 60+ days, the STRAW+10 marker of the late menopausal transition.${fshNote}`);
  }

  // Cycle gaps between logged periods, ending in the last 2 years (at most
  // the last 10). A gap of a year or more is a break in logging, not a cycle.
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const end = parseISO(sorted[i].period_start_date);
    const g = differenceInDays(end, parseISO(sorted[i - 1].period_start_date));
    if (g > 0 && g < 365 && differenceInCalendarDays(now, end) <= RECENT_GAP_DAYS) gaps.push(g);
  }
  const recent = gaps.slice(-MAX_GAPS);
  const enough = recent.length >= MIN_PERIODS_FOR_REGULAR - 1;
  const maxGap = recent.length ? Math.max(...recent) : 0;

  if (maxGap >= LATE_TRANSITION_GAP_DAYS) {
    if (contraception) return result('contraception', CONTRACEPTION_GAP_TEXT);
    if (young) return result('see-doctor', `Recent cycle gap of ${maxGap} days. ${UNDER_40_TEXT}`);
    return result('-1', `Recent cycle gap of ${maxGap} days meets the 60-day threshold for late menopausal transition.${fshNote}`);
  }

  if (enough) {
    // Her cycles decide; FSH is supporting text.
    const mean = recent.reduce((s, v) => s + v, 0) / recent.length;
    const sd = Math.sqrt(recent.map(v => (v - mean) ** 2).reduce((s, v) => s + v, 0) / recent.length);
    if (sd >= 7) return result('-2', `Cycle length variability is ±${sd.toFixed(0)} days (≥7d threshold for early transition).${fshNote}`);
    return result('-3b', `Cycles are still in the regular range. Hormone shifts may still be detectable in labs.${fsh ? ' Your FSH was in the menopausal range; FSH goes up and down in these years, so your cycles decide the stage here.' : ''}`);
  }

  // Too few recent cycles: a high FSH is a late-transition marker.
  if (fsh && monthsSince !== null) {
    if (young) return result('see-doctor', `FSH in the menopausal range. ${UNDER_40_TEXT} One FSH test is not enough to tell; your doctor would repeat it.`);
    return result('-1', `FSH in the menopausal range (above 25 IU/L) and last logged period ${monthsSince === 0 ? 'less than a month' : plural(monthsSince, 'month')} ago. FSH goes up and down in these years; menopause is confirmed only after 12 months without a period.`);
  }
  if (sorted.length > 0) {
    return result('too-few', `${sorted.length} logged period${sorted.length === 1 ? '' : 's'} so far; ${MIN_PERIODS_FOR_REGULAR} are needed to see how regular your cycles are.`);
  }
  return result('unknown', 'Add at least one period entry (or an estimated last-period date) to enable staging.');
}
