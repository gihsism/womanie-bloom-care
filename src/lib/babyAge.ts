// One rule for a baby's age, used by every screen that shows it: the birth
// day is day 0, the next day is day 1. So "Day 21 of life" and "3 weeks old"
// always describe the same day (Alena's decision, QA 2026-12-10). Counted in
// whole LOCAL calendar days, so a late-evening visit or a DST change never
// shifts the number.

function localMidnight(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Whole days since the birth date (birth day = 0); null when missing or invalid. Negative for a future date. */
export function babyAgeDays(birthDate: string | null | undefined, now: Date): number | null {
  const born = localMidnight(birthDate);
  if (!born) return null;
  const b = Date.UTC(born.getFullYear(), born.getMonth(), born.getDate());
  const t = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((t - b) / 86400000);
}

/** "0 days old", "5 days old", "3 weeks old" (from day 14), "4 months old" (from day 120). */
export function babyAgeText(days: number | null): string | null {
  if (days === null || days < 0) return null;
  if (days < 14) return `${days} day${days === 1 ? '' : 's'} old`;
  if (days < 120) return `${Math.floor(days / 7)} weeks old`;
  return `${Math.floor(days / 30.4)} months old`;
}
