// Beta hCG after an embryo transfer: what the app says about her own blood
// results (QA 2026-12-22). Pure and unit-tested; the card is
// components/dashboard/BetaHcgTracker.tsx.
//
// The old card judged a doubling time (48-72 h "normal", up to 96 h
// "slower", above that "urgent"), with two bugs: a FALLING value was shown
// in green as "Positive - single draw" (the falling branch could never be
// reached, because no doubling time exists when the value drops), and two
// draws on the same day gave a "doubling time" of 0 hours, "Doubling
// normally". The 48-72 h window is also not the current rule.
//
// Source: NICE NG126 (updated 17 June 2026), 1.8 hCG in a pregnancy of
// unknown location (fetched 2026-12-22):
// - 1.8.5 "Take 2 serum hCG measurements as near as possible to 48 hours
//   apart (but no earlier)".
// - 1.8.7 "increase in serum hCG levels greater than 63% after 48 hours:
//   Inform her that she is likely to have a developing intrauterine
//   pregnancy (although the possibility of an ectopic pregnancy cannot be
//   excluded)", then a scan.
// - 1.8.8 "decrease ... greater than 50% after 48 hours: inform her that
//   the pregnancy is unlikely to continue but that this is not confirmed"
//   + support and counselling + "a urine pregnancy test 14 days after the
//   second serum hCG test", and "if the test is positive, she should
//   return to the early pregnancy assessment service for clinical review
//   within 24 hours".
// - 1.8.9 "decrease ... less than 50%, or an increase less than 63%, refer
//   her for clinical review ... within 24 hours".
// - 1.8.3 "place more importance on clinical symptoms than on serum hCG
//   results" (so the card always shows the early-pregnancy red flags once
//   a result is positive).
// Draws 40 to 96 hours apart are scaled to 48 hours (the same rate);
// closer or further apart, nothing is worked out (review 2026-12-22). "Below 5 is
// negative" is the usual lab cut-off; the clinic has the last word.

export interface BetaDraw {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, optional (noon when missing). */
  time: string | null;
  /** mIU/mL (= IU/L). */
  value: number;
}

export type BetaTone = 'positive' | 'caution' | 'flat' | 'info';

export interface BetaReading { tone: BetaTone; label: string; detail: string; kind: 'negative' | 'low' | 'single' | 'tooClose' | 'tooFar' | 'rising' | 'unclear' | 'falling' }

export const NICE_RISE = 0.63;
export const NICE_FALL = 0.5;
/** NICE 1.8.5: "as near as possible to 48 hours apart (but no earlier)"; review 2026-12-22: about 40 h, not 24. */
export const MIN_PAIR_HOURS = 40;
/** Further apart than about 4 days, the 48-hour scaling is no longer meaningful (review 2026-12-22 d). */
export const MAX_PAIR_HOURS = 96;

/** hCG given as luteal support ("booster") raises the measured value (review 2026-12-22 e). */
export const BETA_HCG_BOOSTER_NOTE =
  'If your clinic gave you hCG injections after the transfer (for example as luteal support), they can raise the result; your clinic knows how to read it.';

const ms = (d: BetaDraw) => {
  const [y, m, day] = d.date.split('-').map(Number);
  const [h, min] = (d.time || '12:00').split(':').map(Number);
  return new Date(y, m - 1, day, h, min).getTime();
};

export function sortDraws(draws: BetaDraw[]): BetaDraw[] {
  return [...draws].sort((a, b) => ms(a) - ms(b));
}

/** Real hours between two draws (local wall clock, clock changes included). */
export function hoursBetween(a: BetaDraw, b: BetaDraw): number {
  return (ms(b) - ms(a)) / 3_600_000;
}

/** Change over 48 hours (0.63 = +63 %), or null when the draws are too close or the first is 0. */
export function change48(from: BetaDraw, to: BetaDraw): number | null {
  const h = hoursBetween(from, to);
  if (h < MIN_PAIR_HOURS || h > MAX_PAIR_HOURS || from.value <= 0) return null;
  return Math.pow(to.value / from.value, 48 / h) - 1;
}

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;

export function readBeta(draws: BetaDraw[]): BetaReading | null {
  const sorted = sortDraws(draws);
  const latest = sorted[sorted.length - 1];
  if (!latest) return null;
  if (latest.value < 5) {
    return { kind: 'negative', tone: 'flat', label: 'Below 5', detail: 'A result under 5 is usually read as negative. Your clinic will tell you what it means for you and what comes next.' };
  }
  const prev = sorted.length > 1 ? sorted[sorted.length - 2] : null;
  if (!prev) {
    return latest.value < 25
      ? { kind: 'low', tone: 'caution', label: 'Low positive', detail: 'A low positive result. Clinics usually repeat the test about 48 hours later.' }
      : { kind: 'single', tone: 'info', label: 'Positive, first result', detail: 'A second test about 48 hours later shows whether it is rising as expected. Your clinic reads the results.' };
  }
  const c = change48(prev, latest);
  const h = hoursBetween(prev, latest);
  if (c === null && h > MAX_PAIR_HOURS) {
    return { kind: 'tooFar', tone: 'info', label: 'Too far apart to compare', detail: 'These two results are more than about 4 days apart, so the app does not work out a change. Your clinic reads them.' };
  }
  if (c === null) {
    return { kind: 'tooClose', tone: 'info', label: 'Too close to compare', detail: 'These two results are less than about 2 days apart. The repeat test is usually about 48 hours after the first (NICE).' };
  }
  const scaled = Math.abs(h - 48) > 8 ? ' (scaled to 48 hours)' : '';
  if (c > NICE_RISE) {
    return { kind: 'rising', tone: 'positive', label: 'Rising', detail: `Up about ${pct(c)} in 48 hours${scaled}. A rise of more than 63% usually goes with a pregnancy developing in the womb, but it does not rule out an ectopic pregnancy: a scan shows where the pregnancy is. Your clinic plans it.` };
  }
  if (c < -NICE_FALL) {
    return { kind: 'falling', tone: 'flat', label: 'Falling', detail: `Down about ${pct(c)} in 48 hours${scaled}. A fall of more than half usually means the pregnancy is not continuing, but this is not certain. Please contact your clinic for the next steps; a pregnancy test about 2 weeks later is usual. If that test is still positive, contact your clinic within 24 hours.` };
  }
  return { kind: 'unclear', tone: 'caution', label: c >= 0 ? 'Rising slowly' : 'Falling slowly', detail: `${c >= 0 ? 'Up' : 'Down'} about ${pct(c)} in 48 hours${scaled}. Please contact your clinic today: with less than a 63% rise or less than a 50% fall, a check within 24 hours is advised (NICE).` };
}
