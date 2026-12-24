# Citation-accuracy audit, round 2, 24 December 2026

Follows `docs/qa-2026-12-24-citations.md` (round 1), `docs/guideline-audit-2026-12-19.md` (with its 21 December resolutions) and `.planning/CITATIONS_2026-12-10.md`. Items already settled there were rechecked only for a newer edition. The founder-pending strings on branch `medtext-proposal-1224` (cost-sharing 2027, BLV protein / fibre, Swiss maternity leave, SGGG 75 g OGTT, NG12 removal, IVF couples) were not touched.

Pages were opened on 24 December 2026, using primary sources only: cosrh.org, nice.org.uk (curl), sggg.ch, ahajournals.org / heart.org, escardio.org / guidelines.fmh.ch, mayocliniclabs.com, journals.sagepub.com (ATA 2026) and PubMed E-utilities. No medical advice or on-screen wording was changed.

## Citation fix (code only, nothing on screen)

| Where | Was | Now | Why |
|---|---|---|---|
| `src/lib/hormone-reference.ts` `PHASE_RANGES` (LH, estradiol, progesterone; 12 rows) | `source: 'Mayo'` | `source: NOT_MAYO` ("Unverified: labelled Mayo before 2026-12-24, does not match the current Mayo Clinic Labs catalog"), with the Mayo values in a comment | Mayo Clinic Labs catalog, read 24 Dec: **LH** (602752) follicular 1.9-14.6, midcycle 12.2-118.0, luteal 0.7-12.9, postmenopausal 5.3-65.4 IU/L (app: 2-10, 14-96, 1-11, 8-33). **Estradiol** (EEST, LC-MS/MS): "Premenopausal: 15-350 pg/mL", "Postmenopausal: <10 pg/mL", no phase split (app: 19-144 / 64-357 / 56-214 / 0-20). **Progesterone** (PGSN): "Follicular phase: < or =0.89", "Ovulation: < or =12", "Luteal phase: 1.8-24", "Post-menopausal: < or =0.20 ng/mL" (app: 0.1-0.7 / 0.1-1.5 / 1.7-27 / 0-0.5). The `source` field is not rendered anywhere and no test reads it. The numbers are unchanged (question R2-6). |
| Same file, `AMH_BY_AGE` comment | "Seifer 2011 … Percentile bands are approximate." | Adds that Seifer reports medians, means and SDs, not p5 / p95 | PubMed 21074758 abstract: "Single-year-specific median, mean, and SD values are summarized in Table 1." The p5-p95 band is shown on Records ("median … (p5 … – p95 …)"). |

## Checked and correct (no change)

