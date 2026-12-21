import { addDays, differenceInCalendarDays, startOfDay } from 'date-fns';

// Pregnancy week arithmetic shared by the tracker, the Home hero and the
// nutrition / exercise cards, so they cannot disagree (QA 2026-12-21).

/**
 * Trimester for a number of completed weeks (the "Week N" the app shows,
 * N weeks + days). ACOG FAQ156 "How your fetus grows during pregnancy"
 * (https://www.acog.org/womens-health/faqs/how-your-fetus-grows-during-pregnancy):
 * first trimester to 13 weeks 6 days, second 14+0 to 27+6, third from 28+0.
 */
export function trimesterForWeek(week: number): 1 | 2 | 3 {
  if (week < 14) return 1;
  if (week < 28) return 2;
  return 3;
}

export function trimesterLabel(week: number): string {
  const t = trimesterForWeek(week);
  return t === 1 ? 'First trimester' : t === 2 ? 'Second trimester' : 'Third trimester';
}

/**
 * Due date from "I am in week N" (whole weeks 1-42). If N is the week she is
 * already in by her current due date (compared before any limit, so a
 * prefilled 0 or 43 counts too), that due date is kept: the edit form is
 * prefilled with it, and saving it unchanged must not move her due date (it
 * reset her to N+0, up to 6 days). A new week means N+0 today. Anything
 * else (not a number, outside 1-42) is refused: { error } for the form to
 * show, nothing saved.
 */
export function dueDateFromWeek(
  week: number,
  today: Date,
  currentDue: Date | null,
): { due: Date; changed: boolean } | { error: string } {
  if (!Number.isFinite(week)) return { error: WEEK_RANGE_ERROR };
  const w = Math.floor(week);
  if (currentDue && Math.floor((280 - differenceInCalendarDays(currentDue, today)) / 7) === w) {
    return { due: currentDue, changed: false };
  }
  if (w < 1 || w > 42) return { error: WEEK_RANGE_ERROR };
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return { due: addDays(t, (40 - w) * 7), changed: true };
}

export const WEEK_RANGE_ERROR = 'Enter a week from 1 to 42.';

/**
 * Completed weeks of pregnancy: (280 - (due date - today)) / 7 in calendar
 * days (ACOG reVITALize). It subtracted milliseconds, so with one DST change
 * between the last period and the due date the week turned over an hour
 * off midnight (QA 2026-12-21).
 */
export function weeksPregnantFrom(dueDate: Date | null, now = Date.now()): number | null {
  if (!dueDate) return null;
  return Math.max(0, Math.floor((280 - differenceInCalendarDays(dueDate, now)) / 7));
}

/** Onboarding due-date picker: days before today are disabled, today itself is allowed. */
export function isBeforeToday(date: Date, now = new Date()): boolean {
  return date < startOfDay(now);
}
