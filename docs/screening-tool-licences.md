# Screening tools: who owns them and whether Womanie may use them

Research notes from 2026-12-07, for Alena to decide on. **Nothing in the app has been changed because of these notes.** This is not legal advice: the safe step in every "unclear" case is a short email to the rights holder (contacts below).

## Short answer

| Tool | Used in Womanie now? | Rights holder | Commercial app use | What to do |
|---|---|---|---|---|
| **PSST** (Premenstrual Symptoms Screening Tool) | Yes: Stage page → "Premenstrual symptoms check" (since commit 345f494) | McMaster University (developed by Dr. Meir Steiner and Dr. Mary MacDougall), licensed through McMaster's technology office **MILO** as "Copyright 04-069" | **Not stated publicly.** McMaster runs a "Request Copyright License or Permission" process for it, so a licence is expected for use outside the published paper, very likely including a commercial app | Ask MILO for a licence (or confirm one is not needed), or swap the questionnaire for one of the options below |
| **DRSP** (Daily Record of Severity of Problems) | No | Jean Endicott, PhD and Wilma Harrison, MD (form marked "© pending") | **Not stated.** Widely reproduced free for patients and clinicians (IAPMD offers it as a free download), but no written permission for software was found | Ask the authors before building it into the app |
| **MRS** (Menopause Rating Scale) | No | ZEG Berlin (Center for Epidemiology and Health Research), copyright 1994, "MRS" is a ZEG trademark | Free **for research** without formal permission (the authors' 2003 paper); **commercial use: ask ZEG Berlin** (a Japanese MRS version and a 2026 template provider both say so) | Do not build an MRS tracker without ZEG Berlin's written OK |
| **EPDS** (Edinburgh Postnatal Depression Scale, already in the app) | Yes (pregnancy and after the birth) | Cox, Holden & Sagovsky, Br J Psychiatry 1987 | The authors allow reproduction without permission when the paper is cited; the app cites it | Nothing to do (listed only for comparison) |

## PSST in detail

- **What it is:** 19 questions (14 symptoms + 5 "how much does it get in the way") that screen for moderate-to-severe PMS or PMDD. Published in Steiner M, Macdougall M, Brown E. *The premenstrual symptoms screening tool (PSST) for clinicians.* Arch Womens Ment Health 2003;6:203-209 (PMID 12920618, Springer).
- **Who holds it:** McMaster University. Its technology office (McMaster Industry Liaison Office, MILO) lists the PSST as "Copyright 04-069" in its catalogue of quality-of-life questionnaires, with a "Request Copyright License or Permission" link. The tech brief says it is offered on paper and electronically, has 21 translations and an adolescent version, and names its uses as academic research, observational studies, clinical trials, screening and diagnostics.
- **Terms:** no licence text, fees or free-use statement are published. A commercial health app is exactly the kind of use such a catalogue licenses, so **permission should be assumed necessary until MILO says otherwise.**
- **Contact:** MILO Business Development, milo@mcmaster.ca; the PSST tech brief names Sunita Asrani, Business Development Manager, asranis@mcmaster.ca.
- **How the app uses it today:** the 14 symptom items are reworded slightly and shortened ("Anger or irritability", "Tearful, or more sensitive to rejection"...), the 4-level answer scale and the published scoring rule are used as published, and the card cites the paper. Rewording does not remove the need for permission, because the items and scoring are the instrument.

### Options for Alena

1. **Ask MILO** for a licence (or written confirmation that none is needed) for a free/commercial consumer app in Switzerland. Keep the card as it is meanwhile, or hide the questionnaire until the answer comes.
2. **Replace the questionnaire with Womanie's own symptom check written from the public DSM-5 PMDD criteria** (the list of symptom areas: mood swings, irritability, low mood, anxiety, less interest, poor concentration, tiredness, appetite changes, sleep changes, feeling overwhelmed, physical symptoms; and the rule that they start in the week before the period and ease within a few days after it starts). Diagnostic criteria themselves are facts, not a protected instrument, but the wording would have to be our own and it would no longer be a *validated* tool: the card would have to say "a checklist based on the DSM-5 criteria", not "a validated screening tool".
3. **Rely on the daily mood log only.** The card's first half (mood in the week before the period vs the week after, over two cycles) uses no licensed instrument and mirrors how PMDD is actually confirmed (prospective daily ratings over two cycles, DSM-5). The questionnaire part could be removed.

## Free alternatives checked

- **DRSP (Endicott, Nee & Harrison 2006, Arch Womens Ment Health 9:41-49).** The standard prospective diary (21 items + 3 impairment items, rated 1-6 daily for two cycles). It is what DSM-5 confirmation is built on and IAPMD (International Association for Premenstrual Disorders, a US non-profit) distributes it free inside its "Premenstrual Disorders Symptom Tracker". But the form itself says "© pending, Jean Endicott, Ph.D. and Wilma Harrison, M.D.", and no permission for software use is published. **Clearer than the PSST only in that it is widely shared free; for an app, still ask.**
- **C-PASS (Carolina Premenstrual Assessment Scoring System, Eisenlohr-Moul et al. 2017).** A published way of scoring DRSP diaries; IAPMD links a C-PASS worksheet. It scores the DRSP, so it does not avoid the DRSP question.
- **American Family Physician's premenstrual daily symptom diary (2003, 1-4 severity scale).** Free to view; journal copyright, so reuse in an app would need AAFP's permission too.
- **Own wording based on DSM-5 criteria** (option 2 above): the only route that needs nobody's permission, at the price of not being a validated instrument.

## Menopause Rating Scale (for the coordinator's perimenopause idea)

- **Holder:** ZEG Berlin; the MRS forms carry "© ZEG Berlin 1994" and call MRS a ZEG trademark.
- **Terms found:** Heinemann et al. 2003 (Health Qual Life Outcomes 1:28, open access): researchers "can download the appropriate language version" and "use it without any formal permission", but the authors want to know who uses it. Nothing there covers commercial use. A Japanese MRS version says commercial or company-sponsored use should ask ZEG Berlin; a commercial clinic-software provider (Pabau, November 2026) says it could not confirm current terms.
- **Conclusion:** an MRS-based tracker in Womanie needs ZEG Berlin's written OK first. Womanie already has its own menopause symptom calendar, 12-week trends, HRT questions and a 4-week symptom diary on the visit prep sheet, none of them based on a licensed instrument, so I did not build an MRS tracker.

## Sources

- McMaster University, MILO: "Copyright 04-069" (PSST) catalogue page: https://research.mcmaster.ca/industry-investors/tech/quality-of-life-questionnaires-tools/copyright-04-069/
- McMaster MILO, PSST tech brief (PDF): https://research.mcmaster.ca/app/uploads/2021/08/04-069-Tech-Brief-PSST-1.pdf
- Steiner M, Macdougall M, Brown E (2003), Arch Womens Ment Health 6:203-209: https://link.springer.com/article/10.1007/s00737-003-0018-4
- Endicott J, Nee J, Harrison W (2006), DRSP reliability and validity, Arch Womens Ment Health 9:41-49: https://link.springer.com/doi/10.1007/s00737-005-0103-y
- DRSP form with "© pending" notice (ANZCTR trial attachment): https://anzctr.org.au/AnzctrAttachments/367407-DRSP.pdf
- IAPMD free Premenstrual Disorders Symptom Tracker (includes the DRSP): https://www.iapmd.org/shop/p/iapmd-pmds-symptom-tracker
- Lindner Center of Hope on the DRSP: https://lindnercenterofhope.org/blog/daily-record-severity-problems-drsp/
- Heinemann K et al. (2003), The Menopause Rating Scale (MRS) scale: a methodological review, Health Qual Life Outcomes 1:28: https://pmc.ncbi.nlm.nih.gov/articles/PMC183844/
- MRS German form, "© ZEG Berlin 1994", non-commercial version (Heidelberg University Hospital): https://www.klinikum.uni-heidelberg.de/fileadmin/frauenklinik/Gyn_Endokrinologie/MRS_German_non_commercial_V1.pdf
- Pabau MRS template page (terms not confirmable, November 2026): https://pabau.com/templates/menopause-rating-scale/