| Item | Source checked | Result |
|---|---|---|
| Missed pill: FSRH CHC "Jan 2019, amended Oct 2023"; POP "Aug 2022, amended 30 Apr 2026"; CEU incorrect use "2020, amended 2021"; EC "2017, amended April 2026" | cosrh.org listings and PDF info boxes ("Progestogen-only Pills August 2022 (Amended April 2026)", "30 April 2026 Updated based on UKMEC 2025"; EC "March 2017 (Amended April 2026)") | OK, current editions. POP review date August 2027. |
| POP thresholds (traditional > 3 h, desogestrel > 12 h, drospirenone > 24 h; condoms 48 h / drospirenone 7 days), 24+4 combined packs on the Swiss leaflets | As audited 19-21 Dec; no newer CoSRH or IENK edition found | OK |
| Medicines that weaken hormonal contraception (rifampicin, some epilepsy medicines, St John's wort; most antibiotics do not), `ContraceptionDashboard.tsx` | FSRH/CoSRH Drug Interactions with Hormonal Contraception (May 2022), as cited in POP 2022 §15.1 and CHC §7.2.3: enzyme inducers reduce all CHC and POP effectiveness "during use … and for 28 days after stopping" | OK. The line has no source on screen (optional: add "CoSRH 2022"). |
| Emergency contraception guide (`stageGuides.ts`): pharmacy without prescription, 72 h / 120 h, levonorgestrel on hormonal methods, 5-day pause after ulipristal, copper IUD within 5 days, test at 3 weeks or 7 days late | IENK 8.2026 (19-21 Dec audit); FSRH EC amended April 2026 (timings unchanged; new: no breastfeeding break after UPA-EC, drospirenone added to Tables 1 and 5) | OK |
| Cervical screening: every 3 years 21-70, Pap 21-29, Pap or HPV from 30, no co-testing, HPV screening test not paid | SGGG Expertenbrief 97 (30.06.2026, replaces 50): "zytologisches oder primäres HPV-Screening alle 3 Jahre von 30 bis 70 Jahren"; "Von der Co-Testung wird deshalb … abgeraten"; "der HPV-Test im primären Screening [wird] von der Grundversicherung weiterhin nicht übernommen" | OK |
| HPV vaccine line on the cervical card (11-14, catch-up to 26, BAG) | BAG HPV page (round 1). New: SGGG Expertenbrief 96 "HPV-Impfung" (May 2026, replaces 74), not cited by the app | OK |
| EPDS: 10 items and answer wording, scoring 0-3 per item, item 10 flag, "past 7 days", ≥10 / ≥13 bands; Cox, Holden, Sagovsky, Br J Psychiatry 1987;150:782-786 | PubMed 3651732 (title, journal, pages); item wording against the published scale | OK |
| PMS check: PSST items (14 + 5) and the PMDD / moderate-severe PMS rule; Steiner, Macdougall, Brown, Arch Womens Ment Health 2003, PMID 12920618; DSM-5 two cycles of prospective daily ratings | PubMed 12920618 | OK |
| Menopause NICE NG23 section numbers cited in code (1.3.1, 1.3.2, 1.3.5, 1.3.6, 1.7.2, 1.7.3) | NG23 recommendations (last updated 15 Apr 2026) verbatim, e.g. 1.3.5 "Do not use a follicle-stimulating hormone (FSH) blood test … in people using combined oestrogen and progestogen contraception or high-dose progestogen"; 1.7.2 "elevated FSH levels on 2 blood samples taken 4 to 6 weeks apart" | OK. NG23 1.8.5 (2026) refers unscheduled bleeding on HRT to the BMS guidance, as the HRT bleed text's comment says. |
| Non-hormone menopause statement, PMID 37252752 | PubMed: "The 2023 nonhormone therapy position statement of The North American Menopause Society", Menopause 2023 | OK |
| Prolactin line 25 ng/mL (Melmed 2011) and the Records range 4-23 "Mayo female" | PubMed 21296991 (JCEM 2011;96:273-88); Mayo PRL: females ≥ 18 y "4.8-23.3 ng/mL" | OK |
| Testosterone line 58 ng/dL (Haring 2012) | PubMed 22162468 (JCEM 2012;97:408-15) | OK (see R2-6 for the 15-70 range beside it) |
| Pregnancy TSH insight: "ATA (2026) uses 0.1-4.0 in the first trimester", "on thyroid medicine usually kept below 2.5" | ATA 2026 (Thyroid 2026;36:481-544, PMID 42219800), Recommendations Table 1: "a TSH reference interval of 0.1-4.0 mU/L can be used during the first and second trimesters"; Table 10: "a TSH within the normal range but below 2.5 mU/L may be targeted" | OK (the guideline also covers the second trimester; see R2-5) |
| Non-pregnant BP bands (normal < 120/80, elevated 120-129/< 80, stage 1 130-139 or 80-89, stage 2 ≥ 140 or ≥ 90), "AHA/ACC 2025 (same categories as 2017)" | 2025 AHA/ACC guideline, Table 4 ("Adapted … from Whelton et al.") | OK |
| IVF warning signs and trigger lines (`ivfRedFlags.ts`, `ivfJourney.ts`) | Audited 22 Dec (USZ, HUG, Fertisuisse, HFEA). The RCOG OHSS page is bot-blocked today, so it was not re-read | Not rechecked |
| Beta-hCG (NICE NG126 1.8.5-1.8.8) | Audited 22 Dec | Not rechecked |

## Questions for the founder (advice not changed)

Urgent first.

**R2-1. Blood pressure: the crisis footnote sends her to the doctor, the warning sends her to 144 (the QA tester's finding, confirmed; safety-relevant).** In `BloodPressureTracker.tsx`, outside pregnancy:
- the toast after a high reading: "… in the hypertensive-crisis range. Re-measure after 5 minutes of rest; if it stays this high, call your doctor now. With chest pain, breathlessness or vision changes, call 144." (`BP_CRISIS_144`);
- the footer: "≥180/≥120 is a hypertensive crisis — call your doctor right away." There is no 144 and no symptom rule.

The AHA's own patient page ("When To Call 911 About High Blood Pressure", reviewed 14 Aug 2025) splits the two: above 180/120 with no symptoms is "severe hypertension", and she should "contact your healthcare professional as soon as possible". If she has symptoms, "Call 911 … Chest pain, Shortness of breath, Back pain, Numbness, Weakness, Change in vision, Difficulty speaking". Three gaps follow:
- (a) the footer has no 144;
- (b) the app's 144 list leaves out back pain, numbness or weakness, and difficulty speaking (stroke signs);
- (c) the AHA re-measures after "at least 1 minute", where the app says 5 minutes of rest (stricter, which is fine).

*Proposed:* footer "Above 180/120: re-measure; if it stays this high, call your doctor today. With chest pain, breathlessness, back pain, numbness or weakness, trouble speaking or vision changes, call 144." Use the same symptom list in `BP_CRISIS_144`. In pregnancy the footer ("Severe range (≥160/≥110): call your doctor or maternity unit straight away") also has no 144. The pre-eclampsia warning signs live separately in `pregnancyWarnings.ts`.
Sources: https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings/when-to-call-911-for-high-blood-pressure ; https://www.ahajournals.org/doi/full/10.1161/HYP.0000000000000249 (§6.2).

**R2-2. Blood pressure: the crisis line starts at exactly 180/120, but the guideline says above it (minor, wording and code).** The 2025 AHA/ACC guideline says: "Severe hypertension in nonpregnant individuals, defined as blood pressure >180/120 mm Hg". The app uses `sys >= 180 || dia >= 120`, and the footer prints "≥180/≥120". This is stricter and safe. *Options:* keep it, or use > 180 / > 120 to match the source.

**R2-3. Blood pressure: the Swiss reference is ESC 2024, not AHA/ACC, and home readings have lower thresholds (medium).** Swiss practice follows the 2024 ESC guideline, which is listed on the FMH "Guidelines Schweiz" platform (Swiss Society of Cardiology, valid to 2028). It defines hypertension as office BP ≥ 140/90, but **home BP ≥ 135/85**, and "elevated BP" as 120-139 / 70-89. The tracker logs home readings and applies the AHA/ACC office categories ("Stage 1" at 130/80, "Stage 2" at 140/90). The 140/90 line is the European office threshold. For home readings ESC uses 135/85. *Options:* (a) keep AHA/ACC and say on the card that the categories are for clinic readings; (b) add the Swiss/ESC line "at home, 135/85 or higher on repeated readings counts as high blood pressure (ESC 2024)". Source: https://www.escardio.org/guidelines/clinical-practice-guidelines/all-esc-practice-guidelines/elevated-blood-pressure-and-hypertension/ (Table 5); https://www.guidelines.fmh.ch/index_detail.cfm?id=B83A109B7665CB7218568364288B93EA&l=1

**R2-4. Pregnancy TSH 2.5-4.0 is flagged "Thyroid needs monitoring during pregnancy" for every pregnant user (medium).** `PersonalizedInsights.tsx` (around line 290) fires above 2.5. ATA 2026, the guideline the card itself cites, uses 0.1-4.0 as the fallback normal range in the first and second trimesters. It applies the < 2.5 target only to "women using levothyroxine prior to or during pregnancy". For mild subclinical hypothyroidism after the first trimester, it says "levothyroxine treatment should not be offered and follow-up TSH testing can be performed after 4-6 weeks". An untreated woman with a TSH of 3.0 is therefore within the ATA range, but she gets the "attention" card. *Options:* show the card above 4.0 (or above her lab's pregnancy range), and keep 2.5 only when she logs thyroid medicine. Source: https://journals.sagepub.com/doi/full/10.1177/10507256261445624 (Recommendations Tables 1 and 10).

**R2-5. The same card says "0.1-4.0 in the first trimester"; ATA 2026 says first and second (low).** *Proposed:* "… uses 0.1-4.0 in the first and second trimesters".

**R2-6. The cycle-phase hormone ranges on Records match no current source (medium).** Records > panel detail shows "by cycle phase" ranges for FSH, LH, estradiol and progesterone, and an AMH "median (p5 – p95)" for her age. The fix above corrected the code labels only. On screen:
- **LH** midcycle 14-96 and postmenopausal 8-33 IU/L; current Mayo is 12.2-118.0 and 5.3-65.4.
- **Estradiol** postmenopausal 0-20 pg/mL; Mayo (LC-MS/MS) is < 10.
- **Progesterone** "midcycle 0.1-1.5" ng/mL; Mayo gives ovulation ≤ 12. Luteal 1.7-27; Mayo 1.8-24.
- **FSH** ("LabCorp-style", not re-read: LabCorp blocks scripts) 3-10 / 4-25 / 1.5-9 / 26-135; Mayo is 2.9-14.6 / 4.7-23.2 / 1.4-8.9 / 16.0-157.0.
- **AMH** p5 / p95 are not in Seifer 2011, which gives medians, means and SDs.
- The **testosterone** range shown, 15-70 ng/dL "LabCorp female", sits beside the app's own "raised" line of 58 ng/dL (Haring 2012), so a value of 60-70 is both "in range" and "raised".

Her lab's own range is shown first ("your lab's range …"), so the risk is low, but the app's numbers are cited to no real source. *Options:* (a) use the Mayo catalog values with "Mayo Clinic Laboratories" named; (b) drop the static phase ranges and show only her lab's range; (c) keep them as "typical ranges, labs differ" with no source. For AMH, either drop p5 / p95 or cite a source that publishes percentiles. Sources: https://www.mayocliniclabs.com/test-catalog/overview/602752 (LH), /602753 (FSH), /81816 (EEST), /8141 (PGSN); PubMed 21074758.

**R2-7. The HRT evidence note cites the 2015 Endocrine Society and 2017 AACE statements; newer ones are in the library (low).** `api/_lib/research/evidence-notes.ts` `hrt` picks PMIDs 26444994 (2015) and 28703650 (2017). The library already holds The Menopause Society 2022 hormone therapy position statement (`pmid-35797481`), and NICE NG23 was updated on 15 Apr 2026. The shown takeaways ("benefits may exceed risks … under 60 or within 10 years of menopause"; transdermal oestrogen lower clot risk) still agree with the 2022 statement. *Proposed:* swap one pick for `pmid-35797481` at the next evidence-note edit. That changes the text on screen, which is why it was not done here.

**R2-8. Mammogram description leads with USPSTF 40-74; the Swiss rule is 50+ in cantonal programmes (low).** `ScreeningTracker.tsx` "mammogram": "Every 2 years from 40 to 74 (USPSTF 2024). In Switzerland, many cantons run programmes that invite women from 50 every 2 years …". The Swiss rule is in the text, but second. Round 1 confirmed swisscancerscreening.ch: 50-69/74, 18 cantons. *Proposed:* put the Swiss sentence first, with USPSTF as "in the US, from 40". The colonoscopy row has the same order (USPSTF 45 first; KLV Art. 12e covers 50-69).

**R2-9. EPDS bands in pregnancy (low).** The screener uses the same ≥ 10 / ≥ 13 bands in pregnancy. Cox 1987 validated them postnatally. The antenatal validation (Murray & Cox, J Reprod Infant Psychol 1990, not in PubMed) suggested a higher antenatal cut-off (14/15). Many perinatal programmes use ≥ 13 in both. Keeping the lower bands is the cautious choice. *Options:* keep (and say "postnatal cut-offs, also used in pregnancy"), or adopt a pregnancy cut-off. No change proposed unless you want one.

## Not found / not checked

- The IVF clinic-date logic (stim day 1 = first stimulation day; trigger as an exact time; retrieval "about 36 hours" after the trigger) is a product rule with no claim to cite. The RCOG OHSS page and the Mayo pages block scripts. Mayo was read through a page-reader service, and RCOG was not re-read.
- Swiss emergency-contraception availability (pharmacist consultation, no prescription, minors) rests on IENK 8.2026, already read on 19-21 Dec.
- Pregnancy pertussis, flu, RSV and COVID-19: no newer BAG/EKIF document than the ones cited (Impfplan 2026; BAG-Bulletin 2026, 1 and 2). Impfplan 2027 is expected in Q1 2027 (watch list).

## Watch list

- Impfplan 2027 (Q1 2027): pregnancy and baby schedules.
- CoSRH POP review date August 2027; CHC review was due January 2024 (still the October 2023 amendment).
- NHS "Signs that labour has begun" re-review (from round 1).

## Gates

`npm run typecheck` (tsc -b + API + e2e configs) green; `vitest run` 483 files passed, 1 skipped (5011 tests passed, 4 skipped); `vite build` green.
