import { NO_REACH_TODAY, POSTPARTUM_CHEST_144, selfHarmLead } from './helpNumbers';
// Postpartum recovery check-in: a weekly one-minute check for the first
// 12 weeks after birth (bleeding, pain, wound/stitches, pelvic floor,
// sleep, mood). Red-flag guidance follows the NHS "your body after the
// birth" and "postnatal check" pages: heavy bleeding, fever, a painful
// swollen leg, chest pain or breathlessness, a severe or persistent headache (NICE NG194 1.2.4),
// and thoughts of self-harm mean "call your doctor or 144 now". The
// bleeding and fever thresholds (a pad soaked in an hour, clots the size of
// an egg or bigger, 38 °C) follow the AWHONN POST-BIRTH warning signs
// (checked 2026-12-02; the earlier "larger than a plum" had no source).
//
// Mood is only a quick pulse here; the full mood check is the EPDS
// screener on the same page (#mood-check), which this check links to.
//
// Pure functions. The card stores the list under the account-synced key
// postpartum:{uid}:recovery-checkins (see account-data.ts).

export type CheckItemId = 'bleeding' | 'pain' | 'wound' | 'pelvic' | 'sleep' | 'mood';

/** 0 = as expected, 1 = keep an eye on it, 2 = talk to your Hebamme or doctor soon, 3 = urgent. */
export type Score = 0 | 1 | 2 | 3;

export interface CheckOption {
  id: string;
  label: string;
  score: Score;
}

export interface CheckItem {
  id: CheckItemId;
  title: string;
  question: string;
  options: CheckOption[];
}

export const CHECKIN_WEEKS = 12;
/** Account-synced localStorage key (registered in account-data.ts). */
export const RECOVERY_CHECKINS_KEY = (uid: string) => `postpartum:${uid}:recovery-checkins`;

export const CHECK_ITEMS: CheckItem[] = [
  {
    id: 'bleeding',
    title: 'Bleeding',
    question: 'How is the bleeding (lochia) this week?',
    options: [
      { id: 'none', label: 'Stopped or only spotting', score: 0 },
      { id: 'light', label: 'Light, pink or brown', score: 0 },
      { id: 'period', label: 'Like a period, red', score: 1 },
      { id: 'heavier', label: 'Getting heavier again, or smells bad', score: 2 },
      { id: 'heavy', label: 'Soaking a pad in an hour, or large clots', score: 3 },
    ],
  },
  {
    id: 'pain',
    title: 'Pain',
    question: 'How much pain do you have (tummy, back, perineum or scar)?',
    options: [
      { id: 'none', label: 'None or very little', score: 0 },
      { id: 'mild', label: 'Mild, getting better', score: 0 },
      { id: 'moderate', label: 'Moderate, not really improving', score: 1 },
      { id: 'worse', label: 'Strong, or getting worse', score: 2 },
    ],
  },
  {
    id: 'wound',
    title: 'Wound or stitches',
    question: 'How do your stitches or caesarean scar feel?',
    options: [
      { id: 'na', label: 'No stitches or wound', score: 0 },
      { id: 'healing', label: 'Healing well', score: 0 },
      { id: 'sore', label: 'Sore, but improving', score: 1 },
      { id: 'infected', label: 'Red, hot, swollen, oozing or smells', score: 2 },
    ],
  },
  {
    id: 'pelvic',
    title: 'Pelvic floor',
    question: 'Bladder and bowel control this week?',
    options: [
      { id: 'fine', label: 'All fine', score: 0 },
      { id: 'leak-cough', label: 'A little leaking when I cough, sneeze or lift', score: 1 },
      { id: 'leak-often', label: 'Leaking often, or a heavy, dragging feeling', score: 2 },
      { id: 'bowel', label: "I can't control wind or my bowels", score: 2 },
    ],
  },
  {
    id: 'sleep',
    title: 'Sleep',
    question: 'How are you sleeping, given the night feeds?',
    options: [
      { id: 'ok', label: 'Broken, but I get enough rest', score: 0 },
      { id: 'tired', label: 'Very tired, but coping', score: 1 },
      { id: 'cannot', label: "I can't sleep even when the baby sleeps", score: 2 },
    ],
  },
  {
    id: 'mood',
    title: 'Mood',
    question: 'How have you been feeling most days?',
    options: [
      { id: 'ok', label: 'Mostly OK', score: 0 },
      { id: 'up-down', label: 'Up and down, tearful at times', score: 1 },
      { id: 'low', label: 'Low, anxious or numb most days', score: 2 },
      { id: 'self-harm', label: 'I have thoughts of harming myself', score: 3 },
    ],
  },
];

