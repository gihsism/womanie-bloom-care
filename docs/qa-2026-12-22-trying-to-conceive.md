# QA 2026-12-22: trying to conceive (stage "conception")

This was a code-level pass with no browser. It covered every user-facing medical text, rule and threshold on the trying-to-conceive stage:
- the stage page: ovulation tests and temperature card, "Trying since" card, "Getting ready for pregnancy" checklist, fertility outlook, cycle-phase food and movement guides, PMS forecast
- Home's "period late" card, which shows on this stage and on period tracking
- the rules behind them: `lib/ttc.ts`, `lib/preconception.ts`, `lib/ttcPrep.ts`, `lib/periodLate.ts`

**Why this stage.** The life stages in `src/lib/lifeStage.ts` are: pre-menstrual, menstrual-cycle, contraception, conception, ivf, pregnancy, postpartum, menopause and post-menopause. QA rounds already covered:
- pregnancy, cycle, menopause / post-menopause and postpartum (docs/qa-2026-12-21-*.md)
- contraception (the missed pill, ring and patch rounds in docs/guideline-audit-2026-12-19.md)

Trying to conceive, IVF and first periods had no QA round yet. This round takes trying to conceive.

**Not touched in this round:** the cycle prediction (done 2026-12-21), the pregnancy and IVF stages, and the contraception files.

**Tests.** Every fix has a test that failed on the old code. I stashed the source changes and ran the new tests: 10 of 18 failed. The 8 that passed are pure tests of the new helper modules.
- `src/components/dashboard/ttcQa1222.test.tsx` renders the real cards: period-late card, cycle-phase nutrition, PMS forecast, fertility outlook and "Trying since".
- `src/lib/ttcQa1222.test.ts` tests the rules: folic acid text, red-flag lines, tip swap, outlook chips, last-6-cycles window and a DST change.

Two existing tests were updated:
- `src/lib/healthClaims.test.ts` reads the outlook texts, which moved to `lib/fertilityOutlook.ts`, from that file as well.
- `src/lib/periodLate.test.ts` was not changed. It forbids "you have" in the card, so the new lines say "notice ..." and "with sudden ...".

**Gates.**
- `npm run typecheck` (tsc -b + API): exit 0
- `npx vitest run`: 433 files passed, 1 skipped; 4384 tests passed, 3 skipped; exit 0 on the first run
- `npx vite build`: exit 0
- eslint on the changed files: clean

**Sources fetched 2026-12-22**
- **NHS "Ectopic pregnancy"**: https://www.nhs.uk/conditions/ectopic-pregnancy/
- **NHS "Miscarriage"**: https://www.nhs.uk/conditions/miscarriage/
- **Eidgenössische Ernährungskommission (EEK), "Ernährung in den ersten 1000 Lebenstagen – von pränatal bis 3 Jahre"** (BLV, adopted 5 March 2015): https://www.edi.admin.ch/dam/de/sd-web/scJJjxiC6xZf/ernaehrung-erste-1000-lebenstage-expertenbericht-de.pdf
- **NHS "Vitamins, supplements and nutrition in pregnancy"**: https://www.nhs.uk/pregnancy/keeping-well/pregnancy-vitamins-and-supplements/
- **BLV "Ernährung für Schwangere und Stillende"** (iodine): https://www.blv.admin.ch/de/ernaehrung-schwangere-und-stillende
- **ASRM Practice Committee, "Testing and interpreting measures of ovarian reserve"**, Fertil Steril 2020;114:1151-7: https://asrm.org/globalassets/_asrm/practice-guidance/practice-guidelines/pdf/testing_and_interpreting_measures_of_ovarian_reserve.pdf
- **ASRM Practice Committee, "Fertility evaluation of infertile women"**, Fertil Steril 2026;126:1027-36 (replaces the 2021 version): https://www.asrm.org/practice-guidance/practice-committee-documents/fertility-evaluation-of-infertile-women-a-committee-opinion-2026/
- **NICE NG126** (ectopic pregnancy and miscarriage): the recommendations page refused automated fetches (HTTP 403, and a crawler got only the research page). So the triage rows below rest on the NHS pages and are **not** cross-checked against NG126. Please check NG126 1.2-1.4 by hand.
- I found no SGGG or BAG patient text on ectopic pregnancy symptoms. 144 is the Swiss emergency number, as in the earlier rounds.

