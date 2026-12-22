# QA 2026-12-22: first periods (stage "pre-menstrual", "Before first period")

This was a code-level pass with no browser. It covered every user-facing medical text, rule and threshold a user on the "Before first period" stage sees:
- the stage page `PreMenstrualDashboard.tsx`: welcome, "Did you know?" facts, "If your period starts today", the help box, body changes, wellness, Period Prep checklist, Learn more
- the guide "What is normal in the first years" (`lib/stageGuides.ts`, id `first-periods-normal`)
- the period pain and bleeding card in its young variant (`PeriodPainCard.tsx`)
- the Records lab cards for this stage (`ModeLabInsights.tsx`, `LabFreshnessCard.tsx`), Find a doctor ranking (`FindDoctor.tsx`), the medicine log quick-adds (`MedicineLog.tsx`)
- the Ask AI system prompt (`api/_lib/research/chat-prompt.ts`), which young users reach from "Learn more"

Readers may be 10 to 16. So the bar was: plain words, short sentences, a clear "who to call" for every red flag, and nothing that assumes she is sexually active.

**Why this stage.** It was the last of the nine life stages without a QA round (see docs/qa-2026-12-21-*.md and docs/qa-2026-12-22-*.md).

**Not touched:** the heavy-period and pain thresholds in `lib/heavyPeriods.ts` / `lib/periodPain.ts` (done in the cycle round, 2026-12-21), the daily log, the privacy policy text (see open points).

**Tests.** Every fix has a test that failed on the old code. I stashed the source changes and kept the new tests: **20 of 22 failed**. The 2 that passed are guards that other stages keep their wording ("gynaecologist", "Recommended tests").
- `src/components/dashboard/firstPeriodsQa1222.test.tsx` renders the real stage page, the period pain card and the two lab cards.
- `src/lib/firstPeriodsQa1222.test.ts` tests the guide texts, the Ask AI prompt, Find a doctor and the medicine log.
- Existing test updated: `src/lib/healthClaims.test.ts` ("first-period screen: ACOG adolescent ranges") now reads `lib/firstPeriods.ts` as well, because the help lists moved there. Its assertions are unchanged and still pass.

**Gates.**
- `npm run typecheck` (tsc -b + API): exit 0
- `npx vitest run`: 437 files passed, 1 skipped; 4438 tests passed, 3 skipped; exit 0 on the first run
- `npx vite build`: exit 0
- eslint on the changed files: 0 errors (2 old `exhaustive-deps` warnings in `PeriodPainCard.tsx`)

## Sources fetched 2026-12-22

- **ACOG Committee Opinion 651**, "Menstruation in Girls and Adolescents: Using the Menstrual Cycle as a Vital Sign" (Dec 2015, **reaffirmed 2025**, endorsed by the AAP). Obstet Gynecol 2015;126:e143-6. acog.org gave only the abstract; the full text came from journals.lww.com (DOI 10.1097/AOG.0000000000001215) and the reprint at fasgo.org.ar.
- **ACOG Committee Opinion 760**, "Dysmenorrhea and Endometriosis in the Adolescent" (2018), journals.lww.com PDF.
- **Paediatrica 28(4) 2017**, "Blutungsstörungen bei Jugendlichen erkennen und behandeln" (pädiatrie schweiz, Fortbildung Gynäkologie von Kindern und Jugendlichen): https://files.paediatrieschweiz.ch/production/uploads/2020/07/40-43.pdf
- **Paediatrica 2026**, Moussaoui & Ruoss, "Starke Menstruationsblutungen in der Adoleszenz: Empfehlungen für Pädiater:innen" (2 April 2026): https://www.paediatrieschweiz.ch/starke-menstruationsblutungen-in-der-adoleszenz/
- **GYNÄKOLOGIE 5/2021**, Wüest, "Endokrinologische Auffälligkeiten in der jugendgynäkologischen Sprechstunde" (gynea.ch), Table 1
- **NICE NG88**, Heavy menstrual bleeding, recommendations (last updated 7 July 2026)
- **NHS**: Starting periods; Heavy periods; Period pain (reviewed 18 March 2026); Iron deficiency anaemia; Early or delayed puberty (reviewed 2 April 2026); Toxic shock syndrome; Aspirin for pain relief (reviewed 3 July 2026); Paracetamol for children
- **Kanton Basel-Stadt, Fachstelle Gleichstellung, "Periodenprodukte"** (Jan 2025): https://www.bs.ch/pd/gleichstellung-und-diversitaet/.../periodenprodukte
- **FDA "Tampons"** (8-hour maximum)
- **147.ch** (Pro Juventute), German start page
- **BAG "Berufs- oder Arztgeheimnis"**, section "Und wenn ich minderjährig bin?"
- **Sexuelle Gesundheit Schweiz "Verhütung"** (the rights of minors)

