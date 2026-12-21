# Guideline freshness and citation audit, 19 December 2026

For each medical recommendation in the app that names a guideline or study, two questions: is the cited source still the **current edition**, and does the app's wording still **match** it? This builds on the citation-accuracy audit of 10 December 2026 (`.planning/CITATIONS_2026-12-10.md`), which checked the wording; this round checks mainly whether the editions have moved on since.

**Scope.** The cards and screens with a source written into them: vaccinations (baby and pregnancy), pregnancy check-ups, cervical and other screening, the missed-pill sheet and contraception guides, contraception after the birth, menopause guides and nutrition, pregnancy nutrition, exercise and blood pressure, lab notes, trying-to-conceive advice. Not in scope: the 2,589 summaries of the research library (all checked against their abstracts in rounds 1-18) and NHS patient pages, which have no editions and were read on 7-10 December.

**Method.** Every source was opened on 19 December 2026 (bag.admin.ch, sggg.ch, ienk.ch, blv.admin.ch, fedlex, cosrh.org, nice.org.uk, rcog.org.uk, acog.org, uspreventiveservicestaskforce.org, cdc.gov, who.int, PubMed). PDFs were read in full where they were public.

**Status key.** OK = current edition and the wording matches. OUTDATED = a newer edition changes the recommendation. OUTDATED-SAME = a newer edition with the same recommendation, so only the citation changes. MISQUOTED = the app says something the cited source does not say. UNVERIFIABLE = the current text could not be read.

## Totals

60 rows: **OK 46 · OUTDATED-SAME 5 (4 fixed, 1 waiting for a library round) · OUTDATED 2 · MISQUOTED 3 · UNVERIFIABLE 3 · suggestion 1** (a new Swiss source the app could add).

The fixes changed citations only, never advice:

| Commit | What changed |
|---|---|
| Pregnancy vaccinations sources line | "BAG-Bulletins 35 and 36/2025" became "Swiss vaccination plan 2026; RSV: BAG-Bulletin 2026, 1, Update 2026 of 29 September 2026". Test in `PregnancyVaccinations.test.tsx`. |
| Menopause "without hormones" guide | "NICE NG23 (Menopause, 2024)" became "(Menopause, updated 2026)". Test in `stageGuides.test.ts`. |
| Missed-pill code comments | FSRH POP cited as amended April 2026 (was July 2023). Comment only, nothing on screen. |
| Emergency contraception code comment | FSRH EC cited as amended April 2026 (was 2023). Comment only, nothing on screen. |

## Questions for the founder (advice not changed)

**1. Combined pill: the Swiss 12-hour rule is gone (OUTDATED).** The app tells her a combined pill more than 12 hours late is a missed pill, citing "pharmaSuisse/IENK table, 2021". IENK has now published its replacement: "Notfallkontrazeption bei hormoneller Verhütung", © IENK / 8.2026, which goes with the "IENK-Empfehlungen 2026" (May 2026) and is built on the CoSRH (ex-FSRH) guidance. For a combined 21/7 pill its flowchart reads: "Zeit seit letzter Einnahme < 48 Stunden → Niedriges Risiko, Vergessene Tablette einnehmen", meaning less than 48 hours since the last pill is low risk, so take the forgotten pill. That is **up to 24 hours late**, the same as the UK rule. At 48 hours or more: one pill missed is low risk; 2-7 pills missed is high risk in week 1, and low risk with 7 days of condoms in weeks 2-3. Ring and patch use the same < 48 h line. The 12-hour limit now appears only for desogestrel mini-pills (< 36 h since the last pill).
- *Options:* (a) follow IENK 8.2026, i.e. 24 h late for the combined pill and the week-by-week steps above; or (b) keep the stricter 12-hour rule but stop citing IENK for it (it would then rest only on the pill leaflets, which often say 12 h).
- *Where:* `src/lib/missedPill.ts:175-184` (`SWISS_COMBINED_SOURCE`, `COMBINED_RULE_LINE`, `SOURCES_LINE`) and the combined branch around line 305; the missed-pill sheet (`MissedPillGuidance.tsx`), shown from the contraception page and Home.
- *Source:* https://www.ienk.ch, downloads "Notfallkontrazeption-hormolle-Verhuetung-8-2026.pdf" and "IENK-Empfehlungen-2026.pdf".

