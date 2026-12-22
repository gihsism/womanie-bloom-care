// "Getting ready for pregnancy": a short checklist for the trying-to-
// conceive stage, ticked off by her. Pure data and helpers, unit-tested;
// the card is PreconceptionCard.
//
// Sources (Swiss where one exists), checked 2026-12-07:
// - Folic acid: BLV (Federal Food Safety and Veterinary Office), nutrition
//   in pregnancy and breastfeeding: 400 µg a day on top of a balanced
//   diet, ideally from at least 4 weeks before conception until the end of
//   week 12 (the same advice as the pregnancy nutrition card).
// - Iodine: BLV: use iodised salt; needs rise in pregnancy and
//   breastfeeding, ask whether a supplement with iodine suits you.
// - Vaccines: BAG Swiss vaccination plan: check measles-mumps-rubella and
//   chickenpox protection before pregnancy (these live vaccines are not
//   given in pregnancy; wait 1 month after them before conceiving).
// - Medicines: review regular medicines with a doctor or pharmacist before
//   trying (some must be switched); the library's Swiss Teratogen
//   Information Service route.
// - Alcohol: no alcohol is the safest choice when trying and in pregnancy
//   (BLV, Sucht Schweiz); smoking: Swiss quit line 0848 000 181.
// - Iron: no routine supplement before pregnancy; a ferritin test if
//   periods are heavy or she feels tired (the heavy-period card says the
//   same).
// - Higher folic acid dose for risk groups: EEK 2015 / NHS (FOLIC_HIGHER_DOSE).
// Advice only in the words of these sources; no doses beyond folic acid.

/**
 * Who should ask about a higher folic acid dose (QA 2026-12-22). The item
 * gave 400 µg to everyone, so a woman with diabetes or on epilepsy
 * medicine bought the standard tablet. Swiss source: Eidgenössische
 * Ernährungskommission (EEK), "Ernährung in den ersten 1000 Lebenstagen"
 * (BLV, 2015), 2.1.5.1: "Eine erhöhte Einnahme von Folsäure (4-5 mg/d)
 * wird bei Frauen, die bereits ein Kind mit Neuralrohrdefekt geboren
 * haben, bei Diabetes mellitus (Typ 1 und 2), bei Adipositas (BMI > 30
 * kg/m2), bei der Einnahme von Antiepileptika sowie Folsäureantagonisten
 * empfohlen". NHS "Vitamins, supplements and nutrition in pregnancy"
 * adds a neural tube defect in "you or the baby's father" or a relative,
 * "sickle cell anaemia or thalassaemia" and "medicine for epilepsy or
 * HIV"; "A higher dose is 5 milligrams (5mg)". The dose is her doctor's
 * call, so the text names the groups and "ask", not a dose to buy.
 */
export const FOLIC_HIGHER_DOSE =
  'Ask your doctor about a higher dose (4 to 5 mg a day, usually on prescription) before you start if you have diabetes, a BMI over 30, take medicine for epilepsy or HIV, take a medicine that works against folic acid, have sickle cell disease or thalassaemia, or if you, your partner, a close relative or an earlier pregnancy had a neural tube defect.';

export interface PrepItem {
  id: string;
  title: string;
  body: string;
  /** Optional in-app link (route or #anchor on the stage page). */
  link?: { label: string; to: string };
}

export const PREP_ITEMS: PrepItem[] = [
  {
    id: 'folic',
    title: 'Start folic acid',
    body: '400 µg a day, ideally from at least 4 weeks before you get pregnant until the end of week 12. It lowers the risk of neural tube problems such as spina bifida. Many pharmacies sell it alone or in a pre-pregnancy vitamin. ' + FOLIC_HIGHER_DOSE,
    link: { label: 'Add it to my medicines', to: '#medicines' },
  },
  {
    id: 'vaccines',
    title: 'Check your vaccinations',
    body: 'Ask your doctor to check you are protected against measles, mumps, rubella and chickenpox. These vaccines are not given in pregnancy, so get any missing dose now and wait 1 month before trying.',
  },
  {
    id: 'medicines',
    title: 'Review your regular medicines',
    body: 'If you take medicines regularly, ask your doctor or pharmacist before you start trying: some are best switched before pregnancy. Do not stop a medicine on your own.',
  },
  {
    id: 'visit',
    title: 'Pre-pregnancy check with your gynaecologist',
    body: 'A good moment to talk about long-term conditions (for example thyroid, diabetes, epilepsy), family history, and anything from earlier pregnancies.',
  },
  {
    id: 'screening',
    title: 'Cervical screening up to date',
    body: 'If a smear or HPV test is due, having it before pregnancy keeps things simple.',
    link: { label: 'My cervical screening', to: '#cervical-screening' },
  },
  {
    id: 'iodine',
    title: 'Iodised salt',
    body: 'Use iodised salt at home. You need more iodine in pregnancy and while breastfeeding; ask whether a supplement with iodine suits you.',
  },
  {
    id: 'iron',
    title: 'Iron: only if you need it',
    body: 'Before pregnancy there is no routine iron supplement. If your periods are heavy or you feel very tired, ask for a ferritin (iron stores) test.',
  },
  {
    id: 'alcohol-smoking',
    title: 'Alcohol and smoking',
    body: 'No alcohol is the safest choice while trying and in pregnancy. Stopping smoking helps fertility and the pregnancy; the Swiss quit line 0848 000 181 can help.',
  },
];

export const prepKey = (uid: string) => `womanie_preconception_${uid}`;

/** Stored ticks: { [id]: true }, junk and unknown ids dropped. */
export function parseTicks(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const ids = new Set(PREP_ITEMS.map(i => i.id));
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (ids.has(k) && v === true) out[k] = true;
  return out;
}

export function progress(ticks: Record<string, boolean>): { done: number; total: number } {
  return { done: PREP_ITEMS.filter(i => ticks[i.id]).length, total: PREP_ITEMS.length };
}