I found no SGGG patient text on first periods. The Swiss paediatric sources (Paediatrica 2017 and 2026) agree with ACOG 651 on every threshold used below. Where they add something (bleeding through at night, clots over 2.5 cm, bleeding disorders), the Swiss figure is used.

## Fixes

### 1. The help box was missing most of the ACOG evaluation list and had no triage

**Severity:** High (missed red flags)

**Where:** `PreMenstrualDashboard.tsx`, the box under "If your period starts today". The lists now live in `src/lib/firstPeriods.ts`.

**Bug.** The box was one sentence:
> very heavy bleeding (soaking a pad in under an hour) or severe cramps you can't stand. See a doctor soon for bleeding before age 8, a period that lasts more than 7 days, more than 3 months without a period, or no period by 15 (or 3 years after your breasts started to grow).

Missing from ACOG Box 3:
- no breast growth by 13
- no period by 14 with hirsutism, or with an eating disorder or excessive exercise
- cycles under 21 or over 45 days
- soaking a pad every 1 to 2 hours
- heavy periods with a bleeding history or a family history of a bleeding disorder

Also missing: signs of low iron, and fainting or dizziness. "Ask for help right away" had no number and no "who".

**Fix.** Three lists, in order:
- **Call 144 now (`FIRST_PERIODS_144`):**
  - fainting, or feeling very dizzy or short of breath while bleeding
  - the TSS emergency signs (see fix 2)
- **Get help the same day, from your doctor or a hospital emergency department (`FIRST_PERIODS_TODAY`):**
  - the TSS signs (see fix 2)
  - soaking through a pad in an hour or less, hour after hour
  - period pain that is very bad or worse than usual when painkillers have not helped
  - sudden very strong pain, or pain with fever
- **Make an appointment with your paediatrician, family doctor or gynaecologist (`FIRST_PERIODS_SEE_DOCTOR`):**
  - every line of ACOG Box 3, in plain words
  - the Swiss additions (bleeding through at night, clots over 2.5 cm)
  - the bleeding-disorder signs (easy bruising, nosebleeds that are hard to stop, family history)
  - signs of low iron (very tired, out of breath, racing heart, paler than usual)
  - pain that stops her going to school
  - bleeding or breast growth before 8

**Source quotes**
- ACOG CO 651 Box 3, "Menstrual Abnormalities That May Require Evaluation. Menstrual periods that":
  - "have not started within 3 years of thelarche"
  - "have not started by 14 years of age with signs of hirsutism"
  - "have not started by 14 years of age with a history or examination suggestive of excessive exercise or eating disorder"
  - "have not started by 15 years of age"
  - "occur more frequently than every 21 days or less frequently than every 45 days"
  - "occur 90 days apart even for one cycle"
  - "last more than 7 days"
  - "require frequent pad or tampon changes (soaking more than one every 1–2 hours)"
  - "are heavy and are associated with a history of excessive bruising or bleeding or a family history of a bleeding disorder"
