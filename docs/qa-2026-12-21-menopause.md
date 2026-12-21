# QA 2026-12-21: menopause / perimenopause

Code-level pass (no browser) over the menopause and after-menopause stage
pages: STRAW+10 staging card, last-period tracker, hot-flush trend, Home's
menopause hero, symptom trends and HRT questions, screening reminders,
nutrition card, the menopause guides (`src/lib/stageGuides.ts`) and the AI
chat context. The cycle and pregnancy helpers fixed earlier today
(`localDay`, `periodLate`, `cycle-phase`, `allowedCycleLine`) are reused,
not changed. Contraception files not touched.

Every fix has a failing test first: `src/lib/menopauseQa1221.test.ts` and
`src/lib/menopauseQa1221.tz.test.ts` (phone in New York). Tests that encoded
the old staging were updated (`src/lib/straw10Stage.test.ts`,
`src/components/dashboard/PerimenopauseStageCard.test.tsx`).

Gate: `npm run typecheck` (tsc -b + API), vitest 425 files / 4300 tests
(3 skipped, as before), `vite build` green; eslint clean on changed files.

Main source for the staging rows: STRAW+10, Harlow SD et al., "Executive
summary of the Stages of Reproductive Aging Workshop + 10", Menopause
2012;19(4):387-395, Figure 1 (the staging table). Quotes below are from that
table; please check them against the figure.

## Bugs fixed

