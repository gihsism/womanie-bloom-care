// Premenstrual symptoms check: the Premenstrual Symptoms Screening Tool
// (PSST; Steiner, Macdougall & Brown, Arch Womens Ment Health 2003,
// PMID 12920618) and a look at her own logged moods across the cycle.
// Pure functions, unit-tested; the card is PmsCheckCard.
//
// The PSST is a screening tool: it says whether her answers match the
// pattern of moderate-to-severe PMS or of PMDD, which is a reason to talk
// to a doctor, not a diagnosis. PMDD is confirmed with daily ratings over
// at least two cycles (DSM-5; the library's prevalence review shows how
// much a provisional screen overestimates it), which is why the card also
// shows what her own mood log says, week before vs week after the period.

export type Level = 0 | 1 | 2 | 3; // not at all, mild, moderate, severe
export const LEVELS: Array<{ value: Level; label: string }> = [
  { value: 0, label: 'Not at all' },
  { value: 1, label: 'Mild' },
  { value: 2, label: 'Moderate' },
  { value: 3, label: 'Severe' },
];

/** The 14 symptom items, in the PSST's order; the first 4 are the core mood items. */
export const SYMPTOMS: Array<{ id: string; text: string }> = [
  { id: 's1', text: 'Anger or irritability' },
  { id: 's2', text: 'Anxiety or tension' },
  { id: 's3', text: 'Tearful, or more sensitive to rejection' },
  { id: 's4', text: 'Low mood or hopelessness' },
  { id: 's5', text: 'Less interest in work' },
  { id: 's6', text: 'Less interest in things at home' },
  { id: 's7', text: 'Less interest in social activities' },
  { id: 's8', text: 'Difficulty concentrating' },
  { id: 's9', text: 'Tiredness or lack of energy' },
  { id: 's10', text: 'Overeating or food cravings' },
  { id: 's11', text: 'Trouble sleeping' },
  { id: 's12', text: 'Sleeping more than usual' },
  { id: 's13', text: 'Feeling overwhelmed or out of control' },
  { id: 's14', text: 'Physical symptoms: tender breasts, headaches, joint or muscle pain, bloating, weight gain' },
];
export const CORE = ['s1', 's2', 's3', 's4'];

/** The 5 "how much did they get in the way" items. */
export const INTERFERENCE: Array<{ id: string; text: string }> = [
  { id: 'i1', text: 'Your work or study (how much you get done)' },
  { id: 'i2', text: 'Your relationships with colleagues or classmates' },
  { id: 'i3', text: 'Your relationships with your family' },
  { id: 'i4', text: 'Your social life' },
  { id: 'i5', text: 'Your responsibilities at home' },
];

export type Answers = Record<string, Level | undefined>;
export type PsstResult = 'pmdd' | 'pms' | 'none';

export function complete(a: Answers): boolean {
  return [...SYMPTOMS, ...INTERFERENCE].every(q => a[q.id] !== undefined);
}

/**
 * The PSST rule (Steiner 2003):
 *   PMDD pattern: one or more of the 4 core items severe, 4 or more of
 *     the 14 items moderate or severe, and one or more interference
 *     items severe.
 *   Moderate-to-severe PMS: one or more core items moderate or severe,
 *     4 or more of the 14 moderate or severe, and one or more
 *     interference items moderate or severe.
 */
export function scorePsst(a: Answers): PsstResult {
  const lvl = (id: string) => a[id] ?? 0;
  const modSevere = SYMPTOMS.filter(q => lvl(q.id) >= 2).length;
  const coreSevere = CORE.some(id => lvl(id) === 3);
  const coreModSevere = CORE.some(id => lvl(id) >= 2);
  const intSevere = INTERFERENCE.some(q => lvl(q.id) === 3);
  const intModSevere = INTERFERENCE.some(q => lvl(q.id) >= 2);
  if (coreSevere && modSevere >= 4 && intSevere) return 'pmdd';
  if (coreModSevere && modSevere >= 4 && intModSevere) return 'pms';
  return 'none';
}

