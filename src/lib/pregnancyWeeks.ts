import { addDays, differenceInCalendarDays } from 'date-fns';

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
 * Due date from "I am in week N" (1-42, clamped). If N is the week she is
 * already in by her current due date, that due date is kept: the edit form
 * is prefilled with it, and saving it unchanged must not move her due date
 * (it reset her to N+0, up to 6 days). A new week means N+0 today. Null for
 * a value that is not a number.
 */
export function dueDateFromWeek(week: number, today: Date, currentDue: Date | null): Date | null {
  if (!Number.isFinite(week)) return null;
  const w = Math.max(1, Math.min(42, Math.floor(week)));
  if (currentDue) {
    const days = 280 - differenceInCalendarDays(currentDue, today);
    if (Math.floor(days / 7) === w) return currentDue;
  }
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return addDays(t, (40 - w) * 7);
}
