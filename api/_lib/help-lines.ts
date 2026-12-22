// Cross-stage help lines: one source for the instructions that send her to
// 144, a doctor "now" / "today", 143 or a hospital emergency department,
// when the same sign appears in more than one stage, card, Home row, toast
// or the Ask AI system prompt. QA 2026-12-22, docs/qa-2026-12-22-cross-stage.md.
//
// Lives in api/_lib so the chat prompt (api/_lib/research/chat-prompt.ts)
// and the browser (src/lib/helpNumbers.ts re-exports it) read the same
// text. The tappable versions are in src/components/HelpNumbers.tsx.
//
// Stage-specific triage that a QA round set on purpose stays in its own
// file (lib/earlyPregnancyFlags, lib/ivfRedFlags, lib/firstPeriods,
// lib/postpartumRecovery); src/lib/helpLinesInventory.test.ts pins every
// "144" line in the app to one of these sources.
//
// Rule when two places disagreed: the stricter level wins.

// 143.ch (checked 2026-12-21): "Support in English: Call 0800 143 000 from 6-11 pm".
export const LINE_143_TEXT = '143, day and night (in English: 0800 143 000, 6–11 pm)';

/**
 * Out-of-hours fallback for a "today" line (same words as the
 * early-pregnancy and IVF lines, QA 2026-12-22).
 */
export const NO_REACH_TODAY = 'If you cannot reach them today, go to a hospital emergency department.';

// ---- Thoughts of self-harm (adults) ---------------------------------------
// Before: "today" on the postpartum mood card, the EPDS result and toast and
// the PMS card; "call your doctor or 144 now" in the postpartum recovery
// check-in; "call 147 now" for young readers. Stricter wins: "now"
// everywhere. 143 answers day and night, so "now" always has someone to
// call. The 144 condition is the reviewed one (postpartum R2; NHS "Where to
// get urgent help for mental health": 999 if "you do not feel you can keep
// yourself or someone else safe"). Young readers keep 147
// (lib/firstPeriods.ts TALK_TO_SOMEONE, stage-specific).

/** Lead sentence. `baby`: the postpartum / pregnancy wording. */
export const selfHarmLead = (baby = false): string =>
  `Thoughts of harming yourself${baby ? ' or your baby' : ''}, even once, are a reason to get help now, not to wait.`;
/** "Call {who} now, or Die Dargebotene Hand on" (143 follows). */
export const selfHarmCallWho = (who: string): string => `Call ${who} now, or Die Dargebotene Hand on`;
export const SELF_HARM_144 = 'If you might act on these thoughts or feel unsafe now, call 144.';
/** Plain-text steps (toasts): who now, 143, 144 if unsafe. */
export const selfHarmStepsText = (who: string): string =>
  `${selfHarmCallWho(who)} ${LINE_143_TEXT}. ${SELF_HARM_144}`;

// ---- Chest pain, breathing, fainting, heavy bleeding in pregnancy ----------
// IVF (lib/ivfRedFlags) and early pregnancy (lib/earlyPregnancyFlags) send
// chest pain, breathlessness, fainting and heavy bleeding to 144; the
// pregnancy card after 12 weeks sent "sudden breathlessness" to the
// maternity unit and said only "In an emergency, call 144". NHS Pulmonary
// embolism (fetched 2026-12-22): "Call 999 or go to A&E if: you have
// difficulty breathing which comes on suddenly; you feel pain in your chest
// or upper back; ... someone has passed out". NHS Miscarriage: 999 when
// "the bleeding is heavy (soaking a period pad soon after putting it on)".
export const PREGNANCY_144_LINE =
  'Call 144 straight away with chest pain, sudden difficulty breathing, if you faint, or if you are bleeding heavily (soaking a pad soon after putting it on).';

// ---- After the birth --------------------------------------------------------
// Heavy bleeding stays "call your doctor or 144 now" (postpartum QA, AWHONN
// POST-BIRTH puts the pad-an-hour sign at "call your healthcare
// provider"); feeling faint goes to 144, as in every other stage. One
// wording for the check-in, the lochia card, the lochia callout and the
// recovery milestone (before: "get medical help now", "(144)", "(144 if
// very heavy or you feel faint)").
export const POSTPARTUM_HEAVY_BLEEDING_LINE =
  'Heavy bleeding (soaking a pad in an hour, or clots the size of an egg or bigger): call your doctor or 144 now. If you feel faint or dizzy, call 144.';