## Fixes

### 1. Period late: no pregnancy red flags and no number

**Severity:** High (missed red flag)

**Where:** `src/lib/periodLate.ts` (`periodLateHelp`), shown by `PeriodLateCard.tsx`. This is Home's "Your period is N days later than predicted" card, on the conception and menstrual-cycle stages.

**Bug.** The only warning was the closing sentence "With strong pain or heavy bleeding, get medical help straight away." It gave no number, no triage level and no early-pregnancy signs. A late period on the trying-to-conceive stage may be an early pregnancy, and these are exactly the weeks when an ectopic pregnancy shows.

**Fix.** Two lines replace that sentence:
- **"today" line** (`PERIOD_LATE_TODAY_LINE`): "If you could be pregnant and notice pain low down on one side of your tummy, pain in the tip of your shoulder, light bleeding or a brown watery discharge, or discomfort when you pee or poo, contact your doctor or gynaecologist today: these can be early signs of a pregnancy outside the womb (ectopic pregnancy) or a miscarriage."
- **144 line** (`PERIOD_LATE_144_LINE`): "Call 144 straight away with sudden or severe tummy pain, if you feel faint or very dizzy, or if you could be pregnant and are bleeding heavily (soaking a pad soon after putting it on) or have bleeding with shoulder pain."
- 144 is tap-to-call (`Tel144`, as in the postpartum texts).
- "Ask your doctor if your period stays away …" is kept.

**Source quotes**

NHS "Ectopic pregnancy":
- Symptoms: "a missed period and other signs of pregnancy", "tummy pain low down on one side", "vaginal bleeding or a brown watery discharge", "pain in the tip of your shoulder", "discomfort when peeing or pooing".
- Advice: "Contact your GP or call NHS 111 if you have a combination of any of the above symptoms and you might be pregnant".
- Emergency: "Call 999 … if you experience a combination of: a sharp, sudden and intense pain in your tummy; feeling very dizzy or fainting; feeling sick; looking very pale".

NHS "Miscarriage":
- Call 999 if pregnant with vaginal bleeding and "severe pain in your tummy", "pain in your shoulder", "you feel sick, faint, dizzy or lose consciousness", or "the bleeding is heavy (soaking a period pad soon after putting it on)".

**Ambiguity, safer reading chosen:**
- The NHS says "a combination". A late period already counts as one sign, so any one more sign gets "today".
- Any one of the 999 signs gets 144, without waiting for a combination.
- Shoulder pain alone stays "today", as on the ectopic page. With bleeding it goes to 144, as on the miscarriage page.

**Tests:** `ttcQa1222.test.tsx` #1; `ttcQa1222.test.ts` #1

### 2. Alcohol and caffeine "if you're sensitive" while trying to conceive

**Severity:** Medium (wrong advice for the stage; the stage page contradicted itself)

**Where:** `CyclePhaseNutrition.tsx` (luteal-phase tips) and `PMSForecastCard.tsx` (PMS prep tips). Both are on the conception stage page.

**Bug.** On the conception page, both cards said "Reduce caffeine + alcohol if you're sensitive" (or "if you notice they sharpen symptoms"). That is the second half of the cycle, after ovulation, when she may already be pregnant. The same page's checklist says "No alcohol is the safest choice while trying".

**Fix.** New `src/lib/ttcLifestyle.ts`, `tipsForStage()`. Only on 'conception', the caffeine + alcohol tip is replaced with: "Trying to conceive: no alcohol is the safest choice, as you could already be pregnant in these days. Keep caffeine to 200 mg a day at most (about 1 to 2 cups of coffee) and avoid energy drinks (Swiss Federal Nutrition Commission)". Period tracking and contraception keep the old tip.