- ACOG CO 651 text: "Lack of breast development by age 13 years also should be evaluated."
- Paediatrica 2017: "Ein nächtliches Durchbluten oder ein stündlicher Wechsel sowie ein Blutverlust von über 80 ml oder der Abgang von Koageln mit einem Durchmesser grösser als 2,5 cm sind abklärungsbedürftig."
- Paediatrica 2026:
  - "Starke Menstruationsblutungen sind die häufigste Ursache für Eisenmangel bei Jugendlichen"
  - "30 % der Jugendlichen mit starken Menstruationsblutungen weisen eine zugrunde liegende Gerinnungsstörung auf"
  - risk signs: "Starke Menstruationsblutungen seit der Menarche … und familiäre Vorbelastung mit Blutungsneigung"
  - its case: "Anlass der notfallmässige Konsultation ist eine Synkope in der Schule."
- NICE NG88 1.2.7: "Testing for coagulation disorders (for example, von Willebrand's disease) should be considered for women who: have had HMB since their periods started and have a personal or family history suggesting a coagulation disorder."
- NHS Iron deficiency anaemia: "tiredness and lack of energy; shortness of breath; noticeable heartbeats (heart palpitations); paler than usual skin; headaches".
- NHS Period pain: "Ask for an urgent GP appointment or get help from NHS 111 if: your pelvic pain or period pain is severe or worse than usual, and painkillers have not helped". It also says "See a GP if … your period pain is stopping you doing your usual daily activities".
- NHS Early or delayed puberty: "If signs of puberty start before the age of 8 years, this could be early puberty."

**Ambiguity, safer reading chosen:**
- **Soaking a pad in an hour or less.** No source gives it a same-day level. Paediatrica 2017 calls an hourly change "abklärungsbedürftig" (needs a check). The old text said "right away", so I kept it at same day.
- **Fainting or being very dizzy while bleeding goes to 144.** The Paediatrica 2026 case came in as an emergency after fainting. No guideline gives a number for this.
- **Cycles under 21 or over 45 days.** These are listed "once periods have started", without ACOG's "first year is often irregular" caveat. ACOG's Box 3 has no year qualifier. GYNÄKOLOGIE 5/2021 calls the first year irregular but uses the same 21/45 limits for years 1 to 3. The app already says irregular cycles are common at first, and "may require evaluation" is only an appointment.

**Tests:** `firstPeriodsQa1222.test.tsx` #1

### 2. No toxic shock syndrome red flags and no tampon changing times

**Severity:** High (missed life-threatening red flag)

**Where:** the stage page. The Learn more row "Period products guide: Pads, tampons & more" sends young users to tampons, but the page said nothing about TSS.

**Fix.**
- **In the help box:**
  - **same day:** a tampon or cup with a sudden fever, feeling hot or shivery, vomiting or diarrhoea, a sunburn-like rash, or dizziness. Take it out first, say she was using one, and the text names TSS.
  - **144:** a tampon or cup with confusion, trouble breathing, or blue, grey or blotchy skin, lips or tongue.
- **A new "Tampons and cups" card in Period Prep (`TAMPON_TIPS`):**
  - pads are an easy start; tampons, cups and pants are safe too
  - use a tampon only while bleeding, and the smallest size that works
  - change every 4 to 6 hours, more often when bleeding a lot, and never leave one in for more than 8 hours; empty a cup as its leaflet says
  - wash your hands
  - see a doctor for a tampon that is stuck
  - a pointer to the TSS signs

**Source quotes**
- NHS TSS: "It can happen when using a tampon or menstrual cup".
- NHS TSS, 999 list for an adult or older child: "acting confused, slurred speech or not making sense; blue, grey, pale or blotchy skin, lips or tongue; a rash that does not fade when you roll a glass over it; difficulty breathing, breathlessness or breathing very fast; large areas of peeling skin".
- NHS TSS, 111 list: "a high temperature; feeling hot, cold or shivery, with muscle aches; vomiting and diarrhoea; … a rash that feels rough like sandpaper; … feeling sick, dizzy or confused". It adds: "If you're using a tampon or menstrual cup, remove it. Tell 111 that you were using one."
- Basel-Stadt Periodenprodukte:
  - "Verwende einen Tampon erst, wenn die Periode begonnen hat"
  - "wechsle den Tampon etwa alle 4 bis 6 Stunden. Oder auch öfter, wenn du stark blutest. Wechsle den Tampon spätestens nach 8 Stunden."
  - "Hast du plötzlich Fieber, starke Kopfschmerzen oder ist dir schwindlig? Hole den Tampon sofort aus deiner Vagina raus und gehe zu einer ärztlichen Fachperson."
