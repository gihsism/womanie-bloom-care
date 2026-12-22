# Cross-stage QA: emergency and help texts (2026-12-22)

Branch `qa-cross-stage-1222` (from main 80efc4d4). It is not merged yet: an independent medical reviewer checks it first.

This pass reads every line that sends her to 144, an emergency department, a doctor "now" or "today", 143 / 0800 143 000, 147 or a clinic. It covers all stages, Home rows, cards, toasts, pop-ups and the Ask AI system prompt, and compares them with the earlier QA rounds (`docs/qa-2026-12-21-*.md`, `docs/qa-2026-12-22-*.md`).

**Rule used:** when two places gave the same sign different levels, the stricter level wins. Reviewed triage was never weakened. A difference that a QA round chose on purpose for one stage was kept, and the reason is given below.

## Gates

- `npm run typecheck` (tsc -b plus the API config): exit 0.
- `npx vitest run`: exit 0. 440 files passed (1 skipped), 4474 tests passed (3 skipped). No flake re-run was needed.
- `npx vite build`: exit 0.
- eslint on the changed files: 0 errors. There is 1 warning in `PeriodPainCard.tsx:94` (useMemo deps), which was there before this pass.

**New tests:** 21 tests in 3 files.
- `src/lib/helpLinesInventory.test.ts` (inventory, 3 tests)
- `src/lib/crossStageQa1222.test.ts` (12 tests)
- `src/components/dashboard/crossStageQa1222.test.tsx` (6 tests)

**Run against the pre-fix code:** all 3 files were copied into a clean checkout of main 80efc4d4 and run there. **All 21 tests failed.** Some failed on their assertions (strays, counts, the `breath` id, the source checks). Others failed because the shared helpers did not exist yet (`selfHarmLead`, `urgentHeadline`, `SelfHarmSteps`).

**Existing tests updated:** 6 tests pinned the old texts and now pin the stricter or superset texts.
- `pregnancyWarnings.test.ts`: `breath` removed from CALL_NOW.
- `PregnancyWarningSignsCard.test.tsx`: the 144 line replaces "In an emergency, call 144."
- `PmsCheckCard.test.tsx`: 143 is now a link, so the text is split.
- `healthClaims.test.ts`: the shared bleeding line.
- `postpartumQa1221.test.ts` and `postpartumQa1221.review.test.tsx`: the psychosis text with the added out-of-hours sentence. Nothing else in that text changed.

## Shared sources (one place per line)

| Source | Holds |
|---|---|
| `api/_lib/help-lines.ts` (new; re-exported by `src/lib/helpNumbers.ts`) | The 143 text, the out-of-hours fallback, the adult self-harm steps, the pregnancy 144 line, the postpartum bleeding / chest / always-visible lines, the period-pain lines, the Help FAQ line, the BP crisis 144 line, the pregnancy lab fallback, the Ask AI emergency rule and young-user numbers, and all Home rows that name 144 (`HOME_ROW`). It lives in `api/_lib` so the chat prompt and the browser read the same text (the same pattern as `postnatal-check.ts`). |
| `src/lib/earlyPregnancyFlags.ts` | Late period and early pregnancy (QA 2026-12-22). It now takes its `NO_REACH` sentence from the shared source (same words). |
| `src/lib/ivfRedFlags.ts` | IVF triage. Adds `IVF_144_SIGNS_HEADING`. |
| `src/lib/firstPeriods.ts` | First periods and young readers. Adds the help box heading, the reminder and the button label. The faint line is now `FAINT_WHILE_BLEEDING` (same words). |
| `src/lib/postpartumRecovery.ts` | Check-in tiers. Adds `urgentHeadline`, `urgentWhyLine`, `MENTAL_STATE_LINE`, `ESTRANGED_LINE`, `MENTAL_STATE_SHORT` and `SAME_DAY_SHORT`. |
| `src/components/HelpNumbers.tsx` | Tap-to-call: `Tel143`, `Tel144`, `Line143`, `With144`, and the new `SelfHarmSteps`. `With144` now links the "144" after "call ", so "If any 144 sign is there, call 144." links the number to call. |

