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
// Medical review of 0ca4898a (MUST 1), NHS "Where to get urgent help for
// mental health", three levels: someone to talk to now (143, day and
// night), the doctor today with the emergency-department fallback, and 144
// if she has hurt herself or taken an overdose, has a plan, or might act on
// the thoughts / feels unsafe. Before this branch: "today" on the mood
// card, EPDS and PMS card, "call your doctor or 144 now" in the recovery
// check-in. Young readers keep 147 (lib/firstPeriods.ts TALK_TO_SOMEONE),
// with the same 144 conditions.

/** Lead sentence. `baby`: the postpartum / pregnancy wording. */
export const selfHarmLead = (baby = false): string =>
  `Thoughts of harming yourself${baby ? ' or your baby' : ''}, even once, are a reason to talk to someone now, not to wait. You will not be judged.`;
/** Before the tappable 143. */
export const SELF_HARM_143_PREFIX = 'Call Die Dargebotene Hand on';
/** After the 143 line: ", and call {who} today. {fallback}" */
export const selfHarmDoctorToday = (who: string): string => `, and call ${who} today. ${NO_REACH_TODAY}`;
export const SELF_HARM_144 =
  'If you have hurt yourself or taken an overdose, if you have a plan, or if you might act on these thoughts or feel unsafe now, call 144.';
/** Plain-text steps (toasts): 143 now, the doctor today (or the emergency department), 144. */
export const selfHarmStepsText = (who: string): string =>
  `${SELF_HARM_143_PREFIX} ${LINE_143_TEXT}${selfHarmDoctorToday(who)} ${SELF_HARM_144}`;

// ---- Chest pain, breathing, fits, fainting, heavy bleeding in pregnancy ----
// IVF (lib/ivfRedFlags) and early pregnancy (lib/earlyPregnancyFlags) send
// chest pain, breathlessness, fainting and heavy bleeding to 144; the
// pregnancy card after 12 weeks sent "sudden breathlessness" to the
// maternity unit and said only "In an emergency, call 144". NHS Pulmonary
// embolism (fetched 2026-12-22): "Call 999 or go to A&E if: you have
// difficulty breathing which comes on suddenly; you feel pain in your chest
// or upper back; ... someone has passed out". NHS Miscarriage: 999 when
// "the bleeding is heavy (soaking a period pad soon after putting it on)".
// Medical review MUST 3: a fit (NICE NG133 1.8, eclampsia); fainting split
// as NHS Healthier Together "fainting in pregnancy" (144 when she does not
// come round within a minute, with chest pain, racing heart, bleeding or
// tummy pain, or hurt in the fall; any other faint: the maternity unit).
export const PREGNANCY_144_LINE =
  'Call 144 straight away with chest pain, sudden difficulty breathing, a fit (seizure), heavy bleeding (soaking a pad soon after putting it on), or if you faint and do not come round within a minute, faint with chest pain, a racing heartbeat, bleeding or tummy pain, or are hurt in the fall. After any other faint, call the maternity unit.';
/**
 * Before about 12 weeks (and when the week is not known): the
 * early-pregnancy line (lib/earlyPregnancyFlags) covers fainting and heavy
 * bleeding (both 144 there), so this line keeps only the other signs.
 */
export const PREGNANCY_EARLY_144_LINE = 'Call 144 straight away with chest pain, sudden difficulty breathing or a fit (seizure).';
/** The pregnancy 144 line for the week (same rule as showsEarlyPregnancyFlags). */
export const pregnancy144Line = (week: number | null): string =>
  week === null || week < 12 ? PREGNANCY_EARLY_144_LINE : PREGNANCY_144_LINE;

// ---- After the birth --------------------------------------------------------
// Heavy bleeding stays "call your doctor or 144 now" (postpartum QA, AWHONN
// POST-BIRTH puts the pad-an-hour sign at "call your healthcare
// provider"); feeling faint goes to 144, as in every other stage. One
// wording for the check-in, the lochia card, the lochia callout and the
// recovery milestone (before: "get medical help now", "(144)", "(144 if
// very heavy or you feel faint)").
export const POSTPARTUM_HEAVY_BLEEDING_LINE =
  'Heavy bleeding (soaking a pad in an hour, or clots the size of an egg or bigger): call your doctor or 144 now. If you feel faint or dizzy, call 144.';
