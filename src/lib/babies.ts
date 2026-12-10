// Shared rules for choosing one of her babies.
//
// Home (BabyBodyMap), the baby tracker and the postpartum dashboard all
// default to the youngest baby; the birth record links an existing baby
// before ever creating a second copy of her.

export interface BabyLike { id: string; birth_date?: string | null }

const day = (d: string | null | undefined): string | null => {
  const s = d ? String(d).slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

/** The latest valid 'YYYY-MM-DD' among the babies' birth dates (the youngest baby). */
export function youngestBirthDate(dates: Array<string | null | undefined>): string | null {
  const days = dates.map(day).filter((d): d is string => d !== null).sort();
  return days.length ? days[days.length - 1] : null;
}

/**
 * The youngest baby: the latest birth date; on a tie, or when no baby has a
 * birth date yet, the one added last. `babies` is in the order they were
 * added (created_at ascending).
 */
export function youngestBaby<T extends BabyLike>(babies: T[]): T | null {
  let best: T | null = null;
  for (const b of babies) {
    if (!best) { best = b; continue; }
    const bd = day(b.birth_date), bestD = day(best.birth_date);
    if (bd && (!bestD || bd >= bestD)) best = b;
    else if (!bd && !bestD) best = b;
  }
  return best;
}

/**
 * The baby a new birth record should link to, instead of adding her again:
 * a baby with the same birth date, or else her only baby when that baby has
 * no birth date yet (or the record has none). Never an older child with a
 * different birth date, and never a guess between several babies.
 */
export function babyToLink<T extends BabyLike>(babies: T[], birthDate: string | null): T | null {
  const target = day(birthDate);
  if (target) {
    const same = babies.filter(b => day(b.birth_date) === target);
    if (same.length) return same[same.length - 1];
  }
  if (babies.length === 1) {
    const only = babies[0];
    if (!target || !day(only.birth_date)) return only;
  }
  return null;
}

/** Growth entry data, as the baby tracker's growth chart reads it. */
export interface BirthGrowthData { weight_g: number | null; length_cm: number | null; head_cm: null; source: 'birth_record' }

/**
 * The first point of the baby's growth chart, from the birth record's
 * weight and length, at the birth date (noon, like a measurement added in
 * the tracker). null when there is nothing to add, or when the chart
 * already has an entry on that day (`growthDays`, her local
 * 'YYYY-MM-DD'): her own entries are never duplicated or overwritten.
 */
export function birthGrowthEntry(
  birthDate: string | null,
  weightG: number | null,
  lengthCm: number | null,
  growthDays: string[],
): { occurred_at: string; data: BirthGrowthData } | null {
  const d = day(birthDate);
  const w = weightG != null && Number.isFinite(weightG) && weightG > 0 ? weightG : null;
  const l = lengthCm != null && Number.isFinite(lengthCm) && lengthCm > 0 ? lengthCm : null;
  if (!d || (w === null && l === null)) return null;
  if (growthDays.includes(d)) return null;
  return {
    occurred_at: new Date(`${d}T12:00:00`).toISOString(),
    data: { weight_g: w, length_cm: l, head_cm: null, source: 'birth_record' },
  };
}

/**
 * Show "Which baby is this?" on the birth record: no baby is linked yet,
 * she has several babies, and none of them can be linked on its own
 * (babyToLink found no baby with this birth date).
 */
export function needsBabyChoice<T extends BabyLike>(babies: T[], birthDate: string | null): boolean {
  return babies.length >= 2 && babyToLink(babies, birthDate) === null;
}