export type RedFlagId = 'heavy-bleeding' | 'fever' | 'leg' | 'chest' | 'headache' | 'self-harm' | 'mental-state' | 'estranged' | 'breast' | 'pain-worse';
/**
 * 'now' = call your doctor or 144 now; 'doctor-now' = call the doctor
 * straight away for a same-day assessment; 'talk-now' = thoughts of
 * self-harm, the shared steps (143 now, doctor today, 144 if unsafe;
 * lib/helpNumbers, medical review MUST 1-2); 'today' = get help the same day.
 */
export type RedFlagWhen = 'now' | 'doctor-now' | 'talk-now' | 'today';

export interface RedFlag {
  id: RedFlagId;
  label: string;
  when: RedFlagWhen;
  /** Set from a check-in answer only, not a box in "Any of these right now?". */
  fromAnswer?: true;
}

/** Out-of-hours fallback when the doctor is needed now. */
const NO_REACH_DOCTOR = 'If you cannot reach your doctor, go to a hospital emergency department.';
/**
 * Possible postpartum psychosis: the red-flag box and the mood card
 * (PostpartumDashboard), one string (they were two copies).
 */
export const MENTAL_STATE_LINE =
  `A sudden change in how you think or feel, confusion, seeing or hearing things that are not there, feeling unusually high, excited or overactive, or not sleeping at all: get help now: call your doctor straight away and ask to be seen today. ${NO_REACH_DOCTOR} If you or your baby may be in danger, call 144.`;
/** Short forms for the check-in's always-visible line. */
export const MENTAL_STATE_SHORT =
  `A sudden change in how you think or feel: call your doctor straight away (144 if anyone may be in danger). ${NO_REACH_DOCTOR}`;
export const SAME_DAY_SHORT =
  `Breast redness that keeps getting worse, or feeling cut off from your baby: call your midwife or doctor today. ${NO_REACH_TODAY}`;
/** Strong or worsening pain after the birth: same day. */
export const PAIN_WORSE_LINE =
  `Pain in your tummy, back, perineum or scar that is strong or getting worse: call your midwife or doctor today. ${NO_REACH_TODAY}`;
/** Persistent estrangement from the baby: the red-flag box and the mood card. */
export const ESTRANGED_LINE =
  `Feeling cut off or estranged from your baby, and the feeling does not go away: call your midwife or doctor today. ${NO_REACH_TODAY}`;

/** Asked every week as "Any of these right now?". */
export const RED_FLAGS: RedFlag[] = [
  { id: 'heavy-bleeding', label: 'Heavy bleeding: soaking a pad in an hour, or clots the size of an egg or bigger', when: 'now' },
  { id: 'fever', label: 'Fever of 38 °C or more, or shivering and feeling very unwell', when: 'now' },
  { id: 'leg', label: 'A painful, swollen, red or warm leg (often the calf)', when: 'now' },
  { id: 'chest', label: 'Chest pain, or sudden difficulty breathing', when: 'now' },
  { id: 'headache', label: 'A severe or persistent headache, blurred vision or swelling of face and hands', when: 'now' },
  { id: 'self-harm', label: 'Thoughts of harming yourself or your baby', when: 'talk-now' },
  // Possible postpartum psychosis: NICE CG192 1.5.12 (assessment "within 4
  // hours of referral"); NHS "should be treated as a medical emergency ...
  // See a GP immediately ... urgent assessment on the same day"; MBRRACE-UK
  // red flags ("new feelings and thoughts which you have never had before").
  { id: 'mental-state', label: MENTAL_STATE_LINE, when: 'doctor-now' },
  // MBRRACE-UK: "feeling distanced or estranged from your baby? Are these
  // feelings persistent?"
  { id: 'estranged', label: ESTRANGED_LINE, when: 'today' },
  // Possible mastitis: NICE NG194 1.2.4, "worsening reddening and swelling of
  // breasts persisting for more than 24 hours despite self-management".
  { id: 'breast', label: 'Breast redness and swelling that is getting worse and has lasted more than 24 hours despite self-care (feeding, rest, cooling)', when: 'today' },
  // The pain answer "Strong, or getting worse" (medical review of the
  // cross-stage QA): NICE NG194 1.2.4 lists "abdominal, pelvic or perineal
  // pain that is increasing" among signs to seek advice without delay.
  { id: 'pain-worse', label: PAIN_WORSE_LINE, when: 'today', fromAnswer: true },
];

export const URGENT_MESSAGE = 'Call your doctor or 144 now.';
/** Headline for possible postpartum psychosis (no call-now flag ticked). */
export const DOCTOR_NOW_MESSAGE = `Call your doctor now for a same-day assessment; 144 if anyone may be in danger. ${NO_REACH_DOCTOR}`;
/** Headline when every ticked flag is a same-day one (mastitis, estrangement, worsening pain). */
export const TODAY_MESSAGE = `Call your midwife or doctor today. ${NO_REACH_TODAY}`;

