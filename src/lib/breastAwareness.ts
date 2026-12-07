// Breast awareness: an optional monthly "get to know what's normal for
// you" reminder and the changes worth showing a doctor. Pure functions,
// unit-tested; the card is BreastAwarenessCard, the Home row comes from
// breastCheckDue().
//
// Follows NHS "How to check your breasts or chest" and "Breast cancer in
// women: symptoms" and Breast Cancer Now's TLC advice: there is no special
// technique and no fixed schedule; what matters is knowing how your
// breasts usually look and feel and noticing changes. With periods,
// breasts can feel lumpier and tender before the period, so checking at
// the same point each cycle (about a week after the period starts) makes
// changes easier to notice. The reminder is off until she switches it on.
//
// Storage: account-synced device key womanie_breast_awareness_{uid}:
// { on: boolean, last: "YYYY-MM-DD" | null }.

export const breastKey = (uid: string) => `womanie_breast_awareness_${uid}`;

export const STAGES = ['menstrual-cycle', 'conception', 'contraception', 'ivf', 'menopause', 'post-menopause'];
/** Cycle stages: remind from this cycle day (about a week after the period starts). */
export const CYCLE_DAY = 7;
const CYCLE_STAGES = ['menstrual-cycle', 'conception'];
/** Otherwise: a month after the last check. */
export const EVERY_DAYS = 30;
/** Never more often than this (a period logged twice in a month must not ask twice). */
const MIN_GAP_DAYS = 21;

export interface BreastPrefs { on: boolean; last: string | null }

export function parsePrefs(raw: unknown): BreastPrefs {
  if (!raw || typeof raw !== 'object') return { on: false, last: null };
  const r = raw as Record<string, unknown>;
  return { on: r.on === true, last: typeof r.last === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.last) ? r.last : null };
}

const DAY = 86_400_000;
const dayNum = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
};

/**
 * Whether the reminder is due today. Cycle stages with a logged period:
 * from cycle day 7 of the current cycle if not checked since that day;
 * everyone else: 30 days after the last check (or right away the first time).
 */
export function breastCheckDue(prefs: BreastPrefs, mode: string, lastPeriodStart: string | null, todayIso: string): boolean {
  if (!prefs.on || !STAGES.includes(mode)) return false;
  const today = dayNum(todayIso);
  const last = prefs.last ? dayNum(prefs.last) : null;
  if (last !== null && today - last < MIN_GAP_DAYS) return false;
  if (CYCLE_STAGES.includes(mode) && lastPeriodStart && /^\d{4}-\d{2}-\d{2}/.test(lastPeriodStart)) {
    const from = dayNum(lastPeriodStart) + CYCLE_DAY - 1;
    // A start older than ~2 cycles is stale: fall back to monthly.
    if (today - dayNum(lastPeriodStart) <= 60) return today >= from && (last === null || last < from);
  }
  return last === null || today - last >= EVERY_DAYS;
}