**2. COVID-19 vaccination in pregnancy (OUTDATED for Switzerland, MISQUOTED for the CDC).** The card says (`api/_lib/pregnancy-vaccines.ts:79`): "ACOG (2026) recommends the current COVID-19 vaccine in any trimester. Since 2025 the CDC leaves it to a decision with your doctor. … In Switzerland the vaccination plan (BAG 2026) advises it in the second or third trimester." Home's Today list also shows COVID-19 as due for every pregnant woman from week 0 (`vaccinesDueNow`).
- *BAG/EKIF, "Empfehlung für die Covid-19-Impfung: Update 2026", Stand 28.09.2026 (BAG-Bulletin 2026, 2, 42-63):* "Die Covid-19-Impfung wird nicht mehr allen Schwangeren empfohlen. Schwangeren ohne Grunderkrankung wird die Impfung nur dann empfohlen, wenn sie nach einer individuellen Nutzen-Risiko-Abwägung als medizinisch indiziert erachtet wird." In English: it is no longer recommended for all pregnant women; without an underlying condition, only after an individual benefit-risk assessment. It is still recommended for "Schwangere mit einer Grunderkrankung gemäss WHO-Definition", ideally from the second trimester (week 12).
- *CDC:* since May 2025 the CDC schedule lists "no guidance/not applicable" for pregnancy (Congressional Research Service IN12684, 28 Apr 2026). It is not a shared decision; that wording applies to children.
- *ACOG 2026 schedule (released 10 June 2026):* COVID-19 vaccination "may occur in any trimester". The app is correct here.
- *Proposed wording (for your decision):* "In Switzerland (BAG, September 2026) the COVID-19 vaccine is recommended in pregnancy if you have a condition that raises the risk of severe COVID-19, ideally from week 12; otherwise only after talking it through with your doctor. ACOG (US) recommends it in any trimester; since mid-2025 the CDC schedule gives no recommendation for pregnancy." Home would then stop listing it as due for everyone.

**3. Vitamin B6 for morning sickness (MISQUOTED).** The pregnancy nutrition card says (`src/components/dashboard/PregnancyNutrition.tsx:48`): "Can ease mild morning sickness, alone or combined with an anti-sickness medicine (RCOG 2024 guideline)." RCOG Green-top 69 (2024) says the opposite about B6 on its own: "A Cochrane review concluded that there is a lack of consistent evidence that pyridoxine is an effective therapy for NVP", and "the combination of doxylamine and pyridoxine was significantly more effective than pyridoxine alone." Only the combination is recommended: "A delayed-release combination of doxylamine and pyridoxine (vitamin B6) is the only licensed treatment of NVP in the UK so can be used first-line for mild-moderate NVP requiring treatment." *Proposed:* "Combined with an anti-sickness medicine (doxylamine) it can ease mild to moderate morning sickness; on its own the evidence is not consistent (RCOG 2024). Ask before you take it."

**4. Blood pressure in pregnancy: the "Stage 1 hypertension" band (MISQUOTED, minor).** In pregnancy mode, readings of 130-139 / 80-89 are labelled "Stage 1 hypertension" under a "Reference: ACOG 2020 hypertension in pregnancy guidance" (`BloodPressureTracker.tsx:72-80, 347`). Stage 1 is an AHA/ACC category; ACOG Practice Bulletin 222 (reaffirmed 2026) uses ≥140/90 (gestational hypertension) and ≥160/110 (severe). Those two thresholds match. *Proposed:* in pregnancy, call 130-139/80-89 "Above normal: mention it at your next check-up", or name AHA/ACC for that band.

**5. Reduced fetal movements: RCOG Green-top 57 has a new edition (UNVERIFIABLE).** The second edition was published in 2026 (online 27 April 2026, DOI 10.1111/1471-0528.70198); the first was from 2011. The full text is behind a paywall. The kick counter (`KickCounter.tsx:196-215`, `kickSession.ts:4-15`) says to call straight away when movements slow down, stop or change, and to get to know her baby's pattern. Sands' 2026 report on the new RCOG messaging says "call … straight away if: baby is moving less; movements feel weaker; movements have stopped", moving away from general language about changes in "patterns". "Call straight away" still holds. Please read the 2026 guideline before keeping the "learn your baby's pattern" framing (the 10-kick session).

**6. ACOG Practice Bulletin 226 has been withdrawn (OUTDATED-SAME, not fixed here).** The chromosome-screening row of the check-ups card cites it (`pregnancySchedule.ts:93-100`). It has been replaced by the ACOG Practice Advisory of January 2026 and SMFM Consult Series #74 (November 2025). The app's text ("offered in every pregnancy; your choice") still matches: "cfDNA screening … be made routinely available to all obstetrical patients"; "every patient has the right to pursue or decline". The citation is a research-library item (`pmid-32804883`), so the replacement belongs in the next library round: add the advisory or SMFM #74, then point the row at it. A label edit alone would break the library link.

## Full table

Where = file:line (screen). Cited = the edition the app names. Current = the edition on 19 Dec 2026.

### Swiss sources