/** Chest pain or sudden breathing trouble after the birth: 144 (as IVF, pregnancy). */
export const POSTPARTUM_CHEST_144 = 'Chest pain, sudden difficulty breathing, or feeling faint: call 144 now.';
/** Always-visible line on the recovery check-in, under the 144 line. */
export const POSTPARTUM_NOW_LINE =
  'Heavy bleeding, fever, a painful swollen leg, a severe headache or thoughts of harming yourself: call your doctor or 144 now, any day of the week.';

// ---- Period pain (cycle stages, also for young readers) --------------------
// Before: "Sudden, very strong pain, or pain with fever, fainting or unusual
// bleeding: get help the same day". The first-periods review (R2, R9)
// moved fainting while bleeding to 144 and sudden very strong pain or pain
// with fever to "straight away"; early pregnancy sends sudden severe pain
// to 144. Same levels here.
export const FAINT_WHILE_BLEEDING =
  'you faint, or feel so dizzy or weak that you cannot stand up, or are short of breath, while you are bleeding';
export const PERIOD_PAIN_144 = `Call 144 if ${FAINT_WHILE_BLEEDING}.`;
export const PERIOD_PAIN_PREGNANT_144 = 'If you could be pregnant, call 144 straight away with sudden, severe tummy pain.';
export const PERIOD_PAIN_NOW =
  'Sudden, very strong pain, or pain with a fever: get help straight away (your doctor, or a hospital emergency department if you cannot reach them).';
export const PERIOD_PAIN_TODAY = `Pain with unusual bleeding: get help the same day (your doctor). ${NO_REACH_TODAY}`;

// ---- Other single lines ------------------------------------------------------
/** Help page FAQ. */
export const HELP_FAQ_URGENT = "If something seems urgent, don't wait for the AI. Contact your doctor, or call 144 in an emergency.";
/** Blood pressure, not pregnant, crisis range (toast: plain text). */
export const BP_CRISIS_144 = 'With chest pain, breathlessness or vision changes, call 144.';
/** Pregnancy lab results that need the doctor today (HELLP, severe cholestasis). */
export const PREGNANCY_NO_REACH_TODAY =
  'If you cannot reach your doctor today, call the maternity unit (labour ward) of your hospital: it answers day and night.';

// ---- Ask AI --------------------------------------------------------------------
/**
 * The emergency numbers and levels in the chat's system prompt: the same
 * levels as the cards. Before: 144 "in an emergency" without saying which
 * signs, 143 without the English line, and no out-of-hours fallback.
 */
export const CHAT_EMERGENCY_RULE =
  `In an emergency in Switzerland the number is 144. For a poisoning or a medicine overdose (also a child who swallowed something), Tox Info Suisse is 145, day and night. If she describes chest pain, sudden difficulty breathing, fainting, heavy bleeding with feeling faint or dizzy, sudden severe tummy pain when she could be pregnant, or that she might act on thoughts of harming herself or her baby, start the answer by telling her to call 144 now. If she mentions thoughts of harming herself or her baby, say clearly that she deserves help now: her doctor or midwife now, or Die Dargebotene Hand on ${LINE_143_TEXT} to talk, and 144 if she might act on these thoughts or feels unsafe. When you tell her to see a doctor today, add that if she cannot reach them, she should go to a hospital emergency department. Never tell her to wait and see for any of these.`;
/** Young readers (first-periods QA): 147 first, 144 when in danger. */
export const CHAT_YOUNG_HELP =
  'name 147 (Pro Juventute, for children and young people: free and confidential, by phone any time; also WhatsApp, e-mail or chat at 147.ch) and 144 in an emergency';

// ---- Home rows (≤ 60 characters; the card carries the detail) ------------------
export const HOME_ROW = {
  /** IVF two-week wait, a 144 sign logged (review 2026-12-22, MUST 1). */
  ivfEmergency: 'You logged an emergency sign: if it is still happening, call 144 now',
  postpartumHeavyBleeding: 'Heavy bleeding logged: call your doctor or 144 now',
  postpartumChest: 'Chest pain or breathing logged: call 144 now',
  postpartumDoctorNow: 'Warning sign logged: call your doctor now (144 if danger)',
  postpartumNow: 'You logged a warning sign: call your doctor or 144 now',
  postpartumToday: 'You logged a warning sign: call your midwife or doctor today',
} as const;
