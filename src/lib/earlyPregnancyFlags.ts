// Early-pregnancy red flags (ectopic pregnancy, miscarriage), shared by
// Home's period-late card (lib/periodLate.ts) and the pregnancy warning
// signs card before about 12 weeks (lib/pregnancyWarnings.ts).
// QA 2026-12-22, revised after the independent medical review (PASS WITH
// FIXES; the reviewer checked the NICE NG126 PDF).
//
// Sources:
// - NHS "Ectopic pregnancy" (fetched 2026-12-22): "tummy pain low down on
//   one side", "vaginal bleeding or a brown watery discharge", "pain in the
//   tip of your shoulder", "discomfort when peeing or pooing" -> GP / 111
//   "if you have a combination of any of the above symptoms and you might
//   be pregnant"; 999 for "a sharp, sudden and intense pain in your
//   tummy", "feeling very dizzy or fainting".
// - NHS "Miscarriage": 999 with bleeding and "severe pain in your tummy",
//   "pain in your shoulder", "you feel sick, faint, dizzy or lose
//   consciousness", "the bleeding is heavy (soaking a period pad soon after
//   putting it on)"; signs include pink, grey or white tissue ("lumps")
//   passed from the vagina.
// - NICE NG126 (per the reviewer): 1.3.4 / 1.4.7 refer to the early
//   pregnancy service or, out of hours, emergency care the same day; 1.4.3
//   passage of tissue; pain is often but not always one-sided.
// Triage: 144 first. A late period is already one sign, so any one more
// is "today"; one of the 999 signs alone is 144 (NHS says "a combination":
// the safer reading). Wording avoids "you have" (periodLate's neutral-
// wording test).

const ECTOPIC_OR_MISCARRIAGE = 'These can be early signs of a pregnancy outside the womb (ectopic pregnancy) or a miscarriage.';
const NO_REACH = 'If you cannot reach them today, go to a hospital emergency department.';

/** Late period, pregnancy possible. */
export const LATE_PERIOD_144_LINE =
  'Call 144 straight away with sudden, severe tummy pain or tummy pain that gets worse, if you faint, if you feel very dizzy or faint with tummy pain or bleeding, or if you could be pregnant and are bleeding heavily (soaking a pad soon after putting it on) or bleeding with shoulder pain.';
export const LATE_PERIOD_TODAY_LINE =
  `If you could be pregnant and notice pain low down in your tummy (often on one side), pain in the tip of your shoulder, light bleeding or a brown watery discharge, pink, grey or white lumps coming out of your vagina, or discomfort when you pee or poo, contact your doctor or gynaecologist today. ${NO_REACH} ${ECTOPIC_OR_MISCARRIAGE}`;

/**
 * Pregnant, before about 12 weeks. Bleeding is left out of the "today"
 * line: the card's own call-now list already sends any bleeding from the
 * vagina to the gynaecologist or emergency department straight away (the
 * stricter rule wins; no two answers on one card).
 */
export const EARLY_PREGNANCY_144_LINE =
  'Call 144 straight away with sudden, severe tummy pain or tummy pain that gets worse, if you faint, if you feel very dizzy or faint with tummy pain or bleeding, or if you are bleeding heavily (soaking a pad soon after putting it on) or bleeding with shoulder pain.';
export const EARLY_PREGNANCY_TODAY_LINE =
  `Pain low down in your tummy (often on one side), pain in the tip of your shoulder, a brown watery discharge, pink, grey or white lumps coming out of your vagina, or discomfort when you pee or poo: contact your gynaecologist today. ${NO_REACH} ${ECTOPIC_OR_MISCARRIAGE}`;

/** The early block shows before 12 weeks, and when the week is not known (safer). */
export const showsEarlyPregnancyFlags = (week: number | null): boolean => week === null || week < 12;

/**
 * IVF, a positive hCG result (BetaHcgTracker; QA 2026-12-22). The same
 * signs as the late-period line, with any bleeding kept in (the IVF card
 * has no other bleeding rule) and the clinic named first. NICE NG126
 * 1.8.7: a good hCG rise does not exclude an ectopic pregnancy; 1.8.3:
 * symptoms count for more than hCG results.
 */
export const IVF_EARLY_PREGNANCY_TODAY_LINE =
  `Pain low down in your tummy (often on one side), pain in the tip of your shoulder, bleeding or a brown watery discharge, pink, grey or white lumps coming out of your vagina, or discomfort when you pee or poo: contact your fertility clinic or gynaecologist today, even if your hCG is rising. ${NO_REACH} ${ECTOPIC_OR_MISCARRIAGE}`;