**Inventory test:** `helpLinesInventory.test.ts` scans every non-test `.ts`/`.tsx` file under `src/` and `api/` with comments stripped. Every "144" outside a `tel:` link, an identifier or reference-range data must be in one of the five data sources above, and the number of 144s per source is pinned (help-lines 19, early pregnancy 2, IVF 3, first periods 5, postpartum 4). On main it found 17 stray 144s in 11 files.

## Inventory (after the fix)

Who / level / where. "144" is tap-to-call wherever the text is rendered as a link; toasts are plain text.

**Every stage**
- Ask AI system prompt (`chat-prompt.ts`, `CHAT_EMERGENCY_RULE`):
  - 144 is the emergency number, 145 is Tox Info.
  - 144 now for chest pain, sudden difficulty breathing, fainting, heavy bleeding with feeling faint, sudden severe tummy pain when she could be pregnant, or acting on thoughts of self-harm.
  - Self-harm: her doctor or midwife now, or 143 with the English line; 144 if she feels unsafe.
  - Every "today" gets the emergency-department fallback.
  - Young users get 147 (`CHAT_YOUNG_HELP`).
  - Age not known (no Age line, as `shows147` on the emergency page): 147 is named next to 143 (`CHAT_AGE_UNKNOWN_147`, the emergency page's 147 words). Tested per stage x age in `api/_lib/chat-safety-prompt.test.ts`.
- Help page FAQ: "Contact your doctor, or call 144 in an emergency." 144 is now tappable.
- Home urgent rows (`HOME_ROW`): IVF 144 sign; postpartum chest (new), heavy bleeding, doctor-now, now, today. All match their cards.

**Cycle, TTC, contraception (PeriodPainCard, PmsCheckCard, Period late)**
- Period pain:
  - 144 if she faints or is too dizzy to stand while bleeding.
  - Adults: 144 for sudden severe tummy pain if she could be pregnant.
  - Straight away (doctor or emergency department) for sudden very strong pain or pain with fever.
  - Same day, with the fallback, for pain with unusual bleeding.
- PMS card: the shared self-harm steps (now, 143 + English, 144 if unsafe), all tappable.
- Period late (Home card): `LATE_PERIOD_144_LINE` and `LATE_PERIOD_TODAY_LINE`, unchanged.
- Missed pill / ring / patch: "ask your pharmacist or doctor today". Unchanged, see Kept.

**Before first period**
- Help box: four levels (144 / straight away / same day / appointment), unchanged. "If any 144 sign is there, call 144." is now tappable.
- Someone to talk to: 147 now, 144 in danger, with buttons. Unchanged.

**Pregnancy**
- Warning signs card:
  - New 144 line first: chest pain, sudden difficulty breathing, fainting, heavy bleeding.
  - Call now, day or night (maternity unit; gynaecologist or emergency department before 12 weeks): any bleeding, movements, fluid, pre-eclampsia signs, severe pain, fever.
  - Before 12 weeks: the early-pregnancy 144 and today lines.
  - Same day: itching, vomiting.
- Exercise card: "Stop and call your provider" is now followed by the 144 line.
- Kick counter and contraction timer: maternity unit straight away, day or night. Unchanged.
- Blood pressure, severe range: doctor or maternity unit now. Unchanged.
- Lab insights:
  - HELLP: doctor today plus the maternity unit fallback; its symptoms go to the maternity unit now.
  - Bile acids 40 or more: doctor today plus the maternity unit fallback.
- EPDS (pregnancy and postpartum): the shared self-harm steps on the result card and in the toast. The label is "Question 10 · please reach out now".

**After the birth**
- Recovery check-in:
  - Always-visible line: chest pain, breathing or faint → 144 now. Heavy bleeding, fever, leg, severe headache, self-harm → doctor or 144 now. Mental state → doctor straight away plus the fallback (144 if danger). Mastitis or estrangement → today plus the fallback.
  - Banner headline from `urgentHeadline`, with all 144s tappable.
- Lochia callout, lochia card and recovery milestone: one shared heavy-bleeding line.
- Mood card: the shared self-harm steps. The psychosis and estrangement lines come from `postpartumRecovery.ts` (they were copies).

**IVF:** the warning signs card, the two-week-wait chips and alert, the hCG tracker and the phase and food tips all use `ivfRedFlags.ts` / `earlyPregnancyFlags.ts`. The phase and food tips now render "call 144" as a link.

**Menopause / post-menopause:** bleeding after menopause → "checked by your doctor soon" (an appointment level, not an emergency). The blood-pressure crisis toast now names 144.

## Changes

| # | Kind | Where | Before | After | Why / source |
|---|---|---|---|---|---|
| 1 | (1) level | Postpartum mood card, EPDS result + toast, PMS card | Self-harm: "talk to your doctor today, or 143. In an emergency, call 144." | "…a reason to get help now. Call your doctor (or midwife) now, or Die Dargebotene Hand on 143, day and night (in English: 0800 143 000, 6–11 pm). If you might act on these thoughts or feel unsafe now, call 144." | The check-in ("doctor or 144 now"), the young-reader line ("call 147 now") and the Ask AI rule ("she deserves help now") already said **now**, so the stricter level wins. 143 answers day and night, so "now" always has someone to call. The 144 condition is the reviewed postpartum R2 wording (NHS urgent mental-health help: 999 if "you do not feel you can keep yourself or someone else safe"). |
| 2 | (1) level | Pregnancy warning signs card, exercise card | "Sudden breathlessness, or breathlessness with chest pain" → maternity unit. Plain "In an emergency, call 144." | 144 line first: "Call 144 straight away with chest pain, sudden difficulty breathing, if you faint, or if you are bleeding heavily (soaking a pad soon after putting it on)." The `breath` item left the call-now list, so the card no longer gives two answers. | IVF, early pregnancy and after the birth already sent these to 144. NHS Pulmonary embolism (fetched 2026-12-22): "Call 999 or go to A&E if: you have difficulty breathing which comes on suddenly; you feel pain in your chest or upper back; … someone has passed out." The heavy-bleeding words are the same as in `EARLY_PREGNANCY_144_LINE` (NHS Miscarriage). |
| 3 | (1) level | Postpartum check-in banner + Home | Chest pain ticked → "Call your doctor or 144 now." | "Chest pain, sudden difficulty breathing, or feeling faint: call 144 now." Home: "Chest pain or breathing logged: call 144 now". | As #2: chest pain and breathing go to 144 in every other stage. The other call-now flags keep the reviewed "doctor or 144 now". |
| 4 | (1) level | PeriodPainCard (cycle, TTC, contraception, before first period) | "Sudden, very strong pain, or pain with fever, fainting or unusual bleeding: get help the same day (your doctor, or 144 in an emergency)." | 144 for fainting while bleeding (the first-periods words). Adults: 144 for sudden severe pain if she could be pregnant. Straight away for sudden very strong pain or pain with fever. Same day plus the fallback for pain with unusual bleeding. | The first-periods review had already moved these signs: fainting to 144 (R2) and sudden or febrile pain to "straight away" (R9, torsion / appendicitis). Early pregnancy: sudden severe pain → 144. The same card now gives young readers the same levels as their own stage page. |
| 5 | (3) wording | Lochia callout, lochia card re-bleed, recovery milestone | "get medical help now (144 if very heavy or you feel faint)", "get medical help now (144)", "get medical help now" (no number) | One line: "Heavy bleeding (soaking a pad in an hour, or clots the size of an egg or bigger): call your doctor or 144 now. If you feel faint or dizzy, call 144." | The check-in's reviewed level and thresholds (AWHONN). Feeling faint → 144 everywhere. |
| 6 | (3) wording | Check-in banner second line | "…needs to be seen today" under a "call … now" headline | "needs help now" for call-now flags; "today" otherwise | The banner had two levels in one box. |
| 7 | (3) duplicate | Mood card `MentalStateHelp` / `EstrangedHelp` | Copies of the check-in labels | They render `MENTAL_STATE_LINE` / `ESTRANGED_LINE` | One source. |
| 8 | (4) fallback | Check-in today headline, estrangement, mastitis, lochia "still bright red", always-visible line | "call your midwife or doctor today." | Adds "If you cannot reach them today, go to a hospital emergency department." | The same sentence as the early-pregnancy and IVF lines. |
| 9 | (4) fallback | Possible psychosis (box, headline, short line) | "call your doctor straight away … today" | Adds "If you cannot reach your doctor, go to a hospital emergency department." | NHS: "a medical emergency"; NICE CG192 1.5.12: assessment within 4 hours. An unreachable doctor at night must not end the advice. |
| 10 | (4) fallback | Lab insights: HELLP, bile acids 40 or more | "Contact your doctor today." | Adds "If you cannot reach your doctor today, call the maternity unit (labour ward) of your hospital: it answers day and night." HELLP symptoms now say "call the maternity unit now, day or night" (it was "watch for"). | The pregnancy card's pre-eclampsia and rib-pain signs are call-now. |
| 11 | (2) tap | PMS card, pregnancy card, check-in (headline, list, always-visible), lochia card + callout, milestone, period pain, Help FAQ, first-periods reminder, IVF phase and food tips | Plain "144" / "143" | `With144`, `Tel144`, `Line143`, `SelfHarmSteps` | |
| 12 | (1)/(3) | BP crisis toast (not pregnant) | "or emergency services with chest pain, breathlessness or vision changes" | "With chest pain, breathlessness or vision changes, call 144." | Names the number. Chest pain → 144 as in #2. A toast cannot hold a link. |
| 13 | Ask AI | `chat-prompt.ts` | 144 "in an emergency" without naming signs; self-harm 143 without the English line; no out-of-hours rule | `CHAT_EMERGENCY_RULE` (shared): the 144 signs, as on the cards; self-harm steps as #1; the "today" fallback. Tox Info 145 is kept. | The chat must not give a lower level than the card she came from. |
| 14 | (5) Home vs card | Home rows | — | All rows checked against their cards. The only contradiction left was chest pain (#3). The IVF row was fixed in the IVF round. Self-harm row "doctor or 144 now" vs the mood card "today" is resolved by #1. | |

## Kept different on purpose (stage-specific)

- **Heavy bleeding: 144 in early pregnancy and IVF, "doctor or 144 now" after the birth, "same day" before a first period.** The thresholds differ:
  - "Soaking a pad soon after putting it on", with a possible ectopic pregnancy, is an NHS 999 sign.
  - A pad an hour after the birth is AWHONN POST-BIRTH "call your healthcare provider" level. The app is already stricter, because 144 is included; feeling faint goes to 144 (#5).
  - Before a first period, soaking through a pad every hour for 2 hours is ACOG / Paediatrica "needs a check". The first-periods QA set it to same day and flagged it for the reviewer.
- **Sudden very strong tummy pain:**
  - 144 in early pregnancy and IVF (ectopic pregnancy, OHSS, bleeding).
  - "Straight away" (doctor or emergency department) before a first period and for the cycle stages when not pregnant (torsion / appendicitis, first-periods R9).
  - Maternity unit now, day or night, after 12 weeks of pregnancy (Swiss practice: the labour ward is the emergency service for pregnancy pain and assesses abruption).
- **Any bleeding in pregnancy → maternity unit / gynaecologist now; heavy bleeding → 144.** This is the two-level split the early-pregnancy review chose (no two answers for one sign).
- **Self-harm for young readers → 147 now (not 143).** This is the first-periods review (147 is the Pro Juventute line for children and young people). Adults get 143.
- **Postpartum fever, leg, headache → "doctor or 144 now"** (not 144 alone). This is the reviewed NHS / NICE NG194 "without delay" level. Only chest pain and breathing moved to 144 (#3).
- **hCG "rising slowly / falling slowly" → "contact your clinic today"**, with no emergency-department fallback. This is a lab trend, not a symptom; NICE asks for a check within 24 hours. The same card shows the IVF early-pregnancy signs with the fallback right below.
- **Missed pill / ring / patch → "ask your pharmacist or doctor today".** This is about contraception timing, not an emergency. Swiss pharmacies (with emergency pharmacies out of hours) give emergency contraception.
- **The IVF Home row is 68 characters**, over the 60-character Home guideline. It is the reviewed MUST-1 text and was left as it is.

## Open for the reviewer / Alena

1. **#1 changes reviewed text** from "today" to "now" on the mood card, EPDS and PMS card. It follows the stricter-wins rule and the app's own check-in and chat wording. Please confirm.
2. The **Emergency contacts** page (`/dashboard/emergency`) lists only her own contacts. It has no 144 / 143 line. Should it get one?
3. The **postpartum "pain strong or getting worse"** answer (check-in score 2, "talk to your Hebamme or doctor") has no time level. NICE NG194 lists increasing abdominal or perineal pain under "without delay". It could become a same-day flag.
4. The **EPDS footer** ("If you're in crisis, call your doctor, 143 … or 144") is a general crisis line, not the item-10 instruction. It was left as it is; it is already tappable.
5. **Seizures in pregnancy (eclampsia)** are not named on the pregnancy card. No source was fetched this round, so nothing was added.

## Medical review round (0ca4898a: PASS WITH FIXES)

All fixes are on the same branch. New and changed tests: `src/lib/crossStageQa1222.test.ts` (18 tests), `src/components/dashboard/crossStageQa1222.test.tsx` (10 tests), `src/lib/helpLinesInventory.test.ts` (3 tests).

**Run against 0ca4898a:** 19 of the 31 tests fail. The 12 that pass there pin fixes from the first round that this round did not change: tap-to-call, period pain, postpartum bleeding wording, the BP toast, the fallbacks and the first inventory check.

**Gates:** typecheck, vitest (440 files, 4484 tests), vite build and eslint on the changed files all exit 0.

Existing tests updated to the reviewed texts:
- `postpartumQa1221.review.test.tsx`: harm line.
- `firstPeriodsQa1222.test.tsx`: teen 144 conditions.

| # | Where | Change | Source |
|---|---|---|---|
| MUST 1 | `help-lines.ts` self-harm steps (mood card, EPDS result + toast, PMS card, check-in) | "Thoughts of harming yourself [or your baby], even once, are a reason to talk to someone now, not to wait. You will not be judged. Call Die Dargebotene Hand on 143, day and night (in English: 0800 143 000, 6–11 pm), and call your doctor [or midwife] today. If you cannot reach them today, go to a hospital emergency department. If you have hurt yourself or taken an overdose, if you have a plan, or if you might act on these thoughts or feel unsafe now, call 144." The same levels are in `CHAT_EMERGENCY_RULE`. The teen line (147) gets the same 144 conditions in young words: "taken too many pills or medicines". This replaces #1 of the first round ("doctor now"). | NHS "Where to get urgent help for mental health" (three levels) |
| MUST 2 | `postpartumRecovery.ts`, check-in, Home | Self-harm has its own tier, `talk-now`. It ranks below call-now and doctor-now, so a call-now flag still wins. Self-harm on its own gives the banner headline = the shared lead, then the shared steps (all three numbers tappable, `recovery-self-harm-steps`), and no "Call your doctor or 144 now". `POSTPARTUM_NOW_LINE` no longer names self-harm; the always-visible line has a separate shared self-harm sentence. Home: "Self-harm thoughts logged: call 143 now, your doctor today". | — |
| MUST 3 | `PREGNANCY_144_LINE`, `pregnancy144Line(week)`, `POSTPARTUM_CHEST_144`, chat rule | From 12 weeks: the reviewer's text, with a fit; 144 only for the faints with warning signs; any other faint → maternity unit. Before 12 weeks (or unknown): "Call 144 straight away with chest pain, sudden difficulty breathing or a fit (seizure)", next to the unchanged early-pregnancy line, which still sends any faint and heavy bleeding to 144. The exercise card follows the week. Postpartum: "Chest pain, sudden difficulty breathing, a fit (seizure), fainting, or feeling faint or dizzy with bleeding: call 144 now." Chat: "a fit (seizure), fainting with chest pain, breathlessness, bleeding or pain, or not coming round quickly". | NHS Healthier Together, fainting in pregnancy; NICE NG133 1.8 |
| MUST 4 | `PersonalizedInsights.tsx` | HELLP: "needs checking today", "This needs medical review today, not at your next visit." The maternity-unit-now symptom clause is kept. Bile acids: "Moderate" 40–99, "Severe" 100 or more, no "immediate". Both ICP recommendations add "If your baby moves less or differently, call the maternity unit now, day or night." (`ICP_MOVEMENTS_LINE`). | RCOG GTG 43 Table 1, §6.2 |
| Also 1 | `/dashboard/emergency` | A fixed block above her contacts with tappable 144 (ambulance), 143, 0800 143 000 (English, 6–11 pm) and 145 (Tox Info Suisse). 147 (Pro Juventute) shows only when her basic-info age is under 18; it is hidden when the age is unknown. "Call your local emergency number" is removed. | 143.ch, 147.ch |
| Also 2 | `POSTPARTUM_CHEST_144` | "feeling faint" → "fainting, or feeling faint or dizzy with bleeding" (in MUST 3) | — |
| Also 3 | `postpartumRecovery.ts` | The pain answer "Strong, or getting worse" raises the same-day flag `pain-worse`: "Pain in your tummy, back, perineum or scar that is strong or getting worse: call your midwife or doctor today." plus the fallback. It is set from the answer only, not as a checkbox. Home shows the today row. | NICE NG194 1.2.4 |
| Also 4 | HELLP | Second threshold: platelets < 100 and ALT or AST > 70 (2 × the 35 upper limit the card uses) → "call the maternity unit now" | — |
| Also 5 | `helpLinesInventory.test.ts` | Scans 143 / 144 / 145 / 147, "emergency services", 999 and 112 (SVG paths, number tables and placeholders are skipped). Every hit must be in a shared source (now including `HelpNumbers.tsx`), and each source's lines are pinned as a sorted inline snapshot instead of a count. | — |

Open item 3 of the first round (postpartum pain) is done (Also 3). Item 2 (Emergency page) is done (Also 1).

## Final medical check (c5ca4555: one must-fix)

- **HELLP severe branch:** it compared with `lo` / `hi`, which return true for any lab-flagged value (`labRange.ts` isLowBy / isHighBy). So platelets 140 (L) with ALT 40 (H) gave "call the maternity unit now". It now compares the numbers: `platelets.value < 100 && (twiceUpper(alt, 70) || twiceUpper(ast, 70))`, where `twiceUpper` uses twice the lab's printed upper limit when there is one. `src/components/dashboard/hellpThreshold1222.test.tsx`: 2 of its 3 tests fail on c5ca4555 (the lab-flagged mild case and the lab-upper-limit case).
- **Emergency page:** 147 now shows unless her age is known to be 18 or over, labelled "For children and young people" (`shows147(null)` is true).
