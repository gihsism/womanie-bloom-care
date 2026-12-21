# QA 2026-12-21: pregnancy tracker (weeks, due date, trimesters)

Code-level pass, no browser. Scope: week and due-date arithmetic
(`useStageProfile.weeksPregnantFrom`, `PregnancyTracker`, `ModeHeroStat`,
`onboarding-commit.derivePregnancyDueDate`), trimester boundaries (tracker,
Home hero, nutrition and exercise cards), the check-up schedule
(`lib/pregnancySchedule.ts`) and the IVF due-date formula.
Not touched: contraception missed pill/ring/patch, Home visit rows (worked on
earlier today).

Sources: ACOG FAQ156 "How your fetus grows during pregnancy" (trimesters:
first to 13 weeks 6 days, second 14+0 to 27+6, third from 28+0),
https://www.acog.org/womens-health/faqs/how-your-fetus-grows-during-pregnancy ;
ACOG reVITALize obstetric data definitions (gestational age =
(280 - (EDD - reference date)) / 7, in days).

## Bugs found and fixed

| # | Severity | Where (before fix) | Bug | Fix | Test |
|---|---|---|---|---|---|
| 1 | Medium (medical text contradicts its source, and the same screen contradicts itself) | `PregnancyTracker.tsx:339`, `ModeHeroStat.tsx:50-54` | Trimester cut at `< 13` / `< 27` completed weeks (nutrition and exercise cards used `< 14` / `< 27`). At 13+0 to 13+6 the tracker and the Home hero said "second trimester" while nutrition, exercise and the 40-week strip said first; at 27+0 to 27+6 the tracker, hero, nutrition and exercise said "third" while the strip said second and the week-28 card says "Third trimester begins". ACOG: first to 13+6, second 14+0 to 27+6, third from 28+0. | One shared `trimesterForWeek` / `trimesterLabel` in `src/lib/pregnancyWeeks.ts` (`< 14`, `< 28`), used by the tracker (`:340`), the Home hero (`ModeHeroStat.tsx:267`), nutrition (`PregnancyNutrition.tsx:146`) and exercise (`PregnancyExercise.tsx:93`). The strip already matched. | `src/lib/pregnancyWeeks.test.ts`, `PregnancyTracker.weeks.test.tsx` (13+3 first, 27+2 second) |
| 2 | Medium (her stored due date changed without her asking) | `PregnancyTracker.tsx:635-638` | Edit > "Set by Week" is prefilled with her completed week. Saving it unchanged computed `today + (40 - N) * 7`, i.e. N+0, so a woman at 20+5 who only opened the tab and pressed Save had her due date moved 5 days earlier (every week/day, scan and check-up timing shifts with it). | `dueDateFromWeek(week, today, currentDue)`: if the week equals the week she is already in, the current due date is kept and nothing is saved; a new week still means N+0 today, now anchored at local midnight; a non-number returns null (no Invalid Date reaching the save). | `pregnancyWeeks.test.ts` (20+5 stays 20+5), `PregnancyTracker.weeks.test.tsx` (unchanged save does not call `onSetDueDate`; week 22 sets 22+0) |
| 3 | Low (DST, Zurich) | `useStageProfile.ts:66-69` | `weeksPregnantFrom` subtracted milliseconds (`280 * 86400000`). When exactly one DST change lies between the last period and the due date, the week turned over at 01:00 or 23:00 instead of midnight (e.g. LMP 10 Apr 2026, due 15 Jan 2027: at 00:30 on 17 Apr still week 0). This value feeds Home's rows (e.g. the week-32 switch in `todayItems`). | Calendar days, per reVITALize: `floor((280 - differenceInCalendarDays(due, now)) / 7)`, floored at 0 (`useStageProfile.ts:73`). The tracker and `ModeHeroStat` already used calendar days. Correction (review): the Home hero people actually see, `PregnancyBodyMap`, did NOT; see row 5. | `pregnancyWeeks.test.ts` (TZ=Europe/Zurich, both DST directions; fails on the old code) |

## Review follow-up (independent review: PASS WITH FIXES), same branch

