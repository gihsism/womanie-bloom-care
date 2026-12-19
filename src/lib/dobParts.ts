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

/** A saved or typed 'yyyy-mm-dd' date of birth after today (Me > Profile, saved sign-up answers). */
export function ymdInFuture(ymd: string | null | undefined, now: Date = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? '');
  if (!m) return false;
  return dobInFuture(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), now);
}

/** Today as 'yyyy-mm-dd' in her time zone, for a date input's max. */
export function todayYmd(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The year/month/day boxes allow this year's later days; the calendar picker does not. */
export function dobInFuture(dob: Date | undefined, now: Date = new Date()): boolean {
  if (!dob) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return new Date(dob.getFullYear(), dob.getMonth(), dob.getDate()) > today;
}
