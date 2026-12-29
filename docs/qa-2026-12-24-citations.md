# Citation-accuracy audit, 24 December 2026

Builds on `.planning/CITATIONS_2026-12-10.md` (card wording) and `docs/guideline-audit-2026-12-19.md` (editions, with the 21-22 December resolutions). Items checked there were not redone. This round covers what neither audit reached:

- the 35 hand-written **official-source items in the research library** (`gp-…` in `api/_lib/research/library.json`, from `scripts/research/swiss-sources.mjs`), which the Ask AI chat cites. Only their links had been opened before; their summaries had not been checked against the pages.
- the **help lines** (143, the English 143 line, 144, 145, 147, the quit line).
- the **cards no audit had named**: contraction timer, pelvic-floor tracker, cycle-phase exercise, heavy periods, period pain, bleeding outside the period, breast awareness, postpartum red flags and mood-check timing, postpartum nutrition, menopause nutrition (the protein and fibre rows), TTC/IVF/preconception lifestyle lines.
- the **uncited weekly copy** in the pregnancy tracker ("At work" lines and the week-24 note), checked against the Swiss rule.

Every page was opened on 24 December 2026, using primary pages only: bag.admin.ch, blv.admin.ch, fedlex/parlament.ch (OData), statistik.admin.ch, swisscancerscreening.ch, 143.ch, toxinfo.ch, nice.org.uk, nhs.uk, hfea.gov.uk, Crossref and PubMed E-utilities. No medical advice or on-screen wording was changed.

## Citation fixes (code comments only, nothing on screen)

| Where | Was | Now | Why |
|---|---|---|---|
| `src/lib/unexpectedBleeding.ts` header | "NICE NG12 (unexplained bleeding after sex is a reason for a gynaecological examination)" | NG12 has no recommendation on bleeding after sex; the claim is sourced to NHS "Heavy periods" ("See a GP if … you bleed between periods or after sex") | NG12 (read 24 Dec, both the by-site and the by-symptom chapters): the only cervical recommendation is 1.5.16, "if, on examination, the appearance of their cervix is consistent with cervical cancer". There is no "post-coital" or "after sex" anywhere in it. |
| `src/components/dashboard/PostpartumDashboard.tsx` (mood check-in cadence) | "every 2 weeks for the first 3 months, then monthly until 12 months after the birth (NICE CG192)" | Says that the cadence is the app's own and that CG192 sets only the one-year window | CG192 Terms: "Postnatal period: … up to 1 year after childbirth". It names no 2-weekly or monthly interval. |
| `src/lib/todayItems.ts` (first postpartum mood prompt at 14 days) | "(NICE CG192; decision 2026-12-22)" | Same clarification | As above |

## Checked and correct (no change)

