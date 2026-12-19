// Onboarding's date of birth is typed as three parts (year, month, day).
// Changing one part must never roll the date into another month: JS Date
// turns "31" in February into 3 March, and February in a date that is
// still on the 31st (e.g. today's day, before she types hers) into March.
// The day is kept within the chosen month instead.

export type DobPart = 'year' | 'month' | 'day';

export function withDobPart(prev: Date | undefined, part: DobPart, value: number, now: Date = new Date()): Date {
  const base = prev ?? now;
  const year = part === 'year' ? value : base.getFullYear();
  const month = part === 'month' ? value : base.getMonth();
  const day = part === 'day' ? value : base.getDate();
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, lastDay));
}

/** The year/month/day boxes allow this year's later days; the calendar picker does not. */
export function dobInFuture(dob: Date | undefined, now: Date = new Date()): boolean {
  if (!dob) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return new Date(dob.getFullYear(), dob.getMonth(), dob.getDate()) > today;
}