**Source quotes** (EEK 2015, BLV):
- "Frauen, die eine Schwangerschaft planen und Schwangere sollten auf den Konsum von Alkohol ganz verzichten"
- "Koffein sollte nicht mehr als 200 mg/d konsumiert werden"
- "von koffeinhaltigen Energydrinks gänzlich abgeraten"
- The 1 to 2 cups figure is the BLV example the pregnancy nutrition card already uses.

**Tests:** `ttcQa1222.test.tsx` #2 (×3); `ttcQa1222.test.ts` #2

### 3. Folic acid: 400 µg for everyone

**Severity:** Medium (missing safety information)

**Where:** `src/lib/preconception.ts`, the "Start folic acid" item in "Getting ready for pregnancy".

**Bug.** The item said only "400 µg a day". A woman with diabetes, a BMI over 30, epilepsy medicine or an earlier neural-tube-defect pregnancy was not told to ask about a higher dose.

**Fix.** `FOLIC_HIGHER_DOSE` is appended to the item: "Ask your doctor about a higher dose (4 to 5 mg a day, usually on prescription) before you start if you have diabetes, a BMI over 30, take medicine for epilepsy or HIV, take a medicine that works against folic acid, have sickle cell disease or thalassaemia, or if you, your partner, a close relative or an earlier pregnancy had a neural tube defect." The text names the groups and says "ask"; it gives no dose to buy on her own.

**Source quotes**

EEK 2015, 2.1.5.1:
- "perikonzeptionell eine Supplementierung von 400 μg Folsäure pro Tag"
- "Eine erhöhte Einnahme von Folsäure (4-5 mg/d) wird bei Frauen, die bereits ein Kind mit Neuralrohrdefekt geboren haben, bei Diabetes mellitus (Typ 1 und 2), bei Adipositas (BMI > 30 kg/m2), bei der Einnahme von Antiepileptika sowie Folsäureantagonisten empfohlen"

NHS "Vitamins, supplements and nutrition in pregnancy":
- A higher dose if "you or the baby's father has a neural tube defect", "… has a relative with a neural tube defect", "you have had a previous pregnancy affected by a neural tube defect", "you have diabetes", "you have a blood condition such as sickle cell anaemia or thalassaemia", "you take medicine for epilepsy or HIV"
- "A higher dose is 5 milligrams (5mg) and this can be prescribed by a GP"

The two sources differ slightly:
- BMI > 30 is from the EEK (NHS England does not list it).
- Sickle cell, thalassaemia, HIV and the partner's or relatives' history are from the NHS.
- We list the union of both. That is the safer choice, and its only effect is a conversation with her doctor.

**Test:** `ttcQa1222.test.ts` #3

### 4. Fertility outlook used AMH as a fertility test

**Severity:** Medium (contradicts the cited guideline; false alarm and false reassurance)

**Where:** `FertilityOutlookCard.tsx`. The rules are now in `src/lib/fertilityOutlook.ts`.

**Bug**
- AMH was coloured red or amber. A low AMH alone made the bottom line "At least one signal flags a meaningful concern — consider a fertility consult".
- With no AMH: "Upload a recent AMH lab to anchor your reserve estimate".
- All green: "Keep logging cycles + retest AMH yearly".

**Fix**
- The AMH chip is shown for information only, in a neutral colour. Its text adds: "AMH shows roughly how many eggs are left and helps plan IVF, but it does not predict your chance of getting pregnant naturally (ASRM)."
- AMH never drives the bottom line.
- With no AMH: "Not needed to try for a baby. …"
- The yearly AMH retest is removed. The green line is now "Your age and cycles look favourable. Keep logging your cycles."
- The card still hides when no chip has any data.