| Item | Source checked | Result |
|---|---|---|
| 143 English line "0800 143 000, 6–11 pm"; 143 day and night | 143.ch: "Support in English: Call 0800 143 000 from 6-11 pm"; "Wir sind immer für Sie da" | OK |
| 145 Tox Info Suisse day and night; 147 Pro Juventute, free, confidential, any time | toxinfo.ch; Pro Juventute / Child Helpline International | OK |
| Swiss quit line 0848 000 181 (`preconception.ts`, `ivfLifestyle.ts`) | Rauchstopplinie (zh.ch, Sucht Schweiz) | OK |
| Contraction timer: NHS "every 5 minutes or more often"; urgently with "6 or more contractions every 10 minutes" or one "longer than 2 minutes"; ACOG FAQ004 | NHS "Signs that labour has begun" (reviewed 9 Nov 2023; **next review due 9 Nov 2026, overdue**, recheck in 2027) | OK |
| Pelvic floor card: swimming 7 days after the bleeding stops | NHS "Keeping fit and healthy with a baby" (reviewed 20 Apr 2026): "wait until 7 days after your postnatal bleeding has stopped" | OK |
| Cycle-phase exercise: McNulty 2020, PMID 32661839; Colenso-Semple 2023, PMID 37033884 | PubMed: Sports Med 2020; Front Sports Act Living 2023; titles match the claims | OK |
| Heavy periods: pad every 1-2 h, clots > 2.5 cm, > 7 days | NHS "Heavy periods" (19 Sep 2024): exact wording | OK |
| Period pain: see a GP if it stops daily activities | NHS "Period pain" (18 Mar 2026; URL now redirects `/conditions/period-pain/` → `/symptoms/period-pain/`) | OK |
| Postpartum red flags: NICE NG194 1.2.4 (bleeding, pain/fever, leg swelling, chest pain, headache, mastitis "more than 24 hours") | NG194 1.2.4 verbatim | OK |
| Postpartum psychosis: CG192 1.5.12 "within 4 hours of referral" | CG192 1.5.12 verbatim | OK |
| Breastfeeding: at least 2 L a day; no drink proven to raise milk supply (BLV) | BLV FAQ Ernährung Schwangerschaft/Stillzeit: "keine wissenschaftlichen Beweise"; "mindestens 2 Liter pro Tag" | OK |
| TTC/IVF: caffeine ≤ 200 mg, no alcohol (EEK 2015) | EEK "Ernährung während den ersten 1000 Lebenstagen", summary: "nicht mehr als 200 mg pro Tag"; "Auf Alkohol sollten Schwangere ganz verzichten" | OK |
| Library: HPV (11-14 years, catch-up 15-26, 2 doses before 15 and 3 from 15, no deductible 11-26) | bag.admin.ch/de/humane-papillomaviren-hpv | OK |
| Library: breast screening, 18 cantons, 50-69/74, about 20 francs, result in about 8 working days | swisscancerscreening.ch/…/teilnahme (BEJUNE = BE Jura, JU, NE; Beider Basel = BS, BL) | OK |
| Library: IVF in Switzerland 2024 (6,533, 2,475 live births) | BFS, 16 Apr 2026. *Note:* BFS counts **couples** ("6533 Paare"); the summary says "women". Wording only. | OK (minor) |
| Library: HFEA 2024 (30 % per embryo, 38 % at 18-34, 8 % at 43-44, 84 % single embryo transfer) | HFEA, 16 Jun 2026. Average age 34.8 ("about 35"); multiple births 3.2 % ("about 3 %") | OK |
| Library: FIGO item, DOI 10.1002/ijgo.14946 | Crossref: Jain, Munro, Critchley, "Contemporary evaluation of women and girls with abnormal uterine bleeding: FIGO Systems 1 and 2", IJGO 2023;162:29-42 | OK |
| Library: maternity pay 80 %, at most CHF 220 a day, 98 days | BSV "EO bei Mutterschaft" | OK |
| Library: egg-donation consultation planned for Q2 2027 | BAG / Federal Council timetable (Eckwerte of 29 Jan 2025) | OK |
| Library: motion 19.3660 closed 2021, not adopted | Parliament OData: "Erledigt", 9 Jun 2021, submitted by Samira Marti | OK |
| Library: 7 NHS pages, review dates in the titles | All match the "Page last reviewed" dates (TSS 6 Jun 2023, breast pain 23 Oct 2026, breast check 19 Jul 2024, ovarian 17 Nov 2025, bleeding 17 Feb 2026, swelling 19 Apr 2024, pre-eclampsia 23 Mar 2026) | OK |
| Library links (35) | All return 200, except cdc.gov and Wiley (403 to scripts, which is bot blocking; both open in a browser). Two NHS pregnancy URLs redirect from `/pregnancy/related-conditions/common-symptoms/…` to `/pregnancy/common-symptoms/…`. They still work and were not changed, because the item ids are derived from the URL. | OK |

## Questions for the founder (advice not changed)

**Q1. From 1 January 2027 the "week 13" cost-sharing rule is outdated in two library summaries (time-sensitive, one week away).** The Ask AI chat can quote these summaries:
- `gp-bag-krankenversicherung-leistungen-bei-mutte-…`: "from week 13 until eight weeks after the birth other medical care is free of cost-sharing too";
- `gp-fedlex-de-650685` (KVG): "none for medical care from week 13 of pregnancy until eight weeks after the birth".