- FDA Tampons: "Do not use a single tampon for more than eight hours. Use the lowest absorbency tampon needed."
- NHS Starting periods:
  - "Tampons, menstrual cups, disposable or reusable pads (towels) and period underwear are safe and suitable"
  - "If you think you've left a tampon in and you can't get it out, go to your GP or nearest sexual health clinic."

**Ambiguity:** the NHS puts the flu-like TSS signs at "NHS 111" (urgent, same day) and the shock signs at 999. The app uses the same two levels: same day, then 144.

**Tests:** `firstPeriodsQa1222.test.tsx` #2

### 3. No confidential help line for young people; low mood and eating worries had no next step

**Severity:** Medium-High (missing safety net for 10 to 16 year olds)

**Where:** the stage page. The "Mood Changes" card said only "Talking to someone helps". Nothing on the stage named 147, 144 for self-harm, or eating and weight worries. Weight-related amenorrhoea is an ACOG evaluation sign.

**Fix.**
- **New "Someone to talk to" card (`TALK_TO_SOMEONE`):**
  - feeling down or worried most days, or worried about food, weight or body: "You are not alone, and it is not your fault". Talk to someone you trust, your doctor, or 147.
  - 147: free, confidential, by phone any time, or by WhatsApp, e-mail or chat; the call does not show on the phone bill
  - 144 for thoughts of self-harm or danger
  - Swiss doctor confidentiality for minors who can judge their situation
- Tap-to-call 147 and 144.
- The Mood Changes card points to the new card.
- The eating and weight line uses non-blaming wording, with no numbers, BMI or calories.

**Source quotes**
- 147.ch:
  - "Wir sind für dich da, rund um die Uhr, kostenlos und vertraulich. Über Telefon, WhatsApp oder E-Mail."
  - "Dein Anruf ist kostenlos und erscheint nicht auf der Telefonrechnung."
  - "147 unterstützt junge Menschen, wenn sie kleine oder grosse Sorgen, Probleme oder Fragen haben."
- BAG Berufs- oder Arztgeheimnis:
  - "Urteilsfähige minderjährige Patientinnen und Patienten haben das Recht darauf, dass ihr Gesundheitszustand vertraulich behandelt wird. Minderjährige gelten ab einem Alter von 10 bis 15 Jahren als urteilsfähig – je nach konkreter Situation und Fragestellung."
  - Exception: "Findet die Gesundheitsfachperson, dass die Entwicklung … gefährdet ist … kann oder muss sie … den Fall der zuständigen Behörde melden."
- Sexuelle Gesundheit Schweiz: "Die Fachpersonen dürfen Deine Eltern nicht informieren, wenn Du dies nicht möchtest und Du urteilsfähig bist."
- ACOG CO 651, Box 2: "Hypothalamic dysfunction (eg, eating disorders [obesity, underweight, or significant fast weight loss] …)"
- Paediatrica 2017: "Häufige Ursachen sind das polyzystische Ovar-Syndrom (PCOS), Schilddrüsenfunktions- sowie Essstörungen. … Auch exzessiver Sport kann zum Ausbleiben der Blutung führen."

**Ambiguity:**
- The WhatsApp line is answered 7.30 to 22.00 (147.ch). So "any time" is said only of the phone.
- The confidentiality exception is simplified to "unless they are worried about your safety".

**Tests:** `firstPeriodsQa1222.test.tsx` #3

### 4. No data-privacy wording for young users

**Severity:** Medium

**Where:** the stage page. The privacy page (`/privacy`) is written for adults and says nothing about younger users.

**Fix.** A short "Your data" card (`YOUNG_DATA_PRIVACY`). Every line restates a fact from the privacy page:
- only you can see your logs
- a doctor sees uploaded documents only after you approve, and you can take that back
- AI questions are sent to Anthropic
- some entries stay on the device, and a PIN lock is in Settings
- you can download or delete everything under Me → Privacy & your data