**Source quotes** (ASRM 2020):
- "Markers of ovarian reserve do not predict current reproductive potential among women with unproven fertility"
- "poor independent predictors of reproductive potential. Therefore, they should not be used as a fertility test"
- The Time to Conceive cohort: women with low AMH "had similar cumulative pregnancy rates after 6 and 12 cycles"

**Tests:** `ttcQa1222.test.tsx` #4 (×2); `ttcQa1222.test.ts` #4-6

### 5. Fertility outlook at age 40: amber with no advice

**Severity:** Low-Medium (inconsistent with the "Trying since" card)

**Where:** `fertilityOutlook.ts` `ageSignal`

**Bug.** At 38-40 the chip was amber, saying only "The fall is faster after 37". At the same age, the "Trying since" card (`lib/ttc.ts`, 40 → threshold 0) already says "From 40 … a check-up early on". At 35-39 the card did not mention the 6-month rule.

**Fix**
- 40-42 is red: "From 40, doctors suggest a fertility check-up early on, without waiting."
- 35-39 adds: "From 35, doctors suggest a check-up after 6 months of trying."
- The other brackets and the "from about 32" wording are unchanged (ACOG/ASRM CO 589, as before).

**Source quotes** (ASRM 2026):
- Evaluation "at 6 months when the female partner is ≥35 years of age"
- "In women >40 years of age, more immediate evaluation and treatment may be warranted"

**Ambiguity:** ASRM says "> 40". The app has used 40 since the "Trying since" card was built; we keep 40 (earlier, safer) and say so in the code.

**Tests:** `ttcQa1222.test.tsx` #5; `ttcQa1222.test.ts`

### 6. Fertility outlook: long or short cycles not flagged; every cycle ever logged counted

**Severity:** Low-Medium

**Where:** `fertilityOutlook.ts` `cycleSignal`

**Bug**
- Only the spread (SD) of the gaps was judged. Regular 40-day cycles came out green, "Very regular".
- Every period ever logged was used, so an irregular stretch years ago (for example around an earlier pregnancy) still counted.

**Fix**
- Only the last 6 cycles are used.
- An average under 25 or over 35 days is red: "Your recent cycles average N days. With cycles shorter than 25 or longer than 35 days, doctors suggest a check-up without waiting."
- Inside 25-35 days, the SD bands work as before.
- Gaps are counted in calendar days (UTC dates), so a DST change counts as a whole day. There is a test across 29 March 2026.

**Source quote** (ASRM 2026): "diagnostic testing for infertility should be initiated without delay on presentation with a condition known to cause infertility … Irregular menstrual cycles, cycle length <25 or >35 days, intermenstrual bleeding, or amenorrhea"

**Tests:** `ttcQa1222.test.tsx` #6; `ttcQa1222.test.ts`

### 7. "Trying since": the see-sooner list was vague and incomplete

**Severity:** Medium (missing reasons not to wait)

**Where:** `TtcDoctorCard.tsx`, with the text now in `lib/ttc.ts` `TTC_SEE_SOONER`

**Bug**
- The card said only "periods are very irregular or absent, … pelvic infections, endometriosis or surgery, or … a fertility problem for you or your partner".
- It gave no numbers, and it left out repeated miscarriages, chemotherapy or radiotherapy, and sexual difficulties.
- It was printed at 10 px.

**Fix.** The new text: "See a doctor without waiting if your cycles are usually shorter than 25 or longer than 35 days, you bleed between periods or your periods have stopped, you have had two or more miscarriages, you have (or might have) endometriosis or had pelvic infections or surgery on your womb or tubes, you have had chemotherapy or radiotherapy, sex is difficult or painful, or you know of a fertility problem for you or your partner." It is printed at 11 px. The code comment in `ttc.ts` now cites ASRM 2026, which replaces the 2023 / 2021 citations.