| # | Severity | Where (before fix) | Bug | Fix | Test |
|---|---|---|---|---|---|
| 4 | Low (text contradicts the new rule) | `PregnancyTracker.tsx:202-205`, milestones `:965` | The week-12 perspectives ("End of the first trimester", "First-trimester ending") show for weeks 12-15 (nearest anchor at or below), so at 14+0 to 15+6 they contradicted ACOG; the milestone list had "End of First Trimester" at week 12. | Week-12 text: "Around the end of the first trimester, which ends at 13 weeks 6 days (the second begins at 14+0)"; milestone moved to week 14 "Second Trimester Begins". | `PregnancyTracker.weeks.test.tsx` (week 14+1) |
| 5 | Low (DST, Zurich) | `PregnancyBodyMap.tsx:20-21` (Home hero when a due date exists) | Same millisecond count as row 3. | `Math.min(42, weeksPregnantFrom(dueDate, now) ?? 0)`; `weeksPregnantFrom` moved to `src/lib/pregnancyWeeks.ts` (re-exported from the hook). | `src/lib/pregnancyWeeks.dst.test.tsx` (TZ=Europe/Zurich, due 15 Jan 2027, 00:30 17 Apr 2026 = week 1) |
| 6 | Low (DST, Zurich) | `api/_lib/pregnancy-vaccines.ts:111-127` | `gestationalWeek` / `gestationalDay` divided ms by 24 h: with the LMP in CET and today in CEST the day turned over at 01:00 (check-ups card week line, vaccine windows on Today, phone reminders). | `280 - differenceInCalendarDays(due, now)`; `gestationalWeek` derives from `gestationalDay`. | `pregnancyWeeks.dst.test.tsx` (due 20 Oct 2026, 00:30 7 Apr = day 84 / week 12; old: 83 / 11) |
| 7 | Low-Medium (doctor sees the wrong week for half a day) | `src/lib/doctorPatient.ts:45-48` | `Date.parse('2027-01-15')` is UTC midnight (01:00 Zurich) and `Math.round(ms / 24 h)` flipped `daysToDue` and the week at about 13:00 local. | Parse with `localDay` (moved to `src/lib/localDay.ts`, re-exported from the hook) and `differenceInCalendarDays`. | `pregnancyWeeks.dst.test.tsx` (14 Jan 2027 09:00 and 13:30 = 39+6, 1 day to due) |
| 8 | Low (her due date) | `pregnancyWeeks.ts:32-36` (first fix) | The unchanged-week check ran after clamping to 1-42, so a prefilled 0 or 43+ moved the due date; out-of-range entries were silently saved as week 1 / 42 and the dialog closed. | Compare the whole week before any limit; outside 1-42 or not a number returns an error, shown under the field (`role="alert"`, `aria-invalid`), dialog stays open, nothing saved. | `pregnancyWeeks.test.ts`, `PregnancyTracker.weeks.test.tsx` (50 refused with message; prefilled 43 unchanged) |
| 9 | Low (test hygiene) | `pregnancyWeeks.test.ts:62-63` | `process.env.TZ = undefined` sets the string "undefined". | Delete TZ when it was unset. | n/a |
| 10 | Low | `PregnancyForm.tsx:119` | Onboarding disabled `date < new Date()`, so today could not be picked as the due date. | `isBeforeToday` (start of today) in `pregnancyWeeks.ts`. | `pregnancyWeeks.test.ts` |

## Checked, no bug

- IVF due date: transfer + (266 - embryo age) = +261 days (day-5) / +263
  (day-3), as in ACOG Committee Opinion 700.
- LMP due date: LMP + 280 days with `addDays` (calendar days, DST-safe).
- Due date saving: `format(date, 'yyyy-MM-dd')` (local day) and reading via
  `localDay` (local midnight): no UTC shift; covered by
  `useStageProfile.dates.test.ts`.
- Days to go / past due: `differenceInCalendarDays`, local; 14-days-past-due
  prompt boundary is `<= -14` as commented.
- Check-up schedule (`pregnancySchedule.ts`): week windows match the cited
  texts (11-13+6 scan, 16-24 RhD, 24 on glucose, 35-37 GBS); glucose record
  window uses local dates; empty/no due date returns "Not marked yet".
- Onboarding "current week": validated 1-42 before saving.

## Observation, not fixed (left for later)

- `PregnancyTracker.tsx:331` `pregnancyInfo` is memoised on `dueDate` only:
  with the page left open over midnight the week/days stay on yesterday until
  something re-renders it with a new due date or the page reloads. Low; needs
  a "today" tick (no such hook exists yet).
  Left for later at the reviewer's request.

## Gate

- `npm run typecheck` (tsc -b + API tsconfig): pass
- `npx vitest run`: 420 files passed, 1 skipped; 4217 tests passed, 3 skipped (after the review fixes)
- `npx vite build`: pass