The policy text and its version are **not** changed (see open points).

**Source:** `src/pages/dashboard/Privacy.tsx`:
- "Only you, by default."
- "Doctors only gain access after you explicitly approve a connection request … You can revoke access at any time"
- "Document analysis and the AI Health Assistant run against Anthropic's Claude API. Your document text and chat messages are sent with each request."
- the local-storage and PIN paragraph
- "Download my data" and "Delete my account"

**Tests:** `firstPeriodsQa1222.test.tsx` #4

### 5. Guide "What is normal in the first years": wrong 3-month rule, missing signs

**Severity:** High (wrong threshold)

**Where:** `lib/stageGuides.ts`, `first-periods-normal`, `seeDoctor`

**Bug.** The guide said "if periods stop for more than 3 months **after they had started coming regularly**". Teen cycles are often irregular for years, so a girl with irregular cycles and a 4-month gap was told nothing was wrong. ACOG and pädiatrie schweiz both say a gap of 90 days needs a check, even once and even shortly after the first period. Also missing: under 21 or over 45 days, 3 years after breast growth, and the bleeding-disorder signs.

**Fix.** "… or 3 years after your breasts started to grow; if periods come more often than every 21 days or more than 45 days apart; if there are more than 3 months (90 days) between two periods, even once; if a period lasts more than 7 days; if you soak a pad every 1 to 2 hours; if your periods are heavy and you bruise or bleed easily, or someone in your family has a bleeding disorder; or if pain stops you going to school even with painkillers." The source line now names every source.

**Source quotes**
- ACOG CO 651 Box 3: "occur 90 days apart even for one cycle".
- ACOG text: "it is statistically uncommon for girls and adolescents to remain amenorrheic for more than 3 months or 90 days (the 95th percentile for cycle length). Girls and adolescents with more than 3 months between periods should be evaluated."
- Paediatrica 2017: "Das Ausbleiben der Monatsblutung über mehr als 3 Monate nach zuvor regelmässigen **oder unregelmässigen** Zyklen bezeichnet man als sekundäre Amenorrhoe. Diese ist auch kurz nach der Menarche abklärungsbedürftig, da die 95. Perzentile für die Menstruationszykluslänge bereits im 1. Jahr 90 Tage beträgt."
- NICE NG88 1.2.7: as in fix 1.

**Tests:** `firstPeriodsQa1222.test.ts` #8

### 6. Painkiller safety for under-16s

**Severity:** Medium-High (medicine safety)

**Where:** the same guide. It said only "a painkiller such as ibuprofen or paracetamol (as on the pack)".

**Fix.** A second point:
- take only the dose on the pack for your age (and weight, if the pack says so)
- ask a parent or pharmacist if you are not sure
- do not take two medicines with the same ingredient (some cold and flu medicines contain paracetamol)
- **do not take aspirin under 16**

The first point now adds that ibuprofen works best started early, when the period starts, and taken with food. No doses are given, as the guide rules require.

**Source quotes**
- NHS Aspirin: "Do not give aspirin to children aged 15 years or under because it can cause a serious condition called Reye's syndrome in rare cases."
- NHS Paracetamol for children:
  - "How you give it and how much to give depends on the type of paracetamol, your child's age and sometimes their weight."
  - "Always check the packet or leaflet"
  - it may not mix with "other medicine containing paracetamol, such as cold and flu medicine."
- ACOG CO 760:
  - "Medication use is most effective when started 1–2 days before the onset of menses and continued through the first 2–3 days of bleeding … Taking the medication with food and increasing fluid intake may mitigate gastrointestinal and renal adverse effects."
  - "Because the prevalence of self-directed medication use in adolescents with dysmenorrhea is high … patient education is essential."

**Ambiguity:** ACOG says to start 1 to 2 days *before* the period. Teen cycles are irregular, so a start date is hard to predict. The text says "started early, when your period starts", which a young reader can act on.