| # | Severity | Where | Bug | Fix | Source |
|---|----------|-------|-----|-----|--------|
| 1 | High | `src/lib/straw10Stage.ts:47` (old FSH path) | A menopausal FSH (> 25 IU/L) with a period 0-11 months ago was staged **+1a "Early postmenopause"**, with "Within 12 months of your last period. FSH stabilises high". She still has periods, so she is not postmenopausal. | FSH > 25 with a period in the last 12 months is **-1 late transition**: "FSH goes up and down in these years; menopause is confirmed only after 12 months without a period." With 12+ months, the months decide the sub-stage. On After menopause a recent period still gives the bleed message (#3). | STRAW+10, stage -1: "FSH >25 IU/L"; the final menstrual period is defined after 12 months of amenorrhoea. NICE NG23 1.2: FSH is not used to diagnose menopause over 45. |
| 2 | Medium | `straw10Stage.ts:90` (gap analysis) | The 60-day rule only looked at gaps *between* logged periods, and dropped any gap of 200+ days (`g < 200`). Three regular periods and then nothing for 90 (or 250) days stayed "-3b: Cycles are still regular", while the tracker on the same page said "Perimenopause". One period 75 days ago said "log 3 periods". | The stretch running now counts: 60+ days with no period logged → -1, "No period logged for N days. If you have had none since, that is a gap of 60+ days, the STRAW+10 marker of the late menopausal transition." Gaps up to a year count; one 60+ gap is enough (no 3-period minimum for -1). `LATE_TRANSITION_GAP_DAYS = 60` exported. | STRAW+10, stage -1: "Interval of amenorrhea of ≥60 days". |
| 3 | Medium (red flag) | `straw10Stage.ts` | (a) Menopause page: a bleed after 12+ months without a period was read as a cycle (and the 12+ month gap was dropped), so it could say "cycles are still regular". (b) After menopause page: with irregular logs the gap analysis ran first and said "-1 late transition" instead of the bleed message Home shows for the same data. | (a) A logged gap of 12+ months before a period in the last 12 months → `recent-bleed`: "Your last logged period came after N months without one. If you really had no period in between, this counts as bleeding after menopause." (b) On After menopause any period in the last 12 months gives `recent-bleed` before the gap analysis, as `bodyMap.postMenopauseBleed` does. | Definition of menopause = 12 months without a period (STRAW+10; NICE NG23 1.2). |
| 4 | Medium | `straw10Stage.ts`, `PerimenopauseStageCard.tsx:43` | "+1b: 1-6 years past your last period" for every month from 13 on, even 9 years. | +1a first year, +1b second year, **+1c** year 3 to roughly 5-8 (months 25-96), **+2** late postmenopause after 8 years (so +2 is never called early). New card texts; +1a no longer says "FSH stabilises high", -1 no longer says symptoms "peak here" (STRAW puts "most likely" in +1a/+1b). 12-month rationale now adds "If you have had no period since (not just none logged)". | STRAW+10: "+1a, +1b: 2 years (1+1)"; "+1c: 3-6 years"; "+2: remaining lifespan"; FSH "variable" in +1a/+1b, "stabilizes" in +1c; vasomotor symptoms "likely" (-1), "most likely" (+1a, +1b); +2 "increasing symptoms of urogenital atrophy". |
| 5 | Medium (red flag) | `src/lib/bodyMap.ts:204` `POST_MENOPAUSE_BLEED_TEXT` (Home hero, STRAW card) | "Bleeding after menopause is worth checking with your doctor." Too soft for a symptom that needs investigating. | "Bleeding after menopause, even spotting or just once, should be checked by your doctor soon." | NICE NG12 1.5.15: "Refer people using a suspected cancer pathway referral for endometrial cancer if they are aged 55 and over with post-menopausal bleeding" (1.5.16: consider it under 55). |
| 6 | Low | `MenopauseDashboard.tsx:228` (hot-flush card) | The "Easing" / "Up" badge compared the 7-day mean with a 30-day mean that *contained* those 7 days, and showed for any difference (4.0 vs 3.9 = "Up"), from one logged day. False certainty, and the app's own "Your symptoms over time" uses thresholds. | `hotFlashTrend()` in new `src/lib/menopauseTracker.ts`: last 7 days vs the 3 weeks before, 3+ logged days each side, change >= 0.75 a day and >= 25% (the `menopauseInsights` bar). Badge reads "Fewer / More than the 3 weeks before"; icon `aria-hidden`. | Same rule as `menopauseInsights.ts` (count metric). |
| 7 | Low | `MenopauseDashboard.tsx:210`, `MenopauseBodyMap.tsx:43` | `new Date('yyyy-MM-dd')` (UTC midnight) and ms / 86 400 000: in New York a period logged today showed "yesterday" after 19:00; Home's "12 months: menopause is reached" came the evening before. | `localDay()` + calendar days (`lastPeriodTracker`, new `bodyMap.lastPeriodMonths`). | - |
| 8 | Low | `MenopauseDashboard.tsx:278` (last-period tracker, stage page) | Its own thresholds (60-180 days "Perimenopause", 180+ "Late perimenopause") disagreed with the STRAW+10 card directly above it (60+ = late transition). "Menopause reached" had no "not just unlogged" caveat. | `lastPeriodTracker()`: < 60 days "Still having periods", 60-364 "Late perimenopause" (STRAW+10 -1, "usually lasts 1-3 years"), 365+ "Menopause reached ... if you have had no period since (not just none logged)". | STRAW+10 stage -1 as #2. |
| 9 | Low | `src/lib/menopauseInsights.ts:95` `HORMONE` | Bare "hormone" matched "Thyroid hormone" (levothyroxine is common at this age): the HRT questions said "I started Thyroid hormone ... How long do people usually stay on HRT?" and the trends card anchored on it. | Not after "thyroid" / "growth". "Hormone replacement therapy", "Hormone therapy patch", estradiol etc. still count. | - |
| 10 | Low | `api/_lib/screenings.ts:65` `screeningStatus` | `differenceInDays` counts whole 24 h from the time of day: the afternoon before the due day said "Due in 0d". | `differenceInCalendarDays`. Card, Home row and calendar feed share it. | - |
| 11 | Low | `MenopauseNutrition.tsx:36` (vitamin D) | "supplement is the most reliable path" next to the card's own Endocrine Society 2024 citation, which suggests *against* routine supplements from 50 to 74. | "Food alone rarely covers it, especially in winter: ask your pharmacist or doctor whether you need a supplement at your age." | Endocrine Society 2024 (Demay et al., JCEM 2024, pmid 38828931): "In the general population aged 50 to 74 years, we suggest against routine vitamin D supplementation"; empiric supplementation suggested from 75. |
| 12 | Low | `MenopauseNutrition.tsx:68` (sleep) | "Magnesium-rich foods evening (almonds, dark chocolate ...)": unsourced, and chocolate contains caffeine. | "Avoid heavy meals, alcohol and caffeine (coffee, black tea, cola, chocolate) close to bedtime." | Standard sleep-hygiene advice; the magnesium claim had no source. |

## Checked, no change

- `stageGuides.ts` menopause guides: non-hormonal help (CBT, hypnosis, non-hormonal medicines; cooling / triggers "not shown to reduce"; herbal caution) and vaginal / pelvic floor (low-dose vaginal oestrogen long-term, with HRT, specialist first after breast cancer; pelvic floor training 3+ months; "see your doctor for any bleeding after menopause") match NICE NG23, NG210 and the Menopause Society 2023 statement, as audited 2026-12-10 (`.planning/CITATIONS_2026-12-10.md` rows 33-36).
- Calcium / vitamin D amounts (BLV 2022 table, 600 / 800 IU, 950 / 1000-1200 mg) as audited (rows 37-38, pinned by `healthClaims.test.ts`).
- `hrtQuestions.ts`: questions only, no advice; history question names clots, breast cancer, migraine, heart disease; age 60+ adds the timing question. Neutral.
- Myths: "median of about 7 years" for hot flushes = SWAN (Avis et al., JAMA Intern Med 2015, 7.4 years). "Average age is 51" = NICE NG23.
- `menopauseInsights` / `menopauseDiary`: local calendar days (`parseDay` / `daysBetween`), one row per day, "date coincidence" caveat for medicines, no trend words in the diary.
- Load failures: MenopauseDashboard, BodyMap, SymptomCalendar, SymptomTrends all show "couldn't load", never "nothing logged".
- AI chat: no menopause-specific personal lines beyond the cycle line, which `allowedCycleLine` already keeps out of menopause (late / no-period lines) and `STAGES_WITHOUT_CYCLE_PHASE` out of post-menopause. The STRAW card's "Ask AI" prompt carries the new labels.
- Screening Home rows only for screenings she logged before, so the 40s mammogram / DXA-for-all question does not arise there.

## Noted, not fixed (follow-ups)

- STRAW+10 -2 is "persistent ≥7-day difference in length of consecutive cycles" (recurring within 10 cycles); the app uses SD ≥ 7 over all logged gaps, and gaps from any year count for -1 / -2. Closer: consecutive differences, last 10 cycles. A staging redesign, left for the medical reviewer.
- NICE NG23 1.2: the 12-month rule is for women over 45 not using hormonal contraception; a hormonal coil or progestogen can stop bleeding. Neither the STRAW card nor Home checks age or contraception.
- `HORMONE` also matches a hormonal coil used only as contraception ("Mirena", "progest...").
- Protein "~1.0-1.2 g/kg/day" (nutrition card) has no source on the card; it is the PROT-AGE figure for 65+ (the IVF card had its g/kg target removed for the same reason).
- `addQuestionsToNextVisit` / the trends card: a failed appointments fetch silently saves the questions to the unscheduled list (nothing lost; shared by the period, PMS and postpartum cards, so not changed here).
- HRT evidence notes cite 2015 / 2017 guidelines (already noted in the 12-10 audit: Menopause Society 2022 HT statement at the next library round).