**Source quotes** (ASRM 2026, same list as #6):
- "Recurrent pregnancy loss"
- "Known or suspected uterine/tubal/ peritoneal disease or endometriosis"
- "Known or suspected male subfertility"
- "Sexual dysfunction"
- "conditions that predispose to diminished ovarian reserve (e.g., chemotherapy, radiation exposure …)"

ASRM defines recurrent pregnancy loss as two or more losses.

**Test:** `ttcQa1222.test.tsx` #7

## Checked and left unchanged

**12 / 6 / 0 months before suggesting a check-up** (`thresholdMonthsFor`). This matches ASRM 2026 (see #5).

**"Most couples conceive within a year."** This matches NICE NG257 and is unchanged.

**Fertile window** (the 5 days before ovulation, ovulation day and the day after) and the ovulation-test rule (first positive result + 1 day). These are unchanged. The calendar, Home and the API were unified on 2026-12-21.

**Iodine item.** It matches BLV: "Besprechen Sie mit Ihrer Frauenärztin oder Ihrem Frauenarzt, ob Sie zusätzlich Jod in Tablettenform einnehmen sollten – bei Kinderwunsch …"

**Vaccinations item** (MMR and chickenpox, wait 1 month after the vaccine). This was checked in the 2026-12-19 guideline audit and is unchanged.

**Pregnancy test timing in the period-late card** ("most reliable from the day your period was due"). Unchanged.

**Typed temperature limits** (35-38.5 °C) and the dates in `ttcDoctorAdvice` / `ttcTodayTasks`. These already use local calendar days.

## Found, not changed (for the reviewer or a later round)

**1. (Done in the review follow-up below.) Pregnancy warning signs card** (`src/lib/pregnancyWarnings.ts`). It has "Severe or lasting pain in your tummy", but no early-pregnancy ectopic signs: one-sided pain, shoulder-tip pain, bleeding before about 12 weeks. That card belongs to the pregnancy stage, which was not in scope today. The same NHS ectopic quotes as #1 would apply. **Recommended next.**

**2. (Done for trying to conceive in the review follow-up below.) The period-late card only appears from 5 days late** (`LATE_HELP_FROM_DAYS`). A woman with a positive test on day 1-4 sees only the "Period N days late?" row on Home. The red flags in #1 therefore reach her from day 5. Changing when the card shows also changes the period-tracking stage, so I left it for review.

**3. `monthsBetween`** counts 31 January → 28 February as 0 months. An existing test asserts this, and Records and the lab recheck use it too. Effect: from age 35 the 6-month suggestion can come up to 3 days later at a month end. This is not medically relevant, so it is left as is.

**4. `ttcStartFromDuration`** can roll forward one day from a 31st (for example, 31 August minus 9 months gives 1 December). The start date is approximate anyway, so it is left as is.

**5. `ivfPhases.ts` "Reduce caffeine intake"** (IVF stage). This is the same topic as #2, but on another stage; it is left for the IVF round.

**6. AMH notes in `hormone-reference.ts`** (the AmhAgeContext card), for example "reassuring for ovarian reserve". These describe the egg reserve, not fertility. The ASRM sentence from #4 could be added there as well.

## Review follow-up (independent medical review of b01b841a: PASS WITH FIXES), same branch

The reviewer checked the NICE NG126 PDF that I could not fetch. Their citations are below.

The two red-flag lines now live in `src/lib/earlyPregnancyFlags.ts`. That file is shared by the period-late card and the pregnancy warning card. `periodLate.ts` still exports them under the old names.

New tests:
- additions to `src/components/dashboard/ttcQa1222.test.tsx` and `src/lib/ttcQa1222.test.ts`
- a new file, `src/components/dashboard/pregnancyEarlySigns1222.test.tsx`

Against b01b841a, 13 of the new or updated tests failed; on this commit all pass.

Gate:
- `npm run typecheck`: exit 0
- vitest: 434 files / 4392 tests (3 skipped), exit 0 on the first run
- `vite build`: exit 0
- eslint on the changed files: clean

| Item | Where | Before | After | Source |
|---|---|---|---|---|
| MUST 1 | "today" line (`earlyPregnancyFlags.ts`) | "contact your doctor or gynaecologist today: these can be …" | adds "If you cannot reach them today, go to a hospital emergency department." | NG126 1.3.4, 1.4.7 (reviewer) |
| MUST 2 | "today" line | "pain low down on one side of your tummy" | "pain low down in your tummy (often on one side)"; adds "pink, grey or white lumps coming out of your vagina" | NHS "Miscarriage"; NG126 1.4.3, passage of tissue (reviewer) |
| MUST 3 + E | `ttc.ts` `TTC_SEE_SOONER` | "if your cycles are usually shorter than 25 …"; "surgery on your womb or tubes" | "if your periods are irregular, usually shorter than 25 or longer than 35 days, …"; "surgery on your womb, tubes or ovaries" | ASRM 2026: "Irregular menstrual cycles, cycle length <25 or >35 days" |
| A | 144 line | "with sudden or severe tummy pain, if you feel faint or very dizzy, …"; shown after the "today" line | "Call 144 straight away with sudden, severe tummy pain or tummy pain that gets worse, if you faint, if you feel very dizzy or faint with tummy pain or bleeding, or if you could be pregnant and are bleeding heavily (soaking a pad soon after putting it on) or bleeding with shoulder pain."; now shown first | NHS ectopic / miscarriage (reviewer wording) |
| B | `fertilityOutlook.ts` `AMH_NOT_A_FERTILITY_TEST` | "does not predict" | "does not reliably predict" | ASRM 2020: "poor independent predictors" |
| C | `hormone-reference.ts` new `amhNoteFor()`, used by `AmhAgeContext.tsx` and the outlook AMH chip | below the 5th percentile: "… discuss reserve testing with a fertility specialist if planning conception." | on the conception stage only: "Below the 5th percentile for your age." (other stages unchanged) | ASRM 2020: "should not be used as a fertility test" |
| D | `fertilityOutlook.ts` `cycleSignal` | a gap of more than 60 days was dropped silently, so the chip could say "Very regular", or "unclear" when too few gaps remained | an amber chip, "One gap between periods was N days: if your period really stopped that long, see a doctor."; a red result stays red and gets the sentence added | ASRM 2026, "amenorrhea" |
| F | `ttcLifestyle.ts` | "no alcohol is the safest choice, as you could already be pregnant in these days. … (Swiss Federal Nutrition Commission)" | "no alcohol while trying is the safest choice; in these days you could already be pregnant. … (Swiss Federal Nutrition Commission)." | EEK 2015 |
| Open point 2 | `periodLate.ts` `CONCEPTION_LATE_HELP_FROM_DAYS = 1` | the card (with the red flags) appeared from 5 days late on both stages | trying to conceive: from 1 day late ("Your period is 1 day later than predicted", singular fixed); period tracking still waits for day 5 | reviewer |
| Open point 1 | `PregnancyWarningSignsCard.tsx` + `earlyPregnancyFlags.ts` (`EARLY_PREGNANCY_*`, `showsEarlyPregnancyFlags`), referenced from `pregnancyWarnings.ts` | no early ectopic or miscarriage signs | new block "In early pregnancy (before about 12 weeks):" (details below) | NHS ectopic / miscarriage; NG126 (reviewer) |

Details of the new early-pregnancy block (open point 1):
- It shows the same two lines, 144 first and tap-to-call, then "contact your gynaecologist today. If you cannot reach them today, go to a hospital emergency department."
- It appears when the pregnancy week is under 12, and also when the week is unknown (the safer choice). It is hidden from 12 weeks.
- "Light bleeding" is left out of its "today" line. The card's own call-now list already sends any "Bleeding from the vagina" straight to a doctor, which is the stricter rule, so the card never gives two answers for bleeding.

Still open (unchanged): items 3 to 6 under "Found, not changed" above.