| # | Item | Where | Cited | Current (URL) | Status | Proposed change |
|---|---|---|---|---|---|---|
| 1 | Baby vaccinations, birth to 18 months (6-in-1 and PCV 2/4/12 m, rotavirus 2/4 m with the age limits, MenB 3/5/12-18 m, MenACWY 12-18 m, MMRV 9/12 m, RSV antibody by birth month) | `src/lib/babyVaccineSchedule.ts:82-103` (Baby > Vaccines tab, `BabyTracker.tsx:686`; print summary; Home baby card) | BAG/EKIF Schweizerischer Impfplan 2026 (23 Feb 2026, corr. 16 Apr 2026) | Same; no Impfplan 2027 yet. https://www.bag.admin.ch/de/schweizerischer-impfplan | OK | Watch for Impfplan 2027 (usually Q1). Optional: RSV antibody may now also be clesrovimab, not only nirsevimab (code comment). |
| 2 | Pertussis in pregnancy: ideally weeks 13-26, catch-up to 2 weeks before the due date | `api/_lib/pregnancy-vaccines.ts:37-48` (Pregnancy vaccinations card, Home Today) | Impfplan 2026 | Same | OK | none |
| 3 | Flu: any trimester and 4 weeks after the birth, from mid-October | `pregnancy-vaccines.ts:50-57` | Impfplan 2026 | Same | OK | none |
| 4 | RSV vaccine: 32+0 to 36+0, ideally ≥5 weeks before the due date, due Oct-Mar, once only | `pregnancy-vaccines.ts:60-71` | Impfplan 2026; code: BAG Bulletin "Update 2026" | BAG-Bulletin 2026, 1, 36-88 (29 Sep 2026). https://www.bag.admin.ch/de/bag-bulletin-2026-1-36 | OK | none |
| 5 | COVID-19 in pregnancy | `pregnancy-vaccines.ts:73-80` | Impfplan 2026 | BAG-Bulletin 2026, 2, 42-63 (28 Sep 2026). https://www.bag.admin.ch/de/bag-bulletin-2026-2-42 | **OUTDATED** | Founder question 2 |
| 6 | Vaccinations card sources line | `PregnancyVaccinations.tsx:207-210` | BAG-Bulletins 35 and 36/2025 | RSV Update 2026 replaced Bulletin 36/2025; 35/2025 holds no recommendation | OUTDATED-SAME | **Fixed** (commit 1) |
| 7 | Cervical screening every 3 years 21-70; Pap 21-29, Pap or HPV from 30, no co-testing | `src/lib/cervicalScreening.ts:6-30`, `CervicalScreeningCard.tsx:187`, `ScreeningTracker.tsx:36`, Home Today | SGGG expert letter 97 (30 Jun 2026) | Same. sggg.ch > Fachthemen > Expertenbriefe | OK | none |
| 8 | Fetal RhD test weeks 16-24 with written consent; anti-D at 28-30 weeks only if the baby is RhD+ | `pregnancySchedule.ts:59-63, 139-147` (Pregnancy > Check-ups card) | SGGG letter 94 (Jan 2026) | Same (dated 7 Jan 2026) | OK | none |
| 9 | GBS swab weeks 35-37, vaginal + perianal, self-sampling | `pregnancySchedule.ts:65-69, 148-156` | SGGG CPR 86 (2024) | Same (5 May 2024) | OK | none |
| 10 | OGTT 75 g for all at weeks 24-28; fasting glucose first without risk factors | `pregnancySchedule.ts:127-136` | SGGG letter 81, Gynäkologie 1/2024 | Same (letter dated 4 Oct 2023, printed 1/2024) | OK | none |
| 11 | Insurance: scans 12-14 and 20-23, NIPT from 1:1000, seven check-ups, no cost sharing (week 13 rule until end 2026, from the first day from 2027) | `pregnancySchedule.ts:41-44, 74-123, 158-170` | BAG FAQ "Leistungen bei Mutterschaft" | Page updated "Stand 1. Dezember 2026", same content. https://www.bag.admin.ch/de/krankenversicherung-leistungen-bei-mutterschaft | OK | none |
| 12 | Postnatal check weeks 6-10, midwife visits up to 56 days | `PostpartumDashboard.tsx:65-70` (After the birth > milestones) | BAG FAQ | Same | OK | none |
| 13 | First-trimester pre-eclampsia test covered from 1 Jul 2026 | `pregnancySchedule.ts:47-50, 81-87` | BAG commentary on the KLV changes, 1.7.2026 | Same; KLV Art. 13 b quater in force | OK | none |
| 14 | KLV Art. 12e: smear yearly x2 then every 3 years, HPV screening test not paid; programme mammograms from 50, no deductible | `ScreeningTracker.tsx:33, 36` | KLV Art. 12e | Fedlex versions of 1.8.2026 and 1.1.2027: (b) and (c) unchanged | OK | none |
| 15 | Combined pill: >12 h late = missed | `src/lib/missedPill.ts:175-184, ~305` (missed-pill sheet) | pharmaSuisse/IENK table 2021 | IENK "Notfallkontrazeption bei hormoneller Verhütung" 8.2026: < 48 h since the last pill = low risk. https://www.ienk.ch | **OUTDATED** | Founder question 1 |
| 16 | Emergency pill in Swiss pharmacies; levonorgestrel first choice on hormonal contraception; 5-day pause after ulipristal | `src/lib/stageGuides.ts:20-54` (stage page, Emergency contraception) | IENK / pharmaSuisse (undated) | IENK-Empfehlungen 2026 (May 2026), same advice | OK | none |
| 17 | Pregnancy nutrition: caffeine 1-2 coffees or up to 4 teas; folic acid 400 µg until at least the end of week 12; iodised salt | `PregnancyNutrition.tsx:34, 41, 136, 192`; `IVFNutrition.tsx:26` | BLV brochure, August 2025 | Same edition (FAQ added 17 Jul 2026). https://www.blv.admin.ch/de/ernaehrung-schwangere-und-stillende | OK | none |
| 18 | Baby vitamin D 400 IU a day in the first year, every baby | `PostpartumNutrition.tsx:56` | Federal Commission for Nutrition, 2016 | Same, no newer Swiss statement found | OK | none |
| 19 | Calcium 950 mg to 65, 1000-1200 from 66; vitamin D 600/800 IU | `MenopauseDashboard.tsx:114`, `MenopauseNutrition.tsx:35` | BLV reference values (June 2022) | Same (checked 10 Dec) | OK | none |
| 20 | New Swiss letter not yet cited: SGGG letter 99 "Nicht-hormonelle Therapie von menopausalen Hitzewallungen" (23 Sep 2026, replaces 51) | `stageGuides.ts:56-95` (menopause "without hormones" guide) | NICE NG23 + Menopause Society 2023 | SGGG letter 99 | suggestion | Read letter 99 and add it as the Swiss source if it agrees |