**Tests:** `firstPeriodsQa1222.test.ts` #9

### 7. Facts on the page that the sources do not support

**Severity:** Low-Medium (wrong or unsourced facts, wording)

- **First-period age.** The old fact was "between ages 10 and 15; about 12 is typical (ACOG)", but ACOG gives no 10-to-15 range. It now reads "at about 12 or 13, and 98 out of 100 have had it by 15 (ACOG)". ACOG CO 651: "median age at menarche has remained relatively stable—between 12 years and 13 years"; "By age 15 years, 98% of females will have had menarche".
- **Discharge.** "a sign your first period may be coming in 6–12 months" had no source. The NHS Starting periods page does not mention discharge timing. It now reads "White or clear discharge is normal and often starts some time before your first period."
- **Units.** "several inches" became "several centimetres" (Swiss app).
- **Who can help at school.** "the nurse or any female teacher" became "a teacher, the school social worker or the school nurse". Swiss schools rarely have a nurse but usually have Schulsozialarbeit, and help should not depend on the teacher's gender.

**Tests:** `firstPeriodsQa1222.test.tsx` #5

### 8. Period pain card: "your gynaecologist" for a young reader

**Severity:** Low-Medium (age-appropriate referral)

**Where:** `PeriodPainCard.tsx` on the pre-menstrual stage. The "worth raising" and heavy-period texts said "your gynaecologist".

**Fix.** On this stage the card says "your doctor". Other stages are unchanged.

**Source:** Paediatrica 2026 is written for paediatricians ("Empfehlungen für Pädiater:innen") and refers on to "Kinder- und Jugendgynäkologie". In Switzerland the paediatrician or family doctor is a young person's first contact.

**Tests:** `firstPeriodsQa1222.test.tsx` #6

### 9. Unsourced blood-test nudges for a girl before her first period

**Severity:** Medium (unsupported medical advice)

**Where:** Records → Results.
- **`LabFreshnessCard`:** gave every pre-menstrual user a "Worth rechecking: TSH" nudge, also when she had never had a test, because "never measured" counts as flagged. The reason given was "Thyroid changes can feel like PMS", but there is no PMS before periods start.
- **`ModeLabInsights`:** listed ferritin, vitamin D, thyroid and haemoglobin as "Recommended tests", with the note "Important before periods start".

**Fix.**
- The pre-menstrual entry is removed from `LabFreshnessCard`, so the card hides.
- `ModeLabInsights` no longer shows a "Recommended tests" list on this stage. The ferritin note now reads "Heavy periods can lower it later".
- Results she uploaded still show.

**Source:**
- No source cited in the code, and none found, recommends routine blood tests for a healthy girl before menarche.
- Paediatrica 2026 lists blood count and ferritin as tests *when* heavy bleeding presents.
- NICE NG88 1.2.10: "Do not carry out thyroid hormone testing for women with HMB unless other signs and symptoms of thyroid disease are present."

**Tests:** `firstPeriodsQa1222.test.tsx` #7

### 10. Find a doctor and medicine quick-adds

**Severity:** Low

- **Find a doctor.** "Recommended for your stage" ranked "reproductive" (fertility) doctors for a pre-menstrual user. It now marks paediatricians, paediatric / adolescent gynaecology and gynaecologists as recommended, all on one level (the ranking is yes/no; there is no "then gynaecologists" order). The keywords are in `lib/doctorStageKeywords.ts`; see review fix R4. Source: Paediatrica 2017 and 2026 (Kinder- und Jugendgynäkologie).
- **Medicine log.** It offered the default quick-adds, Iron first, to a child. It now offers "Painkiller" only. Source: NHS Iron deficiency anaemia: "Keep iron supplement tablets out of the reach of children. An overdose of iron in a young child can be fatal."

**Tests:** `firstPeriodsQa1222.test.ts` #11

### 11. Ask AI: no rules for young users

**Severity:** Medium

**Where:** `api/_lib/research/chat-prompt.ts`. The prompt had no age-appropriate rule. For self-harm it named only 143, a line for adults. Young users reach the chat from four "Learn more" rows.