/** Chest pain, breathing, a fit or fainting after the birth: 144 (as IVF, pregnancy; NICE NG133 1.8). */
export const POSTPARTUM_CHEST_144 =
  'Chest pain, sudden difficulty breathing, a fit (seizure), fainting, or feeling faint or dizzy with bleeding: call 144 now.';
/** Always-visible line on the recovery check-in, under the 144 line. Self-harm has its own sentence (shared steps, MUST 2). */
export const POSTPARTUM_NOW_LINE =
  'Heavy bleeding, fever, a painful swollen leg or a severe headache: call your doctor or 144 now, any day of the week.';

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

/** Cholestasis of pregnancy, every bile-acid level (RCOG GTG 43 §6.2: reduced movements need assessment). */
export const ICP_MOVEMENTS_LINE = 'If your baby moves less or differently, call the maternity unit now, day or night.';

// ---- Emergency contacts page ------------------------------------------------
/** The fixed Swiss numbers at the top of /dashboard/emergency (medical review, also-do 1). */
export interface HelpNumber { number: string; tel: string; name: string; when: string }
export const EMERGENCY_PAGE_NUMBERS: HelpNumber[] = [
  { number: '144', tel: '144', name: 'Ambulance', when: 'Medical emergency, day and night' },
  { number: '143', tel: '143', name: 'Die Dargebotene Hand', when: 'Someone to talk to, day and night' },
  { number: '0800 143 000', tel: '+41800143000', name: 'Die Dargebotene Hand in English', when: '6–11 pm' },
  { number: '145', tel: '145', name: 'Tox Info Suisse', when: 'Poisoning or a medicine overdose, day and night' },
];
/** 147.ch: for children and young people. */
export const EMERGENCY_PAGE_147: HelpNumber =
  { number: '147', tel: '147', name: 'Pro Juventute', when: 'For children and young people: free and confidential, any time' };
/** Shown unless her age is known to be 18 or over (final medical check: an unknown age may be a young reader). */
export const shows147 = (age: number | null): boolean => age === null || age < 18;

// ---- Ask AI --------------------------------------------------------------------
/**
 * The emergency numbers and levels in the chat's system prompt: the same
 * levels as the cards. Before: 144 "in an emergency" without saying which
 * signs, 143 without the English line, and no out-of-hours fallback.
 */
export const CHAT_EMERGENCY_RULE =
  `In an emergency in Switzerland the number is 144. For a poisoning or a medicine overdose (also a child who swallowed something), Tox Info Suisse is 145, day and night. If she describes chest pain, sudden difficulty breathing, a fit (seizure), fainting with chest pain, breathlessness, bleeding or pain, or not coming round quickly, heavy bleeding with feeling faint or dizzy, sudden severe tummy pain when she could be pregnant, or that she has hurt herself or taken an overdose, has a plan, or might act on thoughts of harming herself or her baby, start the answer by telling her to call 144 now. If she mentions thoughts of harming herself or her baby, say clearly that it is a reason to talk to someone now and she will not be judged: Die Dargebotene Hand on ${LINE_143_TEXT}, and her doctor or midwife today (if she cannot reach them today, a hospital emergency department); 144 if she has hurt herself or taken an overdose, has a plan, or might act on these thoughts or feels unsafe. For a young user, name 147 instead of 143, with the same 144 rule. When you tell her to see a doctor today, add that if she cannot reach them, she should go to a hospital emergency department. Never tell her to wait and see for any of these.`;
/**
 * Her age is not known (no Age line in the records): the emergency page
 * shows 147 then (shows147), so the chat names it next to 143, in the
 * emergency page's words (EMERGENCY_PAGE_147).
 */
export const CHAT_AGE_UNKNOWN_147 =
  `Her age is not known: wherever you name 143, also name 147 (${EMERGENCY_PAGE_147.name}, ${EMERGENCY_PAGE_147.when.charAt(0).toLowerCase()}${EMERGENCY_PAGE_147.when.slice(1)}).`;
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
  /** Self-harm thoughts, no call-now flag: the shared steps (medical review MUST 2). */
  postpartumSelfHarm: 'Self-harm thoughts logged: call 143 now, your doctor today',
  postpartumToday: 'You logged a warning sign: call your midwife or doctor today',
} as const;