### UK sources

| # | Item | Where | Cited | Current (URL) | Status | Proposed change |
|---|---|---|---|---|---|---|
| 21 | Combined pill: vomiting within 3 h / diarrhoea > 24 h = missed-pill steps | `missedPill.ts:7-11, 24-28` (missed-pill sheet) | FSRH CHC Jan 2019, amended Oct 2023 | Same. cosrh.org | OK | none |
| 22 | Mini-pill: missed at > 3 / 12 / 24 h; condoms 48 h (drospirenone 7 days); vomiting 2 h or 3-4 h | `missedPill.ts:12-17, 29-42` | FSRH POP Aug 2022, amended July 2023 | **Amended 30 Apr 2026** (UKMEC 2025 update); Tables 1-2 unchanged | OUTDATED-SAME | **Fixed** (commit 3, comments) |
| 23 | Incorrect use of combined methods, week-by-week | `missedPill.ts:18-23` | CEU guidance 2020, amended 2021 | Same (amended 6 Jul 2021) | OK | none |
| 24 | Emergency contraception: 72 h / 120 h, copper IUD within 5 days most effective, 5-day pause after ulipristal, test after 3 weeks | `stageGuides.ts:20-54` | FSRH EC 2017, amended 2023 | **Amended April 2026**; timings unchanged. New: breastfeeding need not be interrupted after one dose of ulipristal (the app says nothing about breastfeeding here) | OUTDATED-SAME | **Fixed** (commit 4, comment) |
| 25 | Contraception after the birth (fertile from 3 weeks, LAM conditions, method start times) | `src/lib/postpartumContraception.ts:4-19`; `PostpartumContraceptionCard.tsx:116` | FSRH Contraception After Pregnancy 2017, amended 2020 | Same (amended Oct 2020) | OK | none |
| 26 | UK Medical Eligibility Criteria | `docs/stage-coverage.md` sources only (not on screen) | UKMEC (undated) | UKMEC 2025 (8 Dec 2025) | OK | Docs only: say "UKMEC 2025" at the next docs edit |
| 27 | Hot flushes without hormones: CBT, hypnosis | `stageGuides.ts:95` | NICE NG23 (2024) | **Last updated 15 Apr 2026** (HRT bleeding recs); 1.5.2, 1.5.24 unchanged. https://www.nice.org.uk/guidance/ng23 | OUTDATED-SAME | **Fixed** (commit 2) |
| 28 | Vaginal oestrogen with HRT; pelvic floor training ≥ 3 months | `stageGuides.ts:102-130` | NICE NG23, NG210 (undated) | NG23 updated 2026, same 1.5.5; NG210 (2021) unchanged | OK | none |
| 29 | Period pain card: when to see a doctor | `PeriodPainCard.tsx:261` | NICE NG73, NG88, NG12 (numbers only) | NG73 Nov 2024; NG88 Jul 2026; NG12 Apr 2026 | OK | none (no edition shown) |
| 30 | Reduced fetal movements | `KickCounter.tsx:196-215`, `kickSession.ts:4-15` | RCOG GTG 57 (no year; 2011 edition) | **2nd edition 2026** (paywalled) | UNVERIFIABLE | Founder question 5 |
| 31 | ICP: RCOG threshold 19 µmol/L | `PersonalizedInsights.tsx:639` (lab insight) | RCOG 2022 (GTG 43) | Same; review due 2026, not yet replaced | OK | Recheck in 2027 |
| 32 | Vitamin B6 for morning sickness | `PregnancyNutrition.tsx:48` | RCOG 2024 (GTG 69) | Same edition | **MISQUOTED** | Founder question 3 |

### US and international sources