/**
 * The banner headline for the ticked flags. Chest pain / sudden breathing
 * trouble: 144 now, as for IVF and in pregnancy (NHS Pulmonary embolism:
 * "Call 999 or go to A&E"; cross-stage QA 2026-12-22, stricter wins).
 */
export function urgentHeadline(ids: readonly string[]): string | null {
  if (ids.includes('chest')) return POSTPARTUM_CHEST_144;
  const tier = mostUrgent(ids);
  if (tier === 'now') return URGENT_MESSAGE;
  if (tier === 'doctor-now') return DOCTOR_NOW_MESSAGE;
  // Self-harm thoughts on their own: the shared lead; the banner adds the
  // shared steps (not "Call your doctor or 144 now", medical review MUST 2).
  if (tier === 'talk-now') return selfHarmLead(true);
  return tier === 'today' ? TODAY_MESSAGE : null;
}

/**
 * The banner's second line: "now" for a call-now flag, "today" for
 * doctor-now / same-day flags (was "today" under a "now" headline), none
 * for self-harm alone (the steps say it).
 */
export function urgentWhyLine(ids: readonly string[]): string | null {
  const tier = mostUrgent(ids);
  if (tier === 'now') return 'These can be signs of a problem that needs help now. You are not overreacting by calling.';
  if (tier === 'talk-now') return null;
  return 'These can be signs of a problem that needs to be seen today. You are not overreacting by calling.';
}

/** How soon a red flag needs help; unknown ids count as 'now'. */
export function redFlagWhen(id: string): RedFlagWhen {
  return RED_FLAGS.find(f => f.id === id)?.when ?? 'now';
}

/** The most urgent tier among the ticked flags (null when none). */
export function mostUrgent(ids: readonly string[]): RedFlagWhen | null {
  const tiers = ids.map(redFlagWhen);
  return tiers.includes('now') ? 'now' : tiers.includes('doctor-now') ? 'doctor-now' : tiers.includes('talk-now') ? 'talk-now' : tiers.length ? 'today' : null;
}

export interface CheckinEntry {
  /** Week after birth, 1-based (days 0-6 = week 1). */
  week: number;
  /** Local date the check was saved, yyyy-mm-dd. */
  date: string;
  answers: Partial<Record<CheckItemId, string>>;
  redFlags: RedFlagId[];
}

const ITEM_BY_ID = new Map(CHECK_ITEMS.map(i => [i.id, i]));
const FLAG_IDS = new Set(RED_FLAGS.map(f => f.id));

const DAY_MS = 86_400_000;

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Week after birth, 1-based; null when the birth is in the future or unknown. */
export function weekPostpartum(birthDate: Date | null, now: Date = new Date()): number | null {
  if (!birthDate || Number.isNaN(birthDate.getTime())) return null;
  const days = Math.round((startOfLocalDay(now) - startOfLocalDay(birthDate)) / DAY_MS);
  if (days < 0) return null;
  return Math.floor(days / 7) + 1;
}

/**
 * Whole calendar days since the birth in her own time zone (birth day = 0),
 * from a stored 'YYYY-MM-DD' (or an ISO timestamp, read by its date part).
 * null when unknown, unreadable or in the future. Read as local midnight:
 * new Date('YYYY-MM-DD') is UTC midnight, an hour into the day in Zurich
 * and the evening before in New York, which moved the week a day early or late.
 */
export function daysSinceBirth(raw: string | null | undefined, now: Date = new Date()): number | null {
  const m = typeof raw === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(raw) : null;
  if (!m) return null;
  const birth = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(birth.getTime())) return null;
  const days = Math.round((startOfLocalDay(now) - birth.getTime()) / DAY_MS);
  return days < 0 ? null : days;
}

export function inCheckinWindow(birthDate: Date | null, now: Date = new Date()): boolean {
  const w = weekPostpartum(birthDate, now);
  return w !== null && w <= CHECKIN_WEEKS;
}

export function optionFor(item: CheckItemId, optionId: string | undefined): CheckOption | null {
  if (!optionId) return null;
  return ITEM_BY_ID.get(item)?.options.find(o => o.id === optionId) ?? null;
}

/** Answer choices that are themselves red flags. */
const ANSWER_FLAGS: Array<{ item: CheckItemId; option: string; flag: RedFlagId }> = [
  { item: 'bleeding', option: 'heavy', flag: 'heavy-bleeding' },
  { item: 'mood', option: 'self-harm', flag: 'self-harm' },
  { item: 'pain', option: 'worse', flag: 'pain-worse' },
];

export interface Assessment {
  level: 'urgent' | 'talk' | 'watch' | 'ok';
  /** Red flags from the checklist and from answers, deduplicated, in RED_FLAGS order. */
  urgent: RedFlagId[];
  /** Items to raise with the Hebamme or doctor in the next day or two. */
  talk: CheckItemId[];
  /** Items to keep an eye on. */
  watch: CheckItemId[];
  /** True when the mood answer suggests taking the full EPDS check. */
  suggestEpds: boolean;
  selfHarm: boolean;
}