**Fix.** A new rule applies when the records show "Life stage: pre-menstrual" or an Age under 18:
- short sentences and everyday words
- parents or other trusted adults, the paediatrician or family doctor, or the school nurse or social worker as people to ask
- never assume she is sexually active
- 147 (free, confidential, any time, chat at 147.ch) and 144 for worries, low mood, food or body problems, or self-harm
- no aspirin under 16, and painkiller doses from the pack for her age and weight

**Sources:** 147.ch; NHS Aspirin; Sexuelle Gesundheit Schweiz and BAG (confidentiality); ACOG CO 651 ("The diagnosis of pregnancy … should be excluded, even if the history suggests the patient has not been sexually active"). That last one is for clinicians; for the chat, the rule is only not to *assume*.

**Tests:** `firstPeriodsQa1222.test.ts` #10. The Ask AI prompt harness (`api/_lib/ask-ai-prompt.test.ts`, token budget) still passes.

## Checked and left as is

- **"If your period starts today", steps 1, 3, 4 and 5**: no medical claims beyond "most cycles take a year or two to settle". That matches ACOG ("Menstrual cycles are often irregular during adolescence … By the third year after menarche, 60–80% of menstrual cycles are 21–34 days long").
- **Sleep 9–12 h up to 12 and 8–10 h as a teenager**: AASM (already checked on 2026-12-10, test in healthClaims).
- **Breast development 8–13; growth spurt; body hair**: consistent with NHS ("normal for puberty to start any time between the ages of 8 and 14").
- **Guide first-period age "between 8 and 17, at about 12 on average, often about 2 years after breasts start to grow"**: NHS Starting periods, word for word ("usually between age 8 and 17"; "about 2 years after your breasts start growing").
- **Guide "21 to 45 days" and "2 to 7 days"**: ACOG CO 651 ("90% of cycles will be within the range of 21–45 days"; "Most females bleed for 2–7 days").
- **The heavy-period card thresholds (2 h, 2.5 cm, >7 days)** match ACOG, Paediatrica and NICE. They were checked in the cycle round.
- **The PeriodPainCard young variant** already hides the after-sex wording and cervical screening (existing test).
- **The daily log** hides "bleeding after sex" on this stage (existing).

## Open points (for the medical reviewer and the founder)

1. **Privacy policy and age.** The privacy policy (version 2026-12-11) has no section on children or young people. Sign-up has no age check. A 10-year-old can tick "I agree" alone.
   - Swiss law (nDSG) has no fixed age; what counts is capacity of judgement (BAG: "ab einem Alter von 10 bis 15 Jahren … je nach konkreter Situation"). For any EU users, GDPR Art. 8 sets 13 to 16 for consent to online services.
   - This is a legal and product decision, so I did not change the policy or its version. The new "Your data" card only restates what the policy already says.
2. **"Soak a pad in an hour or less, hour after hour" is set to "same day".** No source gives this an urgency level (see fix 1). Please confirm, or move it to the appointment list.
3. **Cycles under 21 or over 45 days in the first year after menarche.** ACOG lists them without a year qualifier. GYNÄKOLOGIE 5/2021 calls the first year irregular. The app keeps the ACOG wording as "appointment" (see fix 1).
4. ~~The PeriodPainCard "Bleeding after sex: N times" count on this stage~~: fixed after the medical review (R8).
5. **ACOG CO 651 on acog.org** gave only the abstract (paywall / HTTP 402), so the full text came from the journal page and a reprint. Please spot-check Box 3 against your copy.
6. **No SGGG or BAG patient leaflet on first periods was found.** The Swiss anchor is pädiatrie schweiz (Paediatrica 2017 and 2026) plus the Basel-Stadt products page. A Santé sexuelle Suisse or Kinderspital leaflet could replace the Basel-Stadt page as the Swiss tampon source.

## Medical review of e54b08d5: PASS WITH FIXES (both urgency choices confirmed)

