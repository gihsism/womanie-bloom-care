// IVF warning signs (QA 2026-12-22): OHSS, bleeding or infection after egg
// retrieval, and blood clots, with one triage for every IVF card.
//
// Before this round the OHSS signs appeared only in the egg-retrieval tips,
// the stimulation food tip and the two-week-wait log, all as "call your
// clinic", including shortness of breath. Nothing showed in the
// fertilisation and transfer phases, which are exactly "the week after egg
// collection" when OHSS is strongest, and breathlessness, chest pain and a
// swollen leg (clot) were never sent to 144.
//
// Sources (fetched 2026-12-22):
// - USZ Kinderwunsch FAQ: "Das Ueberstimulationssyndrom tritt erst nach der
//   Eizellentnahme auf, ist meist ca. eine Woche nach der Eizellentnahme am
//   ausgeprägtesten"; "Da eine Schwangerschaft ein Überstimulationssyndrom
//   aufrecht erhält".
// - HUG (Geneva), FIV complications: "Une thrombose veineuse profonde ou
//   une embolie pulmonaire peuvent survenir en cas d'hyperstimulation
//   ovarienne. Il est donc important de signaler un gonflement ou une
//   douleur au niveau des mollets ainsi que toute difficulté respiratoire."
// - Fertisuisse FAQ, after egg retrieval: contact us with "starken oder
//   unerträglichen Bauchschmerzen", "Fieber oder Schüttelfrost", "starken
//   plötzlichen Blutungen", "schwerem Schwindel"; "Bei akuten Beschwerden
//   oder in Notfällen sollten Sie Sich auf einer Notfallstation ... melden."
// - RCOG patient information "OHSS" (last updated December 2026): severe OHSS
//   "You may only pass small amounts of urine that is dark in colour
//   and/or you may experience difficulty breathing"; clot: "a swollen,
//   painful leg or pain in your chest, and breathlessness. You should seek
//   urgent medical attention"; call for help if "the pain is not getting
//   any better or is getting worse", "you start to vomit", "passing very
//   little amount of urine", "chest pain, dizziness, heart racing",
//   "difficulty breathing", "weight gain", "generally feeling unwell";
//   "If you become pregnant, OHSS can get worse".
// - Manchester University NHS FT OHSS leaflet (2026): "If you develop
//   breathing problems, chest pain or pain and swelling in your legs ...
//   you should attend your nearest emergency department"; OHSS "usually
//   develops: After the trigger injection"; torsion: "sudden severe
//   abdominal pain, vomiting ... Seek urgent medical help".
// - HFEA "Risks of fertility treatment": "Patients who develop strong OHSS
//   symptoms generally do so the week after egg collection"; "contact your
//   clinic immediately. Never feel you are wasting the clinic's time."
// Triage (Swiss): 144 for breathing, chest, fainting, sudden severe pain,
// a swollen painful leg, heavy bleeding; the clinic now (its out-of-hours
// number, else an emergency department) for the rest. Safer reading: the
// UK pages send breathing / chest / leg to the emergency department; in
// Switzerland that is 144.

import type { IvfPhaseKey } from './ivfJourney';

export const IVF_144_LINE =
  'Call 144 straight away if you are short of breath or find breathing hard, have chest pain, faint or feel very dizzy, have sudden severe tummy pain, bleed heavily (soaking a pad soon after putting it on), or have a painful, swollen calf or leg.';

export const IVF_CLINIC_NOW_LINE =
  'Call your clinic now, also at night on its emergency number if it has one, if your tummy swells or hurts more and more, you are sick or vomiting, you pass much less urine or it is dark, you gain weight quickly, you have a fever or chills after the egg retrieval, or you feel generally unwell. If you cannot reach anyone, go to a hospital emergency department.';

export const IVF_OHSS_WHY =
  'These can be signs of ovarian hyperstimulation (OHSS), bleeding, infection or a blood clot. OHSS starts after the trigger shot, is usually strongest about a week after the egg retrieval and can get worse in early pregnancy. You are never wasting the clinic\'s time.';

/**
 * Frozen embryo transfer (no stimulation, trigger or retrieval date in her
 * plan): no OHSS. Review 2026-12-22 (g): keep clots, bleeding, infection
 * and the early-pregnancy signs, drop the OHSS sentence.
 */
export const IVF_CLINIC_NOW_LINE_FROZEN =
  'Call your clinic now, also at night on its emergency number if it has one, if you have strong or worsening tummy pain, a fever or chills, or you feel generally unwell. If you cannot reach anyone, go to a hospital emergency department.';
export const IVF_WHY_FROZEN =
  'These can be signs of bleeding, infection or a blood clot. After a positive test, also watch for the early-pregnancy signs on the hCG card. You are never wasting the clinic\'s time.';

/**
 * Pain relief (RCOG OHSS, last updated December 2026: "you can take
 * paracetamol or codeine ... You will be advised to avoid anti-inflammatory
 * drugs (aspirin or aspirin-like drugs such as ibuprofen)").
 */
export const IVF_PAIN_RELIEF_LINE =
  'For pain, paracetamol is usually used; ask your clinic before taking ibuprofen.';

/** True when her dates describe a frozen transfer: a transfer but no stimulation, trigger or retrieval. */
export function isFrozenTransferPlan(p: { transfer: string | null; stimStart: string | null; triggerAt: string | null; retrieval: string | null }): boolean {
  return !!p.transfer && !p.stimStart && !p.triggerAt && !p.retrieval;
}

/** Heading over the two-week-wait 144 chips. */
export const IVF_144_SIGNS_HEADING = 'Signs to call 144 for';

/** Short form for a phase tip or a food tip. */
export const IVF_OHSS_TIP =
  'Mild bloating and cramping are common. If your tummy swells or hurts more and more, you vomit or pass much less urine, call your clinic now. Short of breath, chest pain or a painful swollen leg: call 144 (see "Warning signs" on your IVF page).';

/** Phases with the warning-signs card: from stimulation (OHSS can start after the trigger) to the test. */
const PHASES: ReadonlySet<string> = new Set<IvfPhaseKey>(['stimulation', 'trigger', 'retrieval', 'fertilization', 'transfer', 'tww', 'beta']);

export const showsIvfRedFlags = (phase: string | null | undefined): boolean => !!phase && PHASES.has(phase);

/** Missed or late injection (Swissmedic Gonal-f leaflet: no double dose, contact the doctor). */
export const IVF_MISSED_DOSE_LINE =
  'If you miss or are late with a dose (injection, tablet or pessary), call your clinic as soon as you notice. Do not take a double dose to make up for it unless they tell you to.';

/**
 * QA 2026-12-22: the timer said nothing about a missed or doubtful trigger.
 * Egg retrieval is timed from the trigger (about 36 hours), so only the
 * clinic can say what to do; the Swissmedic Gonal-f leaflet's rule for a
 * forgotten dose is "Kontaktieren Sie bitte Ihren Arzt" (no double dose).
 */
export const TRIGGER_MISSED_LINE =
  'If you miss the time or are not sure the full dose went in, call your clinic straight away, also at night. Do not take a second dose unless they tell you to.';