export interface CheckRecord {
  /** YYYY-MM-DD */
  date: string;
  result: PsstResult;
}

/** Stored history (newest last), tolerant of junk. */
export function parseHistory(raw: unknown): CheckRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is CheckRecord =>
      !!r && typeof r === 'object' && typeof (r as CheckRecord).date === 'string'
      && ['pmdd', 'pms', 'none'].includes((r as CheckRecord).result))
    .slice(-12);
}

export const historyKey = (uid: string) => `womanie_pms_check_${uid}`;

// ── Her own mood log across the cycle ───────────────────────────────

/** Moods in the daily log that count as a hard day for this comparison. */
export const LOW_MOODS = ['sad', 'irritable', 'anxious'];
/** The week before a period: the 7 days before the next start. */
const BEFORE_DAYS = 7;
/** The week after: cycle days 4-10, once bleeding has settled (DRSP's comparison window). */
const AFTER_FROM = 3;
const AFTER_TO = 10;
const MIN_LOGGED = 3;

export interface MoodPattern {
  /** Complete cycles with at least 3 logged days in both windows. */
  cycles: number;
  /** Share of logged days with a low mood, in percent. */
  beforePct: number;
  afterPct: number;
  /** Clearly worse before the period: at least 2 cycles, before ≥ 50 % and 30 points above after. */
  premenstrual: boolean;
}

const DAY = 86_400_000;
const dayNum = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
};

export function moodPattern(
  signals: ReadonlyArray<{ signal_date: string; mood: string[] | null }>,
  periodStarts: ReadonlyArray<string>,
): MoodPattern | null {
  const logged = new Map<number, boolean>();
  for (const s of signals) {
    if (!s.mood || s.mood.length === 0) continue;
    logged.set(dayNum(s.signal_date), s.mood.some(m => LOW_MOODS.includes(String(m).toLowerCase())));
  }
  const starts = [...new Set(periodStarts.map(s => s.slice(0, 10)))]
    .filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s))
    .map(dayNum)
    .sort((a, b) => a - b);
  let cycles = 0, bLow = 0, bAll = 0, aLow = 0, aAll = 0;
  for (let i = 0; i + 1 < starts.length; i++) {
    const start = starts[i], next = starts[i + 1];
    const len = next - start;
    if (len < 18 || len > 60) continue;
    const win = (from: number, to: number) => {
      let low = 0, all = 0;
      for (let d = from; d < to; d++) if (logged.has(d)) { all++; if (logged.get(d)) low++; }
      return { low, all };
    };
    const after = win(start + AFTER_FROM, start + AFTER_TO);
    const before = win(next - BEFORE_DAYS, next);
    if (after.all < MIN_LOGGED || before.all < MIN_LOGGED) continue;
    cycles++;
    bLow += before.low; bAll += before.all; aLow += after.low; aAll += after.all;
  }
  if (cycles === 0) return null;
  const beforePct = Math.round((bLow / bAll) * 100);
  const afterPct = Math.round((aLow / aAll) * 100);
  return { cycles, beforePct, afterPct, premenstrual: cycles >= 2 && beforePct >= 50 && beforePct - afterPct >= 30 };
}

/** Neutral questions for "Questions to bring". */
export function pmsQuestions(result: PsstResult, pattern: MoodPattern | null): Array<{ id: string; text: string }> {
  const out: Array<{ id: string; text: string }> = [];
  if (result !== 'none') {
    out.push({
      id: 'pms:screen',
      text: `My answers on a premenstrual symptoms screening (PSST) matched the pattern of ${result === 'pmdd' ? 'PMDD' : 'moderate to severe PMS'}. Could we look into this together?`,
    });
  }
  if (pattern?.premenstrual) {
    out.push({
      id: 'pms:log',
      text: `In my mood log, I had a low, irritable or anxious mood on ${pattern.beforePct}% of days in the week before my period and ${pattern.afterPct}% in the week after, over ${pattern.cycles} cycles. Is that worth tracking more closely?`,
    });
  }
  out.push({ id: 'pms:options', text: 'What can help with premenstrual symptoms, with and without medicines?' });
  return out;
}