| # | Item | Where | Cited | Current (URL) | Status | Proposed change |
|---|---|---|---|---|---|---|
| 33 | ACOG maternal immunization (Tdap 27-36, flu any trimester, COVID any trimester) | `PregnancyVaccinations.tsx:207`; `pregnancy-vaccines.ts` | ACOG 2026 schedule | Released 10 Jun 2026 (RSV timing revised 2 Sep 2026). acog.org/clinical/resources/maternal-immunization-schedule | OK | none |
| 34 | CDC on COVID in pregnancy | `pregnancy-vaccines.ts:79` | "Since 2025 the CDC leaves it to a decision with your doctor" | CDC: "no guidance/not applicable" for pregnancy since May 2025 (CRS IN12684) | **MISQUOTED** | Founder question 2 |
| 35 | Chromosome screening offered in every pregnancy, her choice | `pregnancySchedule.ts:93-100` (Check-ups card) | ACOG PB 226 (2020) | **Withdrawn**; ACOG Practice Advisory Jan 2026 + SMFM #74 (Nov 2025), same message | OUTDATED-SAME | Not fixed: library item; founder question 6 |
| 36 | Severe BP in pregnancy ≥ 160/110; ≥ 140/90 gestational hypertension | `BloodPressureTracker.tsx:52-70, 347` | ACOG 2020 (PB 222) | Reaffirmed 2026 | OK | none |
| 37 | "Stage 1 hypertension" band in pregnancy mode | `BloodPressureTracker.tsx:72-80` | ACOG 2020 | Not an ACOG category (AHA/ACC) | **MISQUOTED** (minor) | Founder question 4 |
| 38 | Non-pregnant BP categories | `BloodPressureTracker.tsx:348` | AHA/ACC 2025 | Same | OK | none |
| 39 | Exercise in pregnancy: 150 min/week; lying on the back after ~20 weeks | `PregnancyExercise.tsx:38, 57, 77` | ACOG 2020 (CO 804) | Reaffirmed 2023 | OK | none |
| 40 | Early term 37, full term 39 | `pregnancyWeekData.ts:16`, `PregnancyTracker.tsx:248` | ACOG CO 579 | Reaffirmed 2025 | OK | none |
| 41 | First period: see a doctor at 15 (13 without puberty signs) | `stageGuides.ts:141-156` | ACOG CO 651 | Reaffirmed 2025 | OK | none |
| 42 | ICP: SMFM threshold 10 µmol/L | `PersonalizedInsights.tsx:639` | SMFM 2021 (#53) | Reaffirmed 2024 | OK | none |
| 43 | Mammogram every 2 years 40-74 | `ScreeningTracker.tsx:33` (Screening card) | USPSTF 2024 | Same | OK | none |
| 44 | Bone density from 65, earlier with risk | `ScreeningTracker.tsx:34`, `MenopauseDashboard.tsx:114` | USPSTF 2025 | Same | OK | none |
| 45 | Bowel screening from 45 | `ScreeningTracker.tsx:35` | USPSTF 2021 | Same, no update in progress | OK | none |
| 46 | BP check yearly from 40 | `ScreeningTracker.tsx:38` | USPSTF 2021 | Same | OK | none |
| 47 | Diabetes screening every 3 years from 35 | `ScreeningTracker.tsx:40` | ADA (undated); USPSTF 2021 | ADA Standards of Care 2027 (14 Dec 2026): 2.12b/c same | OK | none (no ADA year shown) |
| 48 | Glucose test from week 24 | `pregnancySchedule.ts:118-124` | USPSTF 2021 | Same | OK | none |
| 49 | Folic acid 400 µg | `PersonalizedInsights.tsx:183` | USPSTF 2023 | Same | OK | none |
| 50 | Menopause: CBT and hypnosis; soy and herbal remedies not recommended | `MenopauseDashboard.tsx:108`, `MenopauseNutrition.tsx:49, 64`, `stageGuides.ts:95` | Menopause Society 2023 | Same, no newer statement | OK | Optional: ACOG published a menopause symptoms guideline in Nov 2026 (PMID 42878500) |
| 51 | No routine vitamin D tests | `MenopauseNutrition.tsx:35` | Endocrine Society 2024 | Same | OK | none |
| 52 | Endometriosis: no CA-125 for diagnosis | `PersonalizedInsights.tsx:426` | ESHRE 2022 | Same | OK | none |
| 53 | Missed-pill sources line | `missedPill.ts:183` | CDC US SPR 2024 | Same | OK | none |
| 54 | WHO missed-pill thresholds | `missedPill.ts:51-52` (code comment) | WHO SPR 3rd ed. 2016 | **4th ed. 3 Nov 2025** (and MEC 6th ed.); not compared | UNVERIFIABLE | Compare at the next contraception round; nothing on screen cites it |
| 55 | From 65, balance and strength on 3+ days | `MenopauseDashboard.tsx:116` | WHO 2020 | Same | OK | none |
| 56 | Cycle regularity, normal length | `CycleHistoryCard.tsx:114`, `healthOverview.ts:175` | FIGO 2018 | Same | OK | none |
| 57 | Anaemia check at first visit and 28 weeks | `src/lib/labRecheck.ts:49, 109` (lab recheck hints) | FIGO 2025 | Same (PMID 41031541) | OK | none |
| 58 | Pregnancy weight gain ranges | `PregnancyWeightTracker.tsx:311, 374, 455` | IOM 2009 | Still the reference (NASEM workshop 2025, nothing replaces it) | OK | none |
| 59 | Newborn 8-12 feeds a day | `BabyTracker.tsx:344` (Feed tab) | AAP 2022 | Same edition; "8-12" not in the abstract, full text not read | UNVERIFIABLE | Low priority; NHS gives the same range |
| 60 | TTC: see a doctor after 12 months, 6 from 35 | `src/lib/ttc.ts:232-240` (Trying since card) | ASRM 2023 | Same | OK | none |

Not re-checked this round (no new edition expected, checked 2-10 December): AWMF first-trimester ultrasound guideline 2025 (Check-ups card), NICE NG257 fertility (March 2026), WHO Child Growth Standards 2006 (growth charts) and the NHS pages (warning signs, contraception methods, periods). These are counted among the OK rows only where listed above.

## Watch list (next editions expected)

- BAG Schweizerischer Impfplan 2027: usually published Feb-Apr; re-check the baby and pregnancy schedules then.
- RCOG GTG 43 (ICP): review due 2026.
- WHO SPR 4th edition: compare the missed-pill thresholds.
- USPSTF: cervical cancer screening and perinatal depression updates are in their final stage (the app cites SGGG and EPDS/Cox, not USPSTF, for these).

## Resolved 2026-12-21

Founder rule: medical content follows the official guideline the app cites, decided without asking her. Every source below was opened again on 21 December 2026. Branch `guideline-fixes-1221`.

### Outdated and misquoted advice (changed)

| # | Where | Old text | New text | Source |
|---|---|---|---|---|
| 15 (Q1) | `src/lib/missedPill.ts` (`MISSED_AFTER_HOURS`, `classifyLate`, combined branch of `missedPillGuidance`, `SWISS_COMBINED_SOURCE`, `COMBINED_RULE_LINE`, `SOURCES_LINE`, `LATE_CHOICES`); missed-pill sheet | "Combined pill: up to 12 hours late is a late pill, more than 12 hours is a missed one (Swiss rule, pharmaSuisse/IENK table, 2021; UK guidance allows 24 hours)." Missed at >12 h, two or more at >36 h; one pill missed in week 1 → "emergency contraception is needed" + 7 days of condoms; one missed in week 3 → skip the break; two or more in any week → EC needed. Hour buttons "24–36 h", "More than 36 h". | "Combined pill: less than 24 hours late (less than 48 hours since your last pill) is a late pill; 24 hours late or more is a missed one (Swiss pharmacists' guidance, IENK, August 2026, the same as UK guidance). Some pill leaflets give a shorter time: if yours does, ask your pharmacist." Missed at ≥24 h, two or more at ≥48 h. One pill missed: low risk, no EC, no condoms if the 7 days before were correct, except the first pill of a pack (break more than a day too long) → EC recommended + 7 days of condoms. Two to seven missed: week 1 EC recommended; weeks 2-3 no EC if the pills before were correct; always condoms until 7 pills in a row; week 3 no break; more than 7 → new pack. "If you are unsure, or you would like it anyway, a pharmacist can still give you emergency contraception." Buttons "24–48 h", "48 h or more". Sources line names "IENK, August 2026, Notfallkontrazeption bei hormoneller Verhütung". | IENK, "Notfallkontrazeption bei hormoneller Verhütung", © IENK / 8.2026, p. 3: "Zeit seit letzter Einnahme < 48 Stunden → Niedriges Risiko, Vergessene Tablette einnehmen"; "1 Pille → Niedriges Risiko*"; "2 bis 7 Pillen": Woche 1 "Hohes Risiko … + 7 Tage Barrieremethode", Woche 2/3 "Niedriges Risiko* … + 7 Tage Barrieremethode", Woche 3 "ohne Pause nächste Packung anschliessen"; "> 7 Pillen → Hohes Risiko, Neue Packung beginnen"; restart ≥ 24 h late after the break = high risk; "Im Zweifelsfall und auf Wunsch … wird die Abgabe der NK immer empfohlen". https://www.ienk.ch/wp-content/uploads/2026/08/Notfallkontrazeption-hormolle-Verhuetung-8-2026.pdf |
| 15 (library) | `scripts/research/swiss-sources.mjs`, `api/_lib/research/library.json`, `guideline-page.ts` (new publisher "IENK", host ienk.ch), `library-embeddings.json` | Library item "… (IENK / pharmaSuisse table, 2021)" with the 12-hour rule (id `gp-ienk-differenziertes-vorgehen-bei-fehlerhafte-57a835`); CDC item said "Swiss guidance is stricter … more than 12 hours late" | Item replaced by "… (IENK flowchart, August 2026)" (id `gp-ienk-notfallkontrazeption-hormolle-verhuetung-d8abfa`), old id removed; CDC item: "so does the Swiss pharmacists' guidance (IENK, August 2026); some pill leaflets give a shorter time" | Same IENK PDF |
| 5, 34 (Q2) | `api/_lib/pregnancy-vaccines.ts` (COVID-19 entry, `vaccinesDueNow`); `PregnancyVaccinations.tsx` (status, sources line); `calendar-feed.ts`; Home Today and phone reminders (via `vaccinesDueNow`) | "ACOG (2026) recommends the current COVID-19 vaccine in any trimester. Since 2025 the CDC leaves it to a decision with your doctor. Pregnancy raises the risk of severe COVID-19. In Switzerland the vaccination plan (BAG 2026) advises it in the second or third trimester." Shown as "Due now" from week 0 on the card, Home and push reminders; "once per season". | "In Switzerland the COVID-19 vaccine is no longer recommended for all pregnant women (BAG, Covid-19 recommendation Update 2026, 28 September 2026). It is recommended, ideally from week 12, if you have a condition that raises the risk of severe COVID-19, such as a chronic heart, lung, kidney or liver disease, diabetes, obesity, a neurological condition or a weakened immune system. Without such a condition, only if your doctor finds it medically needed after weighing the benefits and risks for you. ACOG (US, 2026) recommends it in any trimester; since May 2025 the CDC schedule no longer recommends it routinely in pregnancy." Window "Ideally from week 12, if advised for you", "as indicated"; status "Ask your doctor whether it is advised for you"; never in Home's Today list, phone reminders or the calendar feed. Sources line adds "COVID-19: BAG-Bulletin 2026, 2, Update 2026 of 28 September 2026". | BAG/EKIF "Empfehlung für die Covid-19-Impfung: Update 2026", Version vom 28.09.2026 (BAG-Bulletin 2026, 2, 42-63), ch. 4.3: "Die Covid-19-Impfung wird nicht mehr allen Schwangeren empfohlen"; "idealerweise ab dem zweiten Trimester (ab 12 Schwangerschaftswochen)" for "Schwangere mit einer Grunderkrankung gemäss WHO-Definition: Chronische Herz-Kreislauf-, Atemwegs-, Nieren- und Lebererkrankungen, Diabetes mellitus, Adipositas, neurologische Erkrankungen und Erkrankungen, die das Immunsystem schwächen"; "Schwangere ohne Grunderkrankung nur, wenn die Impfung nach einer individuellen Nutzen-Risiko-Abwägung als medizinisch indiziert erachtet wird". CDC adult schedule addendum (29 May 2025): "the schedule incorporates the HHS directive regarding COVID-19 vaccine recommendations … Changes were made to tables and notes for COVID-19 vaccines in pregnant women"; routine COVID-19 note now "Age 19–64 years (not pregnant)". |
| 5 (library) | `swiss-sources.mjs` / `library.json` item "Swiss vaccination schedule 2026: vaccinations before and during pregnancy" | "… and a COVID-19 vaccine in the second or third trimester"; key point "COVID-19 in the second or third trimester" | Summary and a new key point give the BAG Update 2026 wording above | BAG Update 2026, as above |
| 32 (Q3) | `PregnancyNutrition.tsx` (Vitamin B6) | "Can ease mild morning sickness, alone or combined with an anti-sickness medicine (RCOG 2024 guideline). Ask before you take it." | "Combined with an anti-sickness medicine (doxylamine) it can ease mild to moderate morning sickness; on its own the evidence is not consistent (RCOG Green-top Guideline 69, 2024). Ask before you take it." | RCOG Green-top Guideline 69 (2024): "A delayed-release combination of doxylamine and pyridoxine (vitamin B6) is the only licensed treatment of NVP in the UK so can be used first-line for mild-moderate NVP requiring treatment"; "a lack of consistent evidence that pyridoxine is an effective therapy for NVP" |
| 37 (Q4) | `BloodPressureTracker.tsx` (pregnancy mode) | 130-139 / 80-89 labelled "Stage 1 hypertension"; footer "Reference: ACOG 2020 hypertension in pregnancy guidance." | Pregnancy label "Above normal: mention it at your next check-up" (menopause keeps the AHA/ACC "Stage 1 hypertension"); footer "Reference: ACOG Practice Bulletin 222, Gestational hypertension and preeclampsia (2020): 140/90 or higher is the high blood pressure range in pregnancy." (no "reaffirmed 2026": acog.org is paywalled, so the reaffirmation could not be checked) | ACOG PB 222 (≥140/90 gestational hypertension, ≥160/110 severe); "Stage 1" is AHA/ACC 2025 only |

### Unverifiable items (tried again 2026-12-21)

| # | Item | Result | What was done |
|---|---|---|---|
| 30 (Q5) | Reduced fetal movements, RCOG GTG 57 | **Still unverifiable.** 2nd edition BJOG 2026;133(8):e70-e92 (PMID 42046127): PubMed has no abstract, Wiley returns 403, the RCOG page has no recommendations. | **Softened (re-sourced).** Nothing on screen named RCOG; the comments in `kickSession.ts` and `KickCounter.tsx` no longer cite GTG 57 and now quote the NHS page "Your baby's movements" (reviewed 8 July 2024), which supports every sentence on screen: "There's no set number of movements", "get to know your baby's usual pattern", call "immediately" if moving less, not moving, or "a change to your baby's usual pattern", "Do not wait until the next day", "Do not use a home doppler". On-screen text unchanged. |
| 54 | WHO SPR missed-pill thresholds (code comment) | **Verified.** WHO SPR 4th ed. (3 Nov 2025) read in full: it counts pills, not hours (30-35 µg EE: 1-2 missed → no extra protection; 3 or more → condoms until 7 active pills in a row, week 3 skip the inactive pills, week 1 consider EC; ≤20 µg: 2 or more missed already take the 3-or-more steps). | The `missedPill.ts` comment said WHO SPR 3rd ed. "use the same thresholds", which was wrong; it now quotes the 4th edition and says the app uses the stricter IENK / CoSRH line. Comment only. |
| 59 | Newborn 8-12 feeds a day (AAP 2022) | **AAP still unverifiable** (publications.aap.org 403). CDC "How Much and How Often to Breastfeed" (16 Apr 2026): "Your baby will breastfeed about 8 to 12 times in 24 hours." | **Re-sourced.** The `BabyTracker.tsx` comment now cites CDC (16 Apr 2026) and NHS instead of AAP 2022. On-screen text ("Newborns typically feed 8–12 times in 24 hours") unchanged. |

### Citation-only update (row 35, question 6)

| Where | Old | New | Source |
|---|---|---|---|
| `src/lib/pregnancySchedule.ts` chromosome-screening row (Check-ups card) | "ACOG Practice Bulletin 226, 2020" → `pmid-32804883` (withdrawn) | "SMFM Consult Series #74, November 2025" → `pmid-42597105` | SMFM Consult Series #74 (Pregnancy 2025;1(6):e70139, 18 Nov 2025): "cfDNA screening for common aneuploidies (trisomies 21, 18, and 13) be made routinely available to all obstetrical patients"; "every patient has the right to pursue or decline prenatal genetic screening and diagnostic testing". The row's text ("Offered in every pregnancy"; "Your choice whether to have it") is unchanged. |
| `api/_lib/research/library.json` | no item | New PubMed item `pmid-42597105`, summary written from the abstract only; kept by future `build-library.mjs` runs (existing items are re-fetched by PMID with their summary reused). `build-library.mjs` `GUIDELINE_TITLE` now also matches "consult series" so a rebuild keeps it a guideline (PubMed types it only "Journal Article"). The withdrawn PB 226 item stays in the library as history. | PubMed 42597105 |

### Also updated

- `docs/stage-coverage.md`: "Swiss pharmacists' 12-hour rule" → IENK 8.2026 (24 h); sources line names the IENK 8.2026 flowchart and FSRH EC amended April 2026.
- `library-embeddings.json` re-built offline (`embed-library.mjs`): only the four changed or new items differ (IENK 8.2026, BAG vaccination schedule, CDC missed pill, SMFM #74); the old IENK 2021 vector is gone.
- Ask AI tests (`ask-ai-audit.test.ts`, `ask-ai-prompt.test.ts`) now expect the IENK 8.2026 item where they expected the 2021 table; it still leads missed-pill questions.

Gate on the branch: `npm run typecheck` (tsc -b + API config) green; `vitest` 413 files / 4062 tests passed (3 skipped, as on main); `vite build` green.

### Still open

- Ring and patch: the app keeps the stricter leaflet limits (ring out < 3 h, patch off < 24 h) and cites the leaflets; IENK 8.2026 and FSRH allow < 48 h for both. Not changed (the app does not cite IENK for these), but the founder may want the IENK line.
- Row 20 suggestion (SGGG letter 99 for the menopause "without hormones" guide) and row 26 (UKMEC 2025 in docs) not touched.
- RCOG GTG 57 2nd edition: read it when a copy is available, before citing RCOG on the kick counter again.

### Review fixes (independent medical review, PASS WITH FIXES, 2026-12-21)

| Where | Old | New | Source |
|---|---|---|---|
| `missedPill.ts` desogestrel | Missed at more than 12 h late; exactly 12 h = late ("Up to 12 hours late counts as a late pill"); button "3–12 h"; EC "if you had sex without a condom since the pill was due, or before protection is back … may be needed" | Missed at 12 h late or more ("Less than 12 hours late (less than 36 hours since your last pill) counts as a late pill"; title "Pill missed (12 hours late or more)"); button "3 to under 12 h"; EC "If you had sex without a condom in the last 5 days, emergency contraception is recommended". Traditional mini-pill keeps FSRH (more than 3 h). | IENK 8.2026 p. 4: "< 36 Stunden" = low risk; "≥ 36 Stunden" = "Hohes Risiko"; flowcharts apply to sex "< 5 Tage" |
| `missedPill.ts` combined, more than 7 missed | "…start a new pack instead, and ask a pharmacist about emergency contraception today." | "…start a new pack instead and use condoms for 7 days; if you had sex without a condom in the last 5 days, emergency contraception is recommended." The week 2-3 box now says "with no more than 7 pills missed, emergency contraception is not needed if …" | IENK 8.2026 p. 3: "> 7 Pillen → Hohes Risiko, Neue Packung beginnen + 7 Tage Barrieremethode" |
| `missedPill.ts` combined, "pills taken correctly" condition | "if the pills in the 7 days before were taken correctly" | "if you took your pills correctly in the last 7 days (or the 7 days before your break)" (two or more missed: "in the 7 days before the missed ones (or the 7 days before your break)") | IENK 8.2026 p. 3: "nur bei korrekter Einnahme in den letzten 7 Tagen bzw. in den 7 Tagen vor der Pause" |
| `BloodPressureTracker.tsx` footer | "(2020, reaffirmed 2026)" | "(2020)": the reaffirmation could not be verified (acog.org paywalled) | ACOG PB 222 |
| `stageGuides.ts` emergency contraception guide | Source "IENK / pharmaSuisse, sexuelle-gesundheit.ch" | "IENK, August 2026, ienk.ch" (advice unchanged) | IENK 8.2026 p. 2; IENK recommendations May 2026 |
| `docs/research-gaps.md` round 22 | names the removed library id | dated note: replaced by `gp-ienk-notfallkontrazeption-hormolle-verhuetung-d8abfa` | |

New tests pin pack days 7/8 (week 1 bound), 14/15/21 (week 3 bounds), 21/22 (break), the "in doubt" line and the >7 step in the two-or-more branch, and the desogestrel 12 h boundary. The reviewer's mutation script (adapted to the new desogestrel code, plus 3 new mutants) kills 30 of 30 mutants.