The fixes below were made on the same branch. New tests: `firstPeriodsQa1222.test.tsx` #12 and #13, `firstPeriodsQa1222.test.ts` #14 to #16. Older assertions in #1 to #3 and #9 to #11 were updated to the new wording.

- **R1. Missing evaluation sign "regular, then very irregular".**
  - Added to the help box and to the guide's see-doctor list.
  - Source: Popat VB, Prodanov T, Calis KA, Nelson LM, "The Menstrual Cycle: A Biological Marker of General Health in Adolescents", Ann N Y Acad Sci 2008;1135:43-51 (PMC2755071), Table 1 "Menstrual conditions that may require evaluation": "Menses are regular, occurring monthly, and then become markedly irregular". The table was adapted from ACOG Committee Opinion 349 (2006), the predecessor of CO 651. CO 651 Box 3 no longer lists it; kept as the safer reading.
- **R2. Dizziness clash between the 144 list and the TSS list.**
  - The 144 line now reads "you faint, or feel so dizzy or weak that you cannot stand up, or are short of breath, while you are bleeding".
  - The help box adds "If any 144 sign is there, call 144."
- **R3. TSS 144 list.** Added from the NHS 999 list: "a rash that does not fade when you press a glass on it", "pale", and "slurred speech or not making sense". NHS: "acting confused, slurred speech or not making sense; blue, grey, pale or blotchy skin, lips or tongue; a rash that does not fade when you roll a glass over it".
- **R4. Find a doctor.**
  - A bare `'kinder'` matched "Kinderwunsch" (fertility).
  - The keywords are now `paediatr`, `pediatr`, `pädiat`, `pédiatr`, `adolescent`, `kinderarzt`, `kinderärzt`, `kinder- und jugend`, `kindergyn`, `jugendgyn` and gynaecology in English, German and French, in `lib/doctorStageKeywords.ts`.
  - A test checks that a "Kinderwunsch" bio is not recommended.
  - The "then gynaecologists" claim in fix 10 is corrected: it is one level.
- **R5. Painkillers in the guide.**
  - It now leads with "Ask a parent before you take a medicine."
  - It adds "If the pack says it is not for your age, do not take it; ask a pharmacist."
  - It names aspirin as "aspirin (acetylsalicylic acid, ASS)", the name on Swiss packs.
  - It adds "Do not take ibuprofen if you are being sick or have diarrhoea, or if it has made your asthma worse before."
- **R6. TSS flu-like signs.** They moved from "same day" to a new level, "Get help straight away (your doctor or a hospital emergency department)". This is the NHS 111 level, between 144 and same day.
- **R7. Wording.**
  - Self-harm: "If you think about hurting yourself, tell an adult you trust or call 147 now. If you are in danger right now, call 144."
  - Hair: "hair growing on your face, chest or tummy, like a man's" (plain words for hirsutism).
  - Soaking: "every hour for 2 hours or more in a row" (the reviewer's optional wording).
  - Ask AI: 147 is "by phone any time; also WhatsApp, e-mail or chat at 147.ch". The standard-dose exception in the dose rule no longer applies to young users.
- **R8. "Bleeding after sex" before a first period.**
  - The period pain card no longer shows or counts "after sex" days on this stage, also not days logged on another stage before a switch.
  - The "worth getting checked" nudge now rests only on repeated bleeding between periods.
- **Skipped, as the reviewer asked:** item c, the health-insurance bill line (unverified). The 147 line "The call does not show on the phone bill" stays; 147.ch says "erscheint nicht auf der Telefonrechnung".

## Medical review of d2b25f96: PASS, plus one optional safer change (taken)

- **R9. Sudden very strong pain, or pain with fever, cannot wait.** It moved from "Get help the same day" to "Get help straight away (your doctor or a hospital emergency department)". A twisted ovary or appendicitis cannot wait. That level now holds the toxic shock flu-like signs and this pain line (`FIRST_PERIODS_NOW`). Test: `firstPeriodsQa1222.test.tsx` #17.
- **Housekeeping.** In `FindDoctor.tsx` the keyword import now sits below the `BookingDialog` line, so the "Loaded on first use" comment is directly above the line it describes.
