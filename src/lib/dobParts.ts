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
