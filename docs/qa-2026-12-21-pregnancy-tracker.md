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
| 3 | Low (DST, Zurich) | `useStageProfile.ts:66-69` | `weeksPregnantFrom` subtracted milliseconds (`280 * 86400000`). When exactly one DST change lies between the last period and the due date, the week turned over at 01:00 or 23:00 instead of midnight (e.g. LMP 10 Apr 2026, due 15 Jan 2027: at 00:30 on 17 Apr still week 0). This value feeds Home's rows (e.g. the week-32 switch in `todayItems`). | Calendar days, per reVITALize: `floor((280 - differenceInCalendarDays(due, now)) / 7)`, floored at 0 (`useStageProfile.ts:73`). Same result as the tracker and the hero, which already used calendar days. | `pregnancyWeeks.test.ts` (TZ=Europe/Zurich, both DST directions; fails on the old code) |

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

## Observations, not fixed (left for a decision)

- `PregnancyTracker.tsx:331` `pregnancyInfo` is memoised on `dueDate` only:
  with the page left open over midnight the week/days stay on yesterday until
  something re-renders it with a new due date or the page reloads. Low; needs
  a "today" tick (no such hook exists yet).
- `PregnancyForm.tsx:119` disables `date < new Date()`, so today itself cannot
  be picked as a due date during onboarding (it is midnight < now). Low.
- Week-12 perspective text says "End of the first trimester"; under ACOG the
  first trimester ends at 13+6. Wording only, left as is (it is also the
  card shown for week 12 and 13).

## Gate

- `npm run typecheck` (tsc -b + API tsconfig): pass
- `npx vitest run`: 419 files passed, 1 skipped; 4207 tests passed, 3 skipped
- `npx vite build`: pass
