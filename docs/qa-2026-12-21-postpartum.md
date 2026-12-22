# QA 2026-12-21: postpartum and baby tracker

A code-level pass with no browser. It covered the postpartum stage page (`PostpartumDashboard`: hero,
recovery milestones, quick mood check-in, lochia card, weekly recovery
check-in), the EPDS mood screener, the postnatal-check and mood-check rules
on Home, postpartum contraception / return of fertility, and the baby
tracker (feeds, nappies, sleep, growth with WHO percentiles, the BAG
vaccination schedule and Home's vaccination row). The shared helpers that
were fixed earlier today (`localDay`, `pregnancyWeeks`, `periodLate`, stage
gating) were reused and not changed. No contraception-pill files were touched.

Every fix starts with a failing test:
- `src/lib/postpartumQa1221.test.ts`
- `src/lib/postpartumQa1221.zurich.test.ts` (phone in Zurich, across the 25 Oct 2026 clock change)
- `src/components/dashboard/postpartumQa1221.test.tsx` (#1) and `src/components/dashboard/postpartumQa1221.epds.test.tsx` (#2)

Gate: `npm run typecheck` (tsc -b + API) green; vitest 430 files / 4349 tests passed (3 skipped, 1 file skipped, as before); `vite build` green; eslint clean on changed files. All 5 new behaviour tests (#1, #2, #5 x3) were run against the old code and failed; #3, #4, #6 and #7 failed to import (the helpers did not exist yet).

## Bugs fixed

| # | Severity | Where | Bug | Fix | Source (fetched 2026-12-21) |
|---|----------|-------|-----|-----|--------|
| 1 | High (self-harm) | `src/components/dashboard/PostpartumDashboard.tsx:72` `PPD_FLAGS` ("Quick mood check-in") | "Thoughts of harming yourself or the baby — call your provider or a crisis line immediately" was the last bullet under "any of these **for more than two weeks**?", and it gave no number. So she was asked to wait two weeks, and was given no phone number to call. | The bullet is out of the two-week list (the list is now named "Signs to watch for more than two weeks"). A separate line always shows on the card: "Thoughts of harming yourself or your baby, even once, are a reason to get help today, not to wait: talk to your doctor or midwife, or call Die Dargebotene Hand on 143, day and night. In an emergency, call 144." These are the same numbers as the EPDS card. | EPDS scoring sheet (Cox, Holden & Sagovsky 1987, as reproduced by Univ. of Washington): "Always look at item 10 (suicidal thoughts)". Black Dog Institute EPDS sheet: a woman scoring 1, 2 or 3 on item 10 "requires further evaluation before leaving the office to ensure her own safety and that of her baby". NHS "Postnatal depression" lists "thoughts of suicide, harming yourself or your baby" among the symptoms and links to "Find out where to get urgent help for mental health". |
| 2 | Medium (self-harm) | `src/components/dashboard/EpdsScreener.tsx:208` (submit toast) | When item 10 was positive, the result card showed the help text (good), but the toast said only "Saved. Please review the result and consider reaching out." The toast is what a screen reader announces after "Score it", and it had no numbers and soft wording. | When item 10 is above "Never", the toast says: "Saved. Please talk to your doctor or midwife today, or call Die Dargebotene Hand on 143, day and night. In an emergency, call 144." The other bands are unchanged. Checked and correct, not changed: item 10 is flagged for any answer above "Never" (score 1-3), whatever the total, and the card then shows "Question 10 · please reach out today" with 143/144. | Same EPDS sheets as #1. |
| 3 | Medium (misleading alarm / missed alarm) | `src/components/dashboard/PostpartumLochiaCard.tsx:111-133` (now `src/lib/lochiaPattern.ts`) | "Still bright red past week 2" looked at her last 7 **logged entries**, and "re-bleed" looked at her last 10 entries. Neither checked when they were logged. If she logged red lochia only in week 1 and then stopped logging, the card said "Bleeding is still bright red past week 2 ... call your provider" on day 30. A re-bleed logged weeks ago also kept flagging. | `lochiaAlerts()` reads only the calendar days before today: the last 7 days for persistent red (still from day 14 on) and the last 10 days for a re-bleed (red after 3+ fading days). Entries from before the birth are ignored. The thresholds are unchanged. | NICE NG194 1.2.4: "she should seek medical advice without delay" for "sudden or very heavy vaginal bleeding, or persistent or increased vaginal bleeding, which could indicate retained placental tissue or endometritis". (Citation corrected in review; was 1.2.13.) |
| 4 | Low | `PostpartumLochiaCard.tsx:136` (day strip) | The strip stopped at 42 cells, but the card shows until week 6 (day 48 on the stage page, day 56 by its own rule). So on days 42-48, today and the most recent logs were missing from the strip. Cells were also numbered from "Day 1" for the birth day. Everywhere else in the app, the birth day is day 0 (`babyAge.ts`, Alena's 2026-12-10 rule). | `lochiaStripDays()`: one cell per day from the birth (day 0) to today, up to the card's last day (56). Labels read "Day 0 (...)" for the birth day. | - |
| 5 | Low (date) | `api/_lib/baby-vaccines.ts:64` `babyVaccineReminders` (Home's vaccination row and phone reminder) | The window (3 days before to 21 days after the visit age, a logged vaccination counted from 14 days before) was counted in 24-hour steps from local midnight. Across the October clock change (a 25-hour day), the row did not show on the first day of the window and disappeared one day early. A vaccination logged exactly 14 days before did not count. | Calendar-day numbers (`Date.UTC` of the local date), so every local day counts as one day. | - |
| 6 | Low (red flag wording) | `src/lib/postpartumRecovery.ts:126` `RED_FLAGS` (weekly recovery check-in) | "A sudden severe headache ...". NICE lists a persistent headache too, so a headache that would not go away did not match the box. | "A severe or persistent headache, blurred vision or swelling of face and hands". The id is unchanged, so saved check-ins still read. | NICE NG194 1.2.4: seek medical advice without delay for "persistent or severe headache, which could indicate hypertension, pre-eclampsia, postdural-puncture headache, migraine, intracranial pathology or infection". |
| 7 | Low (consistency) | `src/lib/todayItems.ts:383` (Home "Mood check due") vs `PostpartumDashboard.tsx:340` | The stage page suggests the mood check every 2 weeks up to week 12, then monthly up to week 26. Home kept saying "Mood check due (every 2 weeks)" through week 26. From week 13, she was nudged on Home 2 weeks after a check that the stage page called up to date. | There is now one shared rule, `moodCheckEveryDays()` in `api/_lib/postnatal-check.ts`: 14 days up to week 12 (or when the birth date is unknown), then 30 days. Both places use it. From week 13, Home reads "Mood check due (monthly)". Pregnancy is unchanged (every 2 weeks). | Same cadence the stage page already used. The repeat interval is an app rule; the EPDS sheet says "In doubtful cases it may be useful to repeat the tool after 2 weeks." |

## Checked against sources and found correct (no change)

- **EPDS items and scoring** (`EpdsScreener.tsx`, `epdsScore.ts`): all 10 item texts and all 40 answer texts match the published scale. Every item is shown best answer first and scored by its position, which equals the paper scoring ("Questions 1, 2 & 4 ... top box scored as 0 ... Questions 3, 5-10 ... reverse scored, with the top box scored as a 3"). The bands match the sheet: "Possible Depression: 10 or greater", and 13 or more is likely depression ("Mothers who score above 13 are likely to be suffering from a depressive illness"). The app uses >= 13 for its "this week" band, as Cox 1987's 12/13 cut-off does.
- **BAG/EKIF Schweizerischer Impfplan 2026** (`babyVaccineSchedule.ts`), checked against Tabelle 1 "Synopsis" and footnotes 1, 4 and *** in the 2026 PDF from bag.admin.ch:
  - The doses are correct: DTPa-IPV-Hib-HBV and PCV at 2, 4 and 12 months, MMR+VZV at 9 and 12 months, rotavirus at 2 and 4 months, MenB at 3, 5 and 12-18 months, MenACWY at 12-18 months.
  - The RSV antibody timing is correct. Footnote 1: "Neugeborene geboren von Oktober bis März ohne Schutz durch maternale Impfung ...: möglichst in der ersten Woche nach der Geburt. Säuglinge geboren von April bis September: im Oktober bzw. so bald wie möglich danach", up to "1 Tag vor dem 1. Geburtstag".
  - The rotavirus limits are correct. Footnote 4: "Höchstalter 15 Wochen und 6 Tagen ... spätestens bis zum Alter von 23 Wochen und 6 Tagen ... Nach der vollendeten 24. Lebenswoche ist die Impfung kontraindiziert" (day 111 / day 167 in the code).
  - The categories are correct: rotavirus, MenB and MenACWY are "ergänzende Impfung" (chapter 1.1 h-j).
  - The 12-month doses are correct. Footnote ***: they "soll vor dem Alter von 13 Monaten abgeschlossen sein".
- **WHO Child Growth Standards** (`whoWeightForAge.ts`, `whoLengthHeadForAge.ts`): all 708 stored LMS rows for weight, length and head, boys and girls, were compared by script with WHO's `anthro` tables (`weianthro.txt`, `lenanthro.txt`, `hcanthro.txt`). There were 0 differences.
- **Swiss maternity benefits** (`PostpartumDashboard.tsx` milestones, `api/_lib/postnatal-check.ts`), checked in KLV (SR 832.112.31):
  - Art. 13 e: "Kontrolle post-partum, eine Untersuchung zwischen sechster und zehnter postpartum-Woche".
  - Art. 15: Stillberatung "beschränkt sich auf drei Sitzungen".
  - Art. 16 c: "In den 56 Tagen nach der Geburt ... nach Frühgeburt, Mehrlingsgeburt, bei Erstgebärenden und nach einer Sectio höchstens 16 Hausbesuche".
- **Recovery check-in bleeding thresholds**: a pad soaked in an hour, egg-size clots and 38 °C were already sourced to AWHONN POST-BIRTH. The NICE NG194 1.2.4 list (bleeding, infection, leg swelling / breathlessness, chest pain, headache) is covered after #6.
- **Nappies**: "From about day 5, around 6 or more wet nappies a day". NHS: "at least 6 every 24 hours from the fifth day onwards".
- **Baby age** (`babyAge.ts`), **postpartum weeks** (`postpartumRecovery.ts`), **feed/nappy/sleep day rows** (`babyStats.ts`): these use local calendar days and split sleeps at midnight, so they are DST-safe. The existing tests cover them.

## Open, not changed (for the reviewer / Alena)

1. **Age in months vs vaccination months.** `babyAgeText` counts months as days / 30.4 (the 2026-12-10 rule, which has tests), but the vaccine schedule uses calendar months. Example: a baby born 1 Jan on 1 May (day 120) reads "3 months old" while "4 months" vaccines are due that day. Calendar months would need the birth date in `babyAgeText`, which is a signature change across screens. This is left for a product decision.
2. Mastitis: done in the review round (R6).
3. Postpartum vitamin D: done in the review round (R7).
4. **"Add an earlier sleep"** (`BabyTracker.tsx:378`): if the minutes are empty or not a number, Save does nothing and gives no message. There is also no upper limit, so a sleep over 16 h is saved but then left out of the stats (`MAX_SLEEP_MIN`).
5. **EPDS item-10 result** shows "Question 10 · please reach out today" without the total score. This is deliberate (help first). The total is still in "Previous screens".

## Medical review round (PASS WITH FIXES)

`git merge main` was already up to date. The tests are in `src/components/dashboard/postpartumQa1221.review.test.tsx` and in the review blocks of `src/lib/postpartumQa1221.test.ts`. The new behaviour tests failed before each change. The lochia window-edge tests passed straight away, because they pin down the fix from #3.

| # | Where | Changed text | Source (fetched 2026-12-21) |
|---|---|---|---|
| R1 | `postpartumRecovery.ts` RED_FLAGS `mental-state` (same-day); mood card `MentalStateHelp` | "A sudden change in how you think or feel, confusion, seeing or hearing things, feeling very high or not sleeping at all, or feeling cut off from your baby: get help today; call 144 if severe." Estrangement moved here. The two-week list now says "Scary or unwanted thoughts about the baby". | NICE CG192 1.5.12: "If a woman has sudden onset of symptoms suggesting postpartum psychosis, refer her ... for immediate assessment (within 4 hours of referral)." NHS Postpartum psychosis: "hallucinations – hearing, seeing ... things that are not there", "mania – feeling very 'high'", "feeling very confused"; "should be treated as a medical emergency ... request an urgent assessment on the same day". MBRRACE-UK 2015 lay summary red flags: "new feelings and thoughts which you have never had before", "thoughts of suicide or harming yourself in violent ways", "feeling distanced or estranged from your baby? Are these feelings persistent?" |
| R2 | Mood card `SelfHarmHelp` | "...even once, are a reason to get help today, not to wait. You will not be judged for saying this, and help works. Talk to your doctor or midwife, or call Die Dargebotene Hand on 143, day and night (in English: 0800 143 000, 6–11 pm). If you might act on these thoughts or feel unsafe now, call 144." | NHS "Where to get urgent help for mental health": call 999 if "you do not feel you can keep yourself or someone else safe"; "You will not be wasting anyone's time." |
| R3 | Mood card; EPDS item-10 message, toast and footer; recovery check-in self-harm line | "(in English: 0800 143 000, 6–11 pm)" added next to 143 | 143.ch: "Support in English: Call 0800 143 000 from 6-11 pm" |
| R4 | `src/components/HelpNumbers.tsx` | `tel:143`, `tel:144` and `tel:+41800143000` links in all of the places above. The toast stays plain text (`src/lib/helpNumbers.ts`). | - |
| R5 | Lochia card, "still bright red" warning | "Call your midwife or doctor today." (was "Worth calling your provider.") | NG194 1.2.4, "without delay" |
| R6 | RED_FLAGS `breast` (same-day); check-in banner; Home row | "Breast redness and swelling that is getting worse and has lasted more than 24 hours despite self-care (feeding, rest, cooling)". With only same-day flags ticked, the banner says "Call your midwife or doctor today." and Home says "...call your midwife or doctor today". Any call-now flag keeps the 144 wording. | NG194 1.2.4: "worsening reddening and swelling of breasts persisting for more than 24 hours despite self-management, which could indicate mastitis" |
| R7 | `PostpartumNutrition.tsx` (vitamin D) | "...food alone rarely covers it; ask your doctor or pharmacist whether you need a supplement." The 600 IU stays. | SGE Vitamin D 2026 (after BLV 2018): Stillende "15 (600)"; "Vitamin D Tropfen werden empfohlen (nach Rücksprache mit dem Arzt / der Ärztin)" |
| R8 | tests | Lochia windows: 6 vs 7 days and 9 vs 10 days; an entry dated before the birth is ignored; `lochiaStripDays(60)=57`; the strip's first cell reads "Day 0 (". Plus tests for R1, R2 and R6. | - |

Still follow-ups: the "Add an earlier sleep" form and age in months.

## Medical re-review (PASS WITH FIXES, one must-fix)

- **MUST (R1 corrected):** Possible postpartum psychosis had been sent down the "midwife or doctor today" route. It now has its own tier, `doctor-now`.
  - Box text: "A sudden change in how you think or feel, confusion, seeing or hearing things that are not there, feeling unusually high, excited or overactive, or not sleeping at all: get help now: call your doctor straight away and ask to be seen today. If you or your baby may be in danger, call 144."
  - Check-in headline: "Call your doctor now for a same-day assessment; 144 if anyone may be in danger."
  - Home: "Warning sign logged: call your doctor now (144 if danger)".
  - Order: a call-now flag still wins (144). The mastitis "today" headline is never used for psychosis.
  - The card's always-visible line now says: "A sudden change in how you think or feel: call your doctor straight away (144 if anyone may be in danger)."
  - Sources: NHS Postpartum psychosis: "should be treated as a medical emergency ... See a GP immediately ... request an urgent assessment on the same day". NICE CG192 1.5.12: "immediate assessment (within 4 hours of referral)".
- **Estrangement from the baby** is now its own same-day box: "Feeling cut off or estranged from your baby, and the feeling does not go away: call your midwife or doctor today". MBRRACE-UK: "feeling distanced or estranged from your baby? Are these feelings persistent?"
- **Two-week list:** now reads "Scary or unwanted thoughts about the baby (if they are about harming your baby, see below)".
- **`SELF_HARM_SUPPORT`** was unused and has been deleted. The help numbers come from a single source, `src/components/HelpNumbers.tsx` (links) and `src/lib/helpNumbers.ts` (plain text).