The BAG FAQ "Leistungen bei Mutterschaft" (see the 10 Dec audit, row 9, which already fixed the check-ups card) says the week-13 rule applies only until 31 Dec 2026. From 1 Jan 2027 there is no cost-sharing from the first day of pregnancy. *Proposed:* add the 2027 sentence the card already uses to both summaries in `scripts/research/swiss-sources.mjs`, then rebuild the library and embeddings. Source: https://www.bag.admin.ch/de/krankenversicherung-leistungen-bei-mutterschaft

**Q2. Menopause protein: the app is above the Swiss value for women under 66.** `MenopauseNutrition.tsx:41` shows "~1.0–1.2 g/kg/day" for every menopause user, with no source. The BLV table "nutrient-requirements-ch-2022.xlsx" gives protein for women as **"18 to 65 y: 0.83 g/kg/d"** and **"> 65 y: 1.0 to 1.2"**. *Options:* (a) "0.8 g/kg a day up to 65, 1.0–1.2 from 66 (Swiss reference values, BLV)", the same split as calcium and vitamin D on this card; or (b) keep 1.0-1.2 and name a source for it (for example the PROT-AGE / ESPEN advice for older adults). Source: https://www.blv.admin.ch/de/naehrstoffzufuhr (xlsx)

**Q3. Menopause fibre: the app is below the Swiss value for women under 66 (minor).** The same card says "25–30 g fibre". BLV: **"≥30" g/day for 18-65** and "25 to 30" over 65. *Proposed:* "at least 30 g a day (25–30 g from 66), BLV". Same source.

**Q4. Pregnancy week notes give US/EU leave rules and no Swiss ones** (`PregnancyTracker.tsx:212, 253`, "At work" line). Week 16 says: "Most US workers get 12 weeks unpaid via FMLA …; the EU varies widely (Germany 14 paid, UK up to 39 paid)". Week 40 says: "You should already be on leave or on the verge of it." In Switzerland paid maternity leave **starts on the day of the birth** (EOG: 98 days at 80 %, at most CHF 220 a day). There is no federal paid leave before it. Under the Labour Act (ArG Art. 35a) she may stay away from work by telling her employer, and from 8 weeks before the due date she may not work between 8 pm and 6 am. The research library already holds both laws (`gp-fedlex-de-011006`, `gp-fedlex-de-e2cb60`). *Proposed (for your decision):* in week 16, "In Switzerland: 14 weeks (98 days) of maternity pay at 80 % of your earnings (up to CHF 220 a day), starting on the day of the birth (EOG)"; in week 40, drop "already be on leave" in favour of "In Switzerland paid leave starts with the birth; before that you can stop working by telling your employer, but it may be unpaid unless your doctor signs you off".

**Q5. Week-24 note names the US glucose test.** `PregnancyTracker.tsx` week 24 says "Glucose challenge test (screens for gestational diabetes) usually happens between weeks 24 and 28". The Swiss rule (SGGG letter 81, already used on the check-ups card) is a **75 g oral glucose tolerance test for every woman at weeks 24-28**, with a fasting glucose first if there are no risk factors. A "glucose challenge test" is the US 50 g step. *Proposed:* "The gestational diabetes test (in Switzerland a 75 g glucose drink test, SGGG) usually happens between weeks 24 and 28."

**Q6. The period-pain card footer names NICE NG12** (`PeriodPainCard.tsx:275`: "… and NICE guidelines NG73, NG88 and NG12"). NG12 covers suspected cancer, and for this card's topics (bleeding between periods or after sex) it says nothing (see the fix above). The after-sex advice rests on the NHS. *Options:* drop "and NG12" from the footer, or keep it if you want the cancer guideline named. On-screen text, so it was left as is.

**Q7. "Women" vs "couples" in the BFS IVF summary (wording, low).** BFS counts 6,533 *couples* (Paare). The summary says "6,533 women". *Proposed:* "couples".

## Watch list

- NHS "Signs that labour has begun": next review was due 9 Nov 2026. Recheck the contraction thresholds when the page is re-reviewed.
- Impfplan 2027 (Q1 2027), RCOG GTG 43, WHO SPR 4th edition: as in the 19 Dec watch list.

## Gates

`npm run typecheck` (tsc -b + API config) green; `vitest run` 468 files passed, 1 skipped (4948 tests passed, 4 skipped); `vite build` green.
