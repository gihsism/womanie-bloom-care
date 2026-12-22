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
| 1 | High | `src/lib/straw10Stage.ts:47` (old FSH path) | A menopausal FSH (> 25 IU/L) with a period 0-11 months ago was staged **+1a "Early postmenopause"**, with "Within 12 months of your last period. FSH stabilises high". She still has periods, so she is not postmenopausal. | FSH > 25 with a period in the last 12 months is **-1 late transition**: "FSH goes up and down in these years; menopause is confirmed only after 12 months without a period." With 12+ months, the months decide the sub-stage. On After menopause a recent period still gives the bleed message (#3). | STRAW+10, stage -1: "FSH >25 IU/L"; the final menstrual period is defined after 12 months of amenorrhoea. NICE NG23 1.3.6: FSH is not used to diagnose menopause over 45 (consider it only from 40 to 45). |
| 2 | Medium | `straw10Stage.ts:90` (gap analysis) | The 60-day rule only looked at gaps *between* logged periods, and dropped any gap of 200+ days (`g < 200`). Three regular periods and then nothing for 90 (or 250) days stayed "-3b: Cycles are still regular", while the tracker on the same page said "Perimenopause". One period 75 days ago said "log 3 periods". | The stretch running now counts: 60+ days with no period logged → -1, "No period logged for N days. If you have had none since, that is a gap of 60+ days, the STRAW+10 marker of the late menopausal transition." Gaps up to a year count; one 60+ gap is enough (no 3-period minimum for -1). `LATE_TRANSITION_GAP_DAYS = 60` exported. | STRAW+10, stage -1: "Interval of amenorrhea of ≥60 days". |
| 3 | Medium (red flag) | `straw10Stage.ts` | (a) Menopause page: a bleed after 12+ months without a period was read as a cycle (and the 12+ month gap was dropped), so it could say "cycles are still regular". (b) After menopause page: with irregular logs the gap analysis ran first and said "-1 late transition" instead of the bleed message Home shows for the same data. | (a) A logged gap of 12+ months before a period in the last 12 months → `recent-bleed`: "Your last logged period came after N months without one. If you really had no period in between, this counts as bleeding after menopause." (b) On After menopause any period in the last 12 months gives `recent-bleed` before the gap analysis, as `bodyMap.postMenopauseBleed` does. | Definition of menopause = 12 months without a period (STRAW+10; NICE NG23 1.3.1). |
| 4 | Medium | `straw10Stage.ts`, `PerimenopauseStageCard.tsx:43` | "+1b: 1-6 years past your last period" for every month from 13 on, even 9 years. | +1a first year, +1b second year, **+1c** year 3 to roughly 5-8 (months 25-96), **+2** late postmenopause after 8 years (so +2 is never called early). New card texts; +1a no longer says "FSH stabilises high", -1 no longer says symptoms "peak here" (STRAW puts "most likely" in +1a/+1b). 12-month rationale now adds "If you have had no period since (not just none logged)". | STRAW+10: "+1a, +1b: 2 years (1+1)"; "+1c: 3-6 years"; "+2: remaining lifespan"; FSH "variable" in +1a/+1b, "stabilizes" in +1c; vasomotor symptoms "likely" (-1), "most likely" (+1a, +1b); +2 "increasing symptoms of urogenital atrophy". |
| 5 | Medium (red flag) | `src/lib/bodyMap.ts:204` `POST_MENOPAUSE_BLEED_TEXT` (Home hero, STRAW card) | "Bleeding after menopause is worth checking with your doctor." Too soft for a symptom that needs investigating. | "Bleeding after menopause, even spotting or just once, should be checked by your doctor soon." | NICE NG12 1.5.12: suspected cancer pathway referral for endometrial cancer from 55 with post-menopausal bleeding (bleeding that cannot be attributed to HRT); 1.5.14: consider it under 55. (Numbers corrected in the review round; were 1.5.15/1.5.16.) |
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
- (Done in the review round: contraception and age now change the 12-month texts; the coil is split from HRT.)
- Protein "~1.0-1.2 g/kg/day" (nutrition card) has no source on the card; it is the PROT-AGE figure for 65+ (the IVF card had its g/kg target removed for the same reason).
- (Done 2026-12-22, branch feat-1222: one shared save path for every "add to Questions to bring" button and Ask AI; a failed visits read saves nothing and says so; the visit is the Visits card's next visit; a first list carries her own questions over.) `addQuestionsToNextVisit` / the trends card: a failed appointments fetch silently saves the questions to the unscheduled list (nothing lost; shared by the period, PMS and postpartum cards, so not changed here).
- HRT evidence notes cite 2015 / 2017 guidelines (already noted in the 12-10 audit: Menopause Society 2022 HT statement at the next library round).

## Review round (medical review 2026-12-21)

Staging confirmed against STRAW+10. Two blockers (both about the bleeding
red flag) and the reviewer's further points, fixed on the same branch
(`git merge main`: already up to date). Failing tests first:
`src/lib/menopauseReview1221.test.ts`. Gate: typecheck, vitest 426 files /
4319 tests (3 skipped), `vite build` green.

The medicine list is read by the new `src/hooks/useMedicineContext.ts`
(`menopauseInsights.medicineContext`: medicines she takes now). If the list
cannot be read she counts as on neither HRT nor contraception, so the
bleeding text stays the red-flag one, the safer mistake.

| # | Kind | Where | Change (text shown) | Source |
|---|------|-------|---------------------|--------|
| B1 | Blocker | `bodyMap.ts` `HRT_BLEED_TEXT` / `postMenopauseBleedText`, `straw10Stage.ts` stage `bleed-on-hrt`, Home hero, STRAW card | On HRT (a medicine with `medicinePriority` 0, taken now) a bleed no longer gives the red flag every month. STRAW label "Bleeding on HRT"; Home and the card: "On HRT with a monthly progestogen, a regular bleed around the end of each pack is expected. Bleeding at other times, heavier or longer bleeds, or any bleeding after the first 6 months of continuous HRT should be checked by your doctor soon." | NICE NG12 1.5.12 (bleeding that cannot be attributed to HRT), 1.5.14; 1.5.15 unscheduled bleeding on HRT: BMS guidance |
| B2 | Blocker | `straw10Stage.ts` stage `gap-bleed`, `PerimenopauseStageCard.tsx` | Menopause page, a period after a logged 12-month gap: label "Period after a long gap", body "If you really had no period for 12 months before this one, this counts as bleeding after menopause and should be checked by your doctor soon."; reason "Your last logged period came after N months without one. The gap may also be a break in logging." After menopause keeps `recent-bleed` with the firm text. | - |
| C | Fix now | `menopauseInsights.ts` (`contraceptionType`, `medicineKind`), `straw10Stage.ts` stage `contraception`, `menopauseTracker.ts`, Home hero | A hormonal coil (Mirena, Kyleena, Jaydess, "hormonal coil", LNG-IUS ...) or pill / implant / injection / ring / patch for contraception is matched before HRT: no HRT questions, not "on HRT" for B1. With 12+ months without a period: no "Menopause reached" or postmenopause stage; text "Hormonal contraception or a hormonal coil can stop periods, so 12 months without one does not confirm menopause. Ask your doctor." With 60+ days: no -1, text "Hormonal contraception or a hormonal coil can stop periods or make them irregular, so a gap without one does not show your stage. Ask your doctor." (our wording). FSH is ignored on combined contraception and high-dose progestogen (e.g. Depo-Provera, norethisterone, medroxyprogesterone); still read on a coil, the mini-pill or an implant (corrected in the re-review: NG23 1.3.5 does not cover the implant / mini-pill). | NICE NG23 1.3.1/1.3.2 (12-month rule not on hormonal contraception); 1.3.5 (no FSH on combined contraception or high-dose progestogen, e.g. Depo-Provera; not the implant / mini-pill) |
| D | Fix now | `bodyMap.ts` `menopauseConfirmation`, STRAW stage `see-doctor`, tracker, Home hero (age from `useUserHealthContext`) | 12 months without a period under 40: no "Menopause reached"; label "Worth seeing your doctor", text "Under 40, 12 months without a period is a reason to see your doctor: it can be premature ovarian insufficiency, which needs its own care." From 40 to 44 it is still "reached", plus (re-review: not at 45, which needs no test, NG23 1.3.1) "Between 40 and 45, your doctor may confirm menopause with an FSH blood test." | NICE NG23 1.3.6 (FSH from 40 to 45); NG23 1.7.2 (premature ovarian insufficiency under 40) |
| N1 | Non-blocking | `straw10Stage.ts` gaps | Only gaps ending in the last 2 years, at most the last 10, count for -1 / -2 / -3b: an old pregnancy or breastfeeding gap no longer locks in -1. | STRAW+10 -2 "persistent ... within 10 cycles" |
| N2 | Non-blocking | `straw10Stage.ts` FSH | With 2+ recent gaps (3 periods) the cycles decide; a high FSH is a supporting sentence ("Your FSH was in the menopausal range; FSH goes up and down in these years, so your cycles decide the stage here."). FSH alone gives -1 only when there are too few recent cycles. | NICE NG23 1.3.6 |
| N3 | Non-blocking | this doc, `bodyMap.ts` comment | NG23 1.3.1 / 1.3.6, NG12 1.5.12 / 1.5.14 (were "NG23 1.2", "NG12 1.5.15 / 1.5.16"). | - |
| N4 | Non-blocking | `bodyMap.lastPeriodMonths`, `menopauseTracker.ts` | One 12-month rule: calendar months (`differenceInMonths` on the local day) for Home, the stage-page tracker (was 365 days) and the STRAW card. | - |

Tracker texts on the stage page: "12 months without a period" + the
contraception or under-40 text; "Stage unclear" + the contraception gap text
at 60+ days.

Still follow-ups: the app cannot tell sequential from continuous HRT (both
are covered by the one B1 text); contraception recorded only in the
contraception stage settings is not read (the card asks her to add it to
her medicines instead, re-review point 5).

## Re-review round (fd03f882)

Failing tests first: second half of `src/lib/menopauseReview1221.test.ts`.
Gate: typecheck, vitest 426 files / 4329 tests (3 skipped), `vite build`
green.

| # | Kind | Where | Change (text shown) | Source |
|---|------|-------|---------------------|--------|
| B1 | Blocker | `menopauseInsights.isSystemicHrt`, `medicineContext` | Vaginal / local oestrogen (estriol, "vaginal", pessary, cream, Estring, Vagifem, Ovestin, Gynoflor, Imvaggis, Blissel, Intrarosa / prasterone), testosterone alone (Testogel ...) and progesterone cream no longer count as "on HRT": a bleed on them keeps the firm text "Bleeding after menopause, even spotting or just once, should be checked by your doctor soon." (They still count as hormone medicines for the trends card and HRT questions.) | NG12 1.5.12 / 1.5.14 (only bleeding attributable to HRT is excluded) |
| B2 | Blocker | `straw10Stage.ts` (60+ days, 60+ day gap, FSH, 12 months), `menopauseTracker.ts`, Home hero | Under 40 (age from her profile): stage "Worth seeing your doctor", text "Under 40, missed or infrequent periods are a reason to see your doctor: it can be premature ovarian insufficiency, which needs its own care." The FSH path adds "One FSH test is not enough to tell; your doctor would repeat it." Home: from 2 months without a period. | NICE NG23 1.7.2 (no or infrequent periods + raised FSH on 2 samples 4-6 weeks apart); 1.7.3 (not on a single test) |
| B3 | Blocker | `straw10Stage.ts` stage `on-hrt`, `menopauseTracker.ts`, Home hero, `PerimenopauseStageCard.tsx` | Menopause page on systemic HRT: "Stage unclear", "On HRT, your bleeds are withdrawal bleeds, so they cannot show your stage." (card reason line: the B1 HRT bleed text); the tracker shows the same instead of "Still having periods"; Home drops the month count for the same sentence. After menopause keeps "Bleeding on HRT". | - |
| 1 | Non-blocking | `useMedicineContext` | Returns `loaded`; the stage card and Home hero wait for it (no red-flag text flashing before the HRT text). | - |
| 2 | Non-blocking | `menopauseInsights.ts` | HRT brands added: Elleste, Climen, Kliovance, Angeliq, Novofem, FemSeven, Progynova, Zumenon. Contraception: Yasmin\w*. Norethisterone, medroxyprogesterone / Provera, Primolut count as high-dose progestogen (can stop periods, NG23 1.3.2). One entry naming both ("Oestrogel with Mirena") is HRT and a coil. Contraception types: coil, progestogen-only (mini-pill, implant), combined-or-high-dose; the strongest wins. | NG23 1.3.2, 1.3.5 |
| 3 | Non-blocking | this doc | NG23 1.3.5 = combined contraception and high-dose progestogen, not the implant / mini-pill (code follows). | - |
| 4 | Non-blocking | `bodyMap.menopauseConfirmation` | FSH note only under 45. | NG23 1.3.1 |
| 5 | Non-blocking | `PerimenopauseStageCard.tsx` | New line when no contraception or HRT is found: "Using hormonal contraception or a coil? Add it to your medicines so we can read your stage correctly." The contraception-stage setting is not read. | - |

## After the PASS (re-review of 1d437d0d): 4 follow-ups

Tests: last block of `src/lib/menopauseReview1221.test.ts`. Gate: typecheck,
vitest 426 files / 4333 tests (3 skipped), `vite build` green.

1. Home hero, Menopause mode, hormonal contraception at 2-11 months: the contraception gap text instead of "N months without a period; 12 in a row marks menopause" (`bodyMap.menopauseHeroNote`, which now holds the hero's HRT / contraception / under-40 note).
2. Contraception texts now read "Hormonal contraception, a hormonal coil or progestogen tablets can stop periods, so 12 months without one does not confirm menopause. Ask your doctor." and "Hormonal contraception, a hormonal coil or progestogen tablets can stop periods or make them irregular, so a gap without one does not show your stage. Ask your doctor." (the round-1 table above quotes the earlier wording).
3. Visanne / dienogest added to the high-dose progestogen group; Femring (systemic oestrogen vaginal ring) counts as systemic HRT.
4. Menopause page under 40, a period after a 12-month gap: "Worth seeing your doctor" with the under-40 sentence instead of "bleeding after menopause".