export function assessCheckin(entry: Pick<CheckinEntry, 'answers' | 'redFlags'>): Assessment {
  const flags = new Set<RedFlagId>(entry.redFlags.filter(f => FLAG_IDS.has(f)));
  for (const a of ANSWER_FLAGS) if (entry.answers[a.item] === a.option) flags.add(a.flag);
  const talk: CheckItemId[] = [];
  const watch: CheckItemId[] = [];
  for (const item of CHECK_ITEMS) {
    const s = optionFor(item.id, entry.answers[item.id])?.score;
    if (s === 2) talk.push(item.id);
    else if (s === 1) watch.push(item.id);
  }
  const urgent = RED_FLAGS.map(f => f.id).filter(id => flags.has(id));
  const moodScore = optionFor('mood', entry.answers.mood)?.score ?? 0;
  const level = urgent.length ? 'urgent' : talk.length ? 'talk' : watch.length ? 'watch' : 'ok';
  return { level, urgent, talk, watch, suggestEpds: moodScore >= 1, selfHarm: flags.has('self-harm') };
}

export function isComplete(answers: CheckinEntry['answers']): boolean {
  return CHECK_ITEMS.every(i => !!optionFor(i.id, answers[i.id]));
}

/** Reads the stored list; drops malformed rows; sorted by week, one per week (latest wins). */
export function parseCheckins(raw: unknown): CheckinEntry[] {
  let v: unknown = raw;
  if (typeof v === 'string') {
    try { v = JSON.parse(v); } catch { return []; }
  }
  if (!Array.isArray(v)) return [];
  const byWeek = new Map<number, CheckinEntry>();
  for (const r of v) {
    if (!r || typeof r !== 'object') continue;
    const row = r as Record<string, unknown>;
    const week = row.week;
    if (typeof week !== 'number' || !Number.isInteger(week) || week < 1 || week > 52) continue;
    const date = typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : '';
    if (!date) continue;
    const answers: CheckinEntry['answers'] = {};
    const rawAnswers = row.answers && typeof row.answers === 'object' ? row.answers as Record<string, unknown> : {};
    for (const item of CHECK_ITEMS) {
      const a = rawAnswers[item.id];
      if (typeof a === 'string' && optionFor(item.id, a)) answers[item.id] = a;
    }
    const redFlags = Array.isArray(row.redFlags)
      ? RED_FLAGS.map(f => f.id).filter(id => (row.redFlags as unknown[]).includes(id))
      : [];
    byWeek.set(week, { week, date, answers, redFlags });
  }
  return [...byWeek.values()].sort((a, b) => a.week - b.week);
}

/** Adds or replaces the entry for its week. */
export function upsertCheckin(list: CheckinEntry[], entry: CheckinEntry): CheckinEntry[] {
  return [...list.filter(e => e.week !== entry.week), entry].sort((a, b) => a.week - b.week);
}

export function entryForWeek(list: CheckinEntry[], week: number | null): CheckinEntry | null {
  if (week === null) return null;
  return list.find(e => e.week === week) ?? null;
}

export interface TrendPoint {
  week: number;
  score: Score | null;
}

export interface ItemTrend {
  item: CheckItemId;
  title: string;
  points: TrendPoint[];
  direction: 'better' | 'worse' | 'same' | null;
}

/**
 * Per item, the score for every week from 1 to the last week with a
 * check (null where she skipped a week), plus the direction between the
 * last two answered weeks.
 */
export function recoveryTrend(list: CheckinEntry[]): ItemTrend[] {
  const lastWeek = list.reduce((m, e) => Math.max(m, e.week), 0);
  return CHECK_ITEMS.map(item => {
    const points: TrendPoint[] = [];
    for (let w = 1; w <= lastWeek; w++) {
      const e = list.find(x => x.week === w);
      const opt = e ? optionFor(item.id, e.answers[item.id]) : null;
      points.push({ week: w, score: opt ? opt.score : null });
    }
    const answered = points.filter(p => p.score !== null) as Array<{ week: number; score: Score }>;
    let direction: ItemTrend['direction'] = null;
    if (answered.length >= 2) {
      const [prev, last] = answered.slice(-2);
      direction = last.score < prev.score ? 'better' : last.score > prev.score ? 'worse' : 'same';
    }
    return { item: item.id, title: item.title, points, direction };
  });
}

export function checkItemTitle(id: CheckItemId): string {
  return ITEM_BY_ID.get(id)?.title ?? id;
}

export function redFlagLabel(id: RedFlagId): string {
  return RED_FLAGS.find(f => f.id === id)?.label ?? id;
}
