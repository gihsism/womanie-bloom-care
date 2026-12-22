import { FAINT_WHILE_BLEEDING } from './helpNumbers';
// "Before first period" stage (life stage 'pre-menstrual'): when to get
// help, tampon safety, someone to talk to and what happens to her data.
// Readers may be 10 to 16, so short sentences and everyday words.
// QA 2026-12-22, docs/qa-2026-12-22-first-periods.md, which quotes each
// source line by line:
// - Popat et al., Ann N Y Acad Sci 2008;1135:43-51, Table 1 (from ACOG CO
//   349, the predecessor of CO 651): regular, then markedly irregular
// - ACOG Committee Opinion 651 (2015, reaffirmed 2025), Box 3 "Menstrual
//   abnormalities that may require evaluation"
// - Paediatrica 28(4) 2017 "Blutungsstörungen bei Jugendlichen" and
//   Paediatrica 2026 "Starke Menstruationsblutungen in der Adoleszenz"
//   (pädiatrie schweiz)
// - NICE NG88 1.2.7 (bleeding disorders), NHS pages on heavy periods,
//   period pain, iron deficiency anaemia, early puberty, toxic shock
//   syndrome
// - Kanton Basel-Stadt "Periodenprodukte" (tampon changing times)
// - 147.ch (Pro Juventute), BAG "Berufs- oder Arztgeheimnis" (minors)

/** The help box's 144 heading and reminder, and the emergency button label. */
export const FIRST_PERIODS_144_HEADING = 'Call 144 now if:';
export const FIRST_PERIODS_144_REMINDER = 'If any 144 sign is there, call 144.';
export const FIRST_PERIODS_144_BUTTON = 'Emergency 144';

/** Call 144 now. */
export const FIRST_PERIODS_144: string[] = [
  FAINT_WHILE_BLEEDING,
  'you use a tampon or cup and feel confused, have slurred speech or are not making sense, find it hard to breathe, have a rash that does not fade when you press a glass on it, or your skin, lips or tongue look pale, blue, grey or blotchy. Take the tampon or cup out',
];

/** Get help straight away (your doctor or an emergency department), between 144 and same day:
 * tampon or cup with flu-like signs (NHS 111 level), and sudden very strong pain or pain with
 * fever, which can be a twisted ovary or appendicitis (medical review 2026-12-22). */
export const FIRST_PERIODS_NOW: string[] = [
  'you use a tampon or cup and suddenly get a fever, feel hot or shivery, are sick (vomiting) or have diarrhoea, get a rash like sunburn, or feel dizzy. Take the tampon or cup out first and say you were using one: this can be toxic shock syndrome, a rare but serious infection',
  'pain is sudden and very strong, or comes with a fever',
];

/** Get help the same day: your doctor, or an emergency department if you cannot reach them. */
export const FIRST_PERIODS_TODAY: string[] = [
  'you soak through a pad in an hour or less, every hour for 2 hours or more in a row',
  'period pain is very bad or worse than usual, and painkillers have not helped',
];

/** Make an appointment with your doctor (not an emergency). */
export const FIRST_PERIODS_SEE_DOCTOR: string[] = [
  'you have had no period by 15 (or 3 years after your breasts started to grow)',
  'your breasts have not started to grow by 13',
  'you have had no period by 14 and have a lot of hair growing on your face, chest or tummy, like a man\'s, or you are eating very little, losing weight or doing a lot of hard training',
  'you have bleeding before age 8, or your breasts start to grow before 8',
  'once periods have started: they come more often than every 21 days, or more than 45 days apart',
  'there are more than 3 months (90 days) between two periods, even once',
  'your periods were regular and then become very irregular',
  'a period lasts more than 7 days',
  'you need a new pad or tampon every 1 to 2 hours, bleed through at night, or pass clots bigger than about 2.5 cm',
  'your periods are heavy and you bruise easily, get nosebleeds that are hard to stop, or someone in your family has a bleeding disorder',
  'you often feel very tired or out of breath, your heart races, or you look paler than usual: these can be signs of low iron (anaemia)',
  'period pain stops you going to school or doing your usual things',
];

/** Tampons and cups, for the Period Prep section. */
export const TAMPON_TIPS: string[] = [
  'Pads are an easy start. Tampons, cups and period pants are safe too, when you feel ready.',
  'Use a tampon only while you are bleeding, and the smallest size that works for you.',
  'Change a tampon about every 4 to 6 hours, more often if you bleed a lot, and never leave one in for more than 8 hours. Empty a cup as often as its leaflet says.',
  'Wash your hands before and after.',
  'If you think a tampon is stuck and you cannot get it out, see your doctor.',
  'Rarely, a tampon or cup can cause a serious infection (toxic shock syndrome). The signs are in "When to get help".',
];

/** Someone to talk to: 147, safety and confidentiality. */
export const TALK_TO_SOMEONE: string[] = [
  'Feeling down, worried or not like yourself most days, or worried about food, your weight or your body? You are not alone, and it is not your fault. Talk to someone you trust, your doctor, or 147.',
  '147 (Pro Juventute) is for children and young people: free and confidential, by phone any time, or by WhatsApp, e-mail or chat (147.ch). The call does not show on the phone bill.',
  // Same 144 conditions as the adult steps (lib/helpNumbers SELF_HARM_144, medical review MUST 1), in words for a young reader.
  'If you think about hurting yourself, tell an adult you trust or call 147 now. If you have hurt yourself or taken too many pills or medicines, if you have a plan, or if you are in danger right now, call 144.',
  'Doctors must keep what you tell them private. In Switzerland, once you are old enough to understand your situation and decide about it (often from about 10 to 15, it depends), they may not tell your parents without your OK, unless they are worried about your safety. Talking with a parent often helps, and the doctor can help you with that.',
];

/** What happens to what she logs, in words for a young reader (true to the privacy page). */
export const YOUNG_DATA_PRIVACY: string[] = [
  'What you log is saved in your Womanie account. Only you can see it.',
  'A doctor sees your uploaded documents only after you approve their request, and you can take that back any time.',
  'Questions you ask the AI assistant are sent to an AI service (Anthropic) to be answered.',
  'Some entries are also kept on this phone or computer. If you share it, you can set a PIN lock in Settings.',
  'You can download or delete everything any time: Me → Privacy & your data.',
];
