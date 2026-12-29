import type { LifeStage } from '@/components/dashboard/DashboardHeader';
import { POSTNATAL_LABEL, moodCheckEveryDays, moodCheckWindowOver } from './postnatalCheck';
import { mostUrgent } from './postpartumRecovery';
import { formatPracticeTime, practiceDaysBetween, wallParts } from './practiceTime';
import { viewerOutsidePracticeTz } from './timeSlots';
import { swissSuffix } from './booking';
import { HOME_ROW } from './helpNumbers';

// Home's three answers to "what do I do now?", as pure functions so they
// can be unit-tested without a browser or database:
//   rankedTodayItems()  — every "Today" row, ranked (Home shows the first
//                         MAX_TODAY and a "N more" link for the rest)
//   todayItems()        — the first MAX_TODAY of those
//   primaryActionFor()  — the single filled button for the stage
//   moreFor()           — the "More for <stage>" links (max 4)
//
// A target is either a route ('/path' or '/path#anchor') or one of the Log
// sheet targets ('sheet:log' opens today's log, 'sheet:medicines' opens the
// sheet on the medicine ticks).


/** Home row after a 144 sign was logged in the two-week wait (review 2026-12-22, MUST 1). */
export const IVF_EMERGENCY_ROW = HOME_ROW.ivfEmergency;

export type Target = string;

export const STAGE_PAGE = '/dashboard/stage';
export const RECORDS = '/dashboard/medical-history';
/** Records opened on its "My charts" segment (cycle, ovulation, sleep charts). */
export const RECORDS_CHARTS = `${RECORDS}?tab=charts`;
export const VISITS = '/dashboard/appointments';
export const ME = '/dashboard/settings';
/** The baby tracker opened on its Vaccines tab. */
export const BABY_VACCINES = '/dashboard/baby?tab=vax';

export interface TodayItem {
  id: string;
  label: string; // one line, ≤ 60 characters
  target: Target;
  /** Optional quiet second line under the label (neutral, no medical wording). */
  note?: string;
}

/** Mood-check row's note when the birth date is unknown (decision 2026-12-22). */
export const MOOD_BIRTH_DATE_NOTE = "Add your baby's birth date for better timing";

export interface TodaySignals {
  now?: Date;
  /**
   * Latest reading per test marked critical by the lab (labFlags 'urgent'),
   * by test name. Always first on the list.
   */
  urgentResults?: string[];
  /** IVF: a warning sign (OHSS / heavy bleeding) logged in the two-week-wait log in the last 2 days. */
  ivfWarningSign?: boolean;
  /** IVF: which kind the latest warning sign was (a 144 sign gets the 144 row). */
  ivfWarningKind?: 'emergency' | 'clinic' | null;
  /** Postpartum: red flags ticked in a recovery check-in saved today or yesterday (lib/postpartumRecovery.ts). */
  recoveryRedFlags?: string[];
  /** Start time of a (not yet finished) visit today. */
  appointmentToday?: Date | null;
  /** Doctor notes written in the last 14 days. */
  newDoctorNotes?: number;
  /** Results to talk to the doctor about: latest reading per test, outside the range (labFlags). */
  flaggedResults?: number;
  /** Days until the next predicted period; negative = late. Cycle stages only. */
  periodDaysUntil?: number | null;
  /**
   * Settings -> Reminders -> "Period notes in the app" (cycleReminders).
   * false hides the "Period likely ..." and "Period N days late?" rows; the
   * PMS heads-up stays. Omitted = on.
   */
  periodReminders?: boolean;
  /** Start of the next upcoming visit (after today, in Swiss time). */
  nextVisit?: Date | null;
  /**
   * Her own questions waiting for that visit (lib/visitQuestions.ts
   * questionsToBringCount): the visit rows add ": N questions to bring".
   * Omitted / 0 = the row reads as before.
   */
  appointmentTodayQuestions?: number;
  nextVisitQuestions?: number;
  /**
   * The phone's clock differs from Swiss time: visit rows get
   * " (Swiss time)". Omitted = read from this device (as on Visits).
   */
  visitOutside?: boolean;
  /** Medicines whose reminder time has passed today without a "Taken" tick (time = HH:MM). */
  medicinesDue?: Array<{ name: string; time: string }>;
  /** Medicines whose course or pack ends within a few days (lib/medicineSupply.ts), soonest first. */
  medicinesRunningOut?: Array<{ name: string; label: string }>;
  /**
   * Contraceptive pill ticks (contraception + daily pill only). reminderTime
   * is the HH:MM she set on the contraception card; takenYesterday is null
   * when she isn't ticking regularly (no nag for people who never tick);
   * packDay 22–28 is the pill-free week of a 21/7 pack, as the card assumes;
   * lastHormoneDay (lib/pillLog.ts lastHormonePillDay, from her saved pill
   * type; 21 when missing) moves it: 24/4 packs -> days 25–28, no break -> none.
   */
  pill?: { reminderTime: string; takenToday: boolean; takenYesterday: boolean | null; packDay?: number | null; lastHormoneDay?: number } | null;
  /**
   * Trying to conceive: today's ovulation test (in the fertile window,
   * for someone who tests) and today's temperature (for someone who
   * charts it) not logged yet (lib/ttc.ts ttcTodayTasks).
   */
  ttc?: { opkDue: boolean; opkLate?: boolean; bbtDue: boolean } | null;
  /**
   * Contraception, methods other than the pill: change / check /
   * replacement rows from the dates she entered (lib/contraceptionSchedule.ts).
   * urgent rows rank with the stage tasks, the rest as heads-ups.
   */
  contraceptionDue?: Array<{ id: string; label: string; urgent: boolean; overdue?: boolean }>;
  /**
   * Contraception: no method chosen yet (a brand-new account). No Today
   * row: the hero already says "Choose your method".
   */
  methodMissing?: boolean;
  /**
   * IVF: the clinic dates she set for today (daysUntil 0) and tomorrow (1)
   * (lib/ivfJourney.ts ivfTodayDates); time = the trigger shot's HH:MM.
   */
  ivfDates?: Array<{ key: string; label: string; daysUntil: number; time?: string | null }>;
  /** IVF: no clinic date and no phase yet. No Today row: the hero already says "Add your clinic's dates". */
  ivfSetupNeeded?: boolean;
  /**
   * Menopause / post-menopause: screenings she logged before that are due
   * again (overdue, or due within 30 days), overdue first (lib/screenings.ts).
   */
  screeningsDue?: Array<{ name: string; overdue: boolean; nextDue: Date }>;
  /** Before menopause: cervical screening due within 30 days or overdue (lib/cervicalScreening.ts). */
  cervicalDue?: { label: string; overdue: boolean } | null;
  /** The optional monthly breast-awareness reminder is due (lib/breastAwareness.ts). */
  breastCheck?: boolean;
  /** Pregnancy vaccines in their window and not marked received / "not now". */
  vaccinesDue?: string[];
  /** Date of the last EPDS mood check; null = never taken; undefined = not known yet. */
  lastMoodCheck?: Date | null;
  /**
   * Postpartum: the birth date (null = none on file; undefined, with
   * postpartumWeeks undefined too = the read has not answered: no mood row). The mood check
   * counts only EPDS checks taken after it; the first prompt comes 14 days
   * after the birth (decision 2026-12-22; the 14 days are the app's own
   * cadence, NICE CG192 covers the year after the birth but names no interval).
   */
  postpartumBirth?: Date | null;
  /** Postpartum: whole weeks since the birth; null/undefined = birth date unknown. */
  postpartumWeeks?: number | null;
  /** Postpartum: weeks 5-8 after the birth with no visit logged since (lib/postnatalCheck.ts). */
  postnatalCheckDue?: boolean;
  /** Postpartum: babies at a common vaccination age with nothing logged around it. */
  babyVaccines?: Array<{ name: string; age: string }>;
  /**
   * Last day a mood was ticked in the daily log; null = none in the last
   * weeks; undefined = not known yet. Drives the gentle weekly mood row for
   * the stages without the EPDS check.
   */
  lastMoodLog?: Date | null;
  /**
   * Whether the reads behind these rows have answered (useTodaySignals):
   * 'loading' before they all have, 'failed' when one of them failed.
   * Omitted = 'ready'. Never a row itself: TodayList uses it so an empty
   * list is not read as "Nothing needs you today" (todayListNote).
   */
  loadState?: 'loading' | 'ready' | 'failed';
  /** Getting-started progress; omitted or done === total hides the row. */
  setup?: { done: number; total: number; nameMissing?: boolean; nextTarget?: Target } | null;
}

export const MAX_TODAY = 3;
export const MAX_MORE = 4;
const DAY = 86_400_000;
export const MAX_LATE_DAYS = 14;
/** PMSForecastCard's window: the 5 days before the predicted period. */
export const PMS_WINDOW_DAYS = 5;
/** The EPDS card asks to "check in again in 2 weeks". */
export const MOOD_CHECK_EVERY_DAYS = 14;
const MOOD_STAGES: readonly string[] = ['pregnancy', 'postpartum'];
/** The other stages get a gentle weekly mood prompt (daily log mood ticks). */
export const MOOD_LOG_EVERY_DAYS = 7;
const MONDAY = 1;

const minutesOf = (hhmmStr: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmmStr);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** Trim to one row of at most 60 characters. */
const fit = (label: string) => (label.length <= 60 ? label : `${label.slice(0, 59).trimEnd()}…`);

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);

/** "today", "tomorrow" or the weekday name (callers stay within a week). */
function dayName(now: Date, d: Date): string {
  const n = daysBetween(now, d);
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  return WEEKDAY[d.getDay()];
}
/**
 * A visit's day and time, as on Visits: the Swiss day ("today",
 * "tomorrow", "on Thursday", "next Monday") and the Swiss time, with
 * " (Swiss time)" when the phone's clock is elsewhere.
 */
function visitWhen(now: Date, d: Date, outside: boolean): string {
  const n = practiceDaysBetween(now, d);
  // Still running from a visit that began before midnight (Swiss day):
  // "today at 23:45" would be wrong after midnight.
  if (n < 0) return `now, started at ${formatPracticeTime(d)}${swissSuffix(outside)}`;
  const name = WEEKDAY[wallParts(d).dow];
  // 7 days ahead is today's weekday again: "on Monday" on a Monday reads as today.
  const day = n <= 0 ? 'today' : n === 1 ? 'tomorrow' : n >= 7 ? `next ${name}` : `on ${name}`;
  return `${day} at ${formatPracticeTime(d)}${swissSuffix(outside)}`;
}

/**
 * "Visit today at 14:30", with ": 3 questions to bring" when she has
 * questions waiting for it; shortened to ": 3 questions" and then left
 * off rather than cut, so the row stays one line (60 characters).
 */
export function visitLabel(when: string, questions = 0): string {
  const base = `Visit ${when}`;
  if (!(questions > 0)) return base;
  const n = `${questions} question${questions === 1 ? '' : 's'}`;
  for (const label of [`${base}: ${n} to bring`, `${base}: ${n}`]) {
    if (label.length <= 60) return label;
  }
  return base;
}

const CYCLE_STAGES: readonly string[] = ['menstrual-cycle', 'conception'];

/**
 * Rank groups, in order. Within a group rows keep the order they are
 * added below.
 *   URGENT   — act now: a result the lab marked critical, a warning sign
 *              she logged (IVF, after the birth), an overdue injection
 *   ACT      — today: a visit today, the doctor's new note, results to talk
 *              about, the stage tasks due now
 *   HEADS_UP — time-bound, later: PMS soon, tomorrow's clinic date, a
 *              medicine running out, a visit this week
 *   NUDGE    — whenever: mood checks, unfinished setup
 */
export const TIER = { URGENT: 0, ACT: 1, HEADS_UP: 2, NUDGE: 3 } as const;
type Tier = (typeof TIER)[keyof typeof TIER];

/**
 * "Heavy bleeding logged" when that is one of them; any other red flag is
 * "A warning sign". Possible psychosis: "call your doctor now"; only same-day flags (mastitis, estrangement): "today".
 */
function redFlagLabel(flags: string[]): string {
  // Chest pain / sudden breathing trouble: 144, as on the card and in
  // every other stage (cross-stage QA 2026-12-22).
  if (flags.includes('chest')) return HOME_ROW.postpartumChest;
  if (flags.includes('heavy-bleeding')) return HOME_ROW.postpartumHeavyBleeding;
  const tier = mostUrgent(flags);
  if (tier === 'doctor-now') return HOME_ROW.postpartumDoctorNow;
  if (tier === 'talk-now') return HOME_ROW.postpartumSelfHarm;
  return tier === 'today' ? HOME_ROW.postpartumToday : HOME_ROW.postpartumNow;
}

/** Urgent rows that send her to 144 or 143 now: first in the urgent group. */
const EMERGENCY_LINE_ROWS: readonly string[] = [
  IVF_EMERGENCY_ROW, HOME_ROW.postpartumChest, HOME_ROW.postpartumHeavyBleeding, HOME_ROW.postpartumNow, HOME_ROW.postpartumSelfHarm,
];

export function todayItems(mode: LifeStage, s: TodaySignals): TodayItem[] {
  return rankedTodayItems(mode, s).slice(0, MAX_TODAY);
}

export function rankedTodayItems(mode: LifeStage, s: TodaySignals): TodayItem[] {
  const now = s.now ?? new Date();
  const visitOutside = s.visitOutside ?? viewerOutsidePracticeTz(now);
  const ranked: Array<TodayItem & { tier: Tier }> = [];
  // The group of the rows added next (see TIER).
  let tier: Tier = TIER.ACT;
  const items = { push: (i: TodayItem) => { ranked.push({ ...i, tier }); } };

  // 0. Urgent: always first, whatever else is due. Inside the group
  // (decision 2026-12-22): a 144 / 143 row, then the other "call now /
  // today" warning-sign rows, then a critical lab result, then an overdue
  // contraception date.
  tier = TIER.URGENT;
  const urgentResults = s.urgentResults ?? [];
  const ivfWarning: TodayItem | null = mode === 'ivf' && s.ivfWarningSign ? {
    id: 'ivf-warning',
    label: s.ivfWarningKind === 'emergency' ? IVF_EMERGENCY_ROW : 'You logged a warning sign: call your clinic now',
    target: `${STAGE_PAGE}#ivf-tww`,
  } : null;
  const redFlags = mode === 'postpartum' ? s.recoveryRedFlags ?? [] : [];
  const redFlag: TodayItem | null = redFlags.length > 0
    ? { id: 'recovery-red-flag', label: redFlagLabel(redFlags), target: `${STAGE_PAGE}#recovery` }
    : null;
  const callsEmergencyLine = (i: TodayItem | null) => !!i && EMERGENCY_LINE_ROWS.includes(i.label);
  for (const row of [ivfWarning, redFlag]) if (row && callsEmergencyLine(row)) items.push(row);
  for (const row of [ivfWarning, redFlag]) if (row && !callsEmergencyLine(row)) items.push(row);
  if (urgentResults.length === 1) {
    items.push({ id: 'urgent-result', label: fit(`${urgentResults[0]} marked urgent by the lab: call your doctor`), target: RECORDS });
  } else if (urgentResults.length > 1) {
    items.push({ id: 'urgent-result', label: `${urgentResults.length} results marked urgent: call your doctor`, target: RECORDS });
  }
  const methodRows = mode === 'contraception' ? s.contraceptionDue ?? [] : [];
  for (const r of methodRows.filter(r => r.overdue)) items.push({ id: r.id, label: fit(r.label), target: `${STAGE_PAGE}#contraception` });
  tier = TIER.ACT;

  // 1. A visit today
  if (s.appointmentToday) {
    items.push({ id: 'visit-today', label: visitLabel(visitWhen(now, s.appointmentToday, visitOutside), s.appointmentTodayQuestions), target: VISITS });
  }
  // 2. A new note from the doctor
  if ((s.newDoctorNotes ?? 0) > 0) {
    const n = s.newDoctorNotes!;
    items.push({ id: 'doctor-note', label: n === 1 ? 'New note from your doctor' : `${n} new notes from your doctor`, target: VISITS });
  }
  // 3. Results to talk about (the same count as Records). Skipped when
  // every one of them already has its own urgent row above.
  if ((s.flaggedResults ?? 0) > urgentResults.length) {
    const n = s.flaggedResults!;
    items.push({ id: 'flagged-results', label: n === 1 ? '1 result to talk to your doctor about' : `${n} results to talk to your doctor about`, target: RECORDS });
  }
  // 4. A due stage task: missed pill, medicine due, vaccination due,
  //    ovulation test / temperature to log (trying to conceive), 6-week
//    postnatal check, baby vaccination age, mood check due, period due in
//    the next 2 days or late.
  const pill = s.pill;
  const lastHormoneDay = pill?.lastHormoneDay ?? 21;
  // In the pill-free days there is no pill today; but on the first of them
  // yesterday was the last active pill, and a miss in the last active week
  // changes the advice (FSRH: skip the break), so "Missed it?" still asks
  // (review 2026-12-22).
  const inBreak = !!pill && pill.packDay != null && pill.packDay > lastHormoneDay;
  const firstBreakDay = !!pill && pill.packDay != null && pill.packDay === lastHormoneDay + 1;
  if (mode === 'contraception' && pill && (!inBreak || firstBreakDay)) {
    const due = minutesOf(pill.reminderTime);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (!inBreak && !pill.takenToday && due != null && nowMin >= due) {
      items.push({ id: 'pill-missed', label: `Today's pill not ticked yet (due ${pill.reminderTime})`, target: `${STAGE_PAGE}#contraception` });
    } else if (pill.takenYesterday === false && !(pill.packDay != null && pill.packDay === 1 && lastHormoneDay < 28)) {
      items.push({ id: 'pill-missed', label: "Yesterday's pill not ticked. Missed it?", target: `${STAGE_PAGE}#contraception` });
    }
  }
  // Trying to conceive: one row for what is still to log today.
  const ttc = mode === 'conception' ? s.ttc : null;
  if (ttc && (ttc.opkDue || ttc.bbtDue)) {
    const label = ttc.opkDue && ttc.bbtDue ? "Today's ovulation test and temperature not logged yet"
      : ttc.opkDue && ttc.opkLate ? "No positive ovulation test yet: log today's test"
      : ttc.opkDue ? "Fertile window: today's ovulation test not logged yet"
      : "Today's temperature not logged yet";
    items.push({ id: 'ttc-log', label, target: `${STAGE_PAGE}#ovulation-tests` });
  }
  const method = methodRows.filter(r => !r.overdue);
  for (const r of method.filter(r => r.urgent)) items.push({ id: r.id, label: fit(r.label), target: `${STAGE_PAGE}#contraception` });
  const ivfTarget = (key: string) => `${STAGE_PAGE}#${key === 'trigger' ? 'ivf-trigger' : 'ivf-tracker'}`;
  const ivfLabel = (d: { label: string; daysUntil: number; time?: string | null }) =>
    fit(`${d.label} ${d.daysUntil === 0 ? 'today' : 'tomorrow'}${d.time ? ` at ${d.time}` : ''}`);
  const ivfDates = mode === 'ivf' ? s.ivfDates ?? [] : [];
  for (const d of ivfDates.filter(d => d.daysUntil === 0)) items.push({ id: `ivf-${d.key}`, label: ivfLabel(d), target: ivfTarget(d.key) });
  // A brand-new account's first data (the method / the clinic's dates) has
  // no row here: the hero above says it already, with its own link.
  const meds = s.medicinesDue ?? [];
  if (meds.length === 1) {
    items.push({ id: 'medicine-due', label: fit(`${meds[0].name} due (${meds[0].time})`), target: 'sheet:medicines' });
  } else if (meds.length > 1) {
    items.push({ id: 'medicine-due', label: `${meds.length} medicines due`, target: 'sheet:medicines' });
  }
  const vax = mode === 'pregnancy' ? s.vaccinesDue ?? [] : [];
  if (vax.length > 0) {
    items.push({
      id: 'vaccination-due',
      label: fit(vax.length === 1 ? `${vax[0]} vaccination due` : `${vax.length} vaccinations due: ${vax.join(', ')}`),
      target: `${STAGE_PAGE}#vaccinations`,
    });
  }
  if (mode === 'postpartum' && s.postnatalCheckDue) {
    items.push({ id: 'postnatal-check', label: POSTNATAL_LABEL, target: `${STAGE_PAGE}#recovery` });
  }
  const babies = mode === 'postpartum' ? s.babyVaccines ?? [] : [];
  if (babies.length === 1) {
    items.push({ id: 'baby-vaccination', label: fit(`${babies[0].name} is ${babies[0].age}: check the vaccine booklet`), target: BABY_VACCINES });
  } else if (babies.length > 1) {
    items.push({ id: 'baby-vaccination', label: 'Vaccination age: check the babies\' booklets', target: BABY_VACCINES });
  }
  const pd = s.periodDaysUntil;
  if (CYCLE_STAGES.includes(mode) && pd != null && s.periodReminders !== false) {
    // Late by up to two weeks; beyond that the log is likely just stale.
    if (pd < 0 && pd >= -MAX_LATE_DAYS) {
      const late = -pd;
      items.push({ id: 'period-late', label: `Period ${late} day${late === 1 ? '' : 's'} late? Log it if it started`, target: 'sheet:log' });
    } else if (pd >= 0 && pd <= 2) {
      const when = pd === 0 ? 'today' : pd === 1 ? 'tomorrow' : 'in 2 days';
      items.push({ id: 'period-soon', label: `Period likely ${when}`, target: 'sheet:log' });
    }
  }
  // 5. Time-limited heads-ups: PMS in the next few days, a medicine running
  // out (course / pack ends within 3 days), a visit within 7 days, a
  // screening due again
  // Same window as the PMS card on the stage page: the 5 days before the period.
  tier = TIER.HEADS_UP;
  if (mode === 'menstrual-cycle' && pd != null && pd >= 3 && pd <= 7) {
    const label = pd > PMS_WINDOW_DAYS
      ? `PMS likely from ${dayName(now, new Date(now.getFullYear(), now.getMonth(), now.getDate() + pd - PMS_WINDOW_DAYS))}`
      : `PMS days: period in ${pd} days`;
    items.push({ id: 'pms-soon', label, target: `${STAGE_PAGE}#pms` });
  }
  for (const d of ivfDates.filter(d => d.daysUntil === 1)) items.push({ id: `ivf-${d.key}`, label: ivfLabel(d), target: ivfTarget(d.key) });
  for (const r of method.filter(r => !r.urgent)) items.push({ id: r.id, label: fit(r.label), target: `${STAGE_PAGE}#contraception` });
  const out = s.medicinesRunningOut ?? [];
  if (out.length === 1) {
    items.push({ id: 'medicine-supply', label: fit(out[0].label), target: `${STAGE_PAGE}#medicines` });
  } else if (out.length > 1) {
    items.push({ id: 'medicine-supply', label: `${out.length} medicines run out in the next few days`, target: `${STAGE_PAGE}#medicines` });
  }
  if (s.nextVisit) {
    const n = practiceDaysBetween(now, s.nextVisit);
    if (n >= 1 && n <= 7) {
      items.push({ id: 'visit-soon', label: visitLabel(visitWhen(now, s.nextVisit, visitOutside), s.nextVisitQuestions), target: VISITS });
    }
  }
  // A screening she logged before is due again (menopause stages only, where the card lives).
  const screens = mode === 'menopause' || mode === 'post-menopause' ? s.screeningsDue ?? [] : [];
  if (screens.length === 1) {
    const sc = screens[0];
    const when = sc.overdue ? 'is due again' : daysBetween(now, sc.nextDue) <= 0 ? 'is due today' : `is due on ${sc.nextDue.getDate()} ${MONTH[sc.nextDue.getMonth()]}`;
    items.push({ id: 'screening-due', label: fit(`${sc.name} ${when}: time to book`), target: `${STAGE_PAGE}#screening` });
  } else if (screens.length > 1) {
    items.push({ id: 'screening-due', label: fit(`${screens.length} screenings due: ${screens.map(x => x.name).join(', ')}`), target: `${STAGE_PAGE}#screening` });
  }
  // Cervical screening due again (stages before menopause; the card decides the stages).
  if (s.cervicalDue) {
    items.push({ id: 'cervical-due', label: fit(s.cervicalDue.label), target: `${STAGE_PAGE}#cervical-screening` });
  }
  // 5b. Nudges. The 2-weekly EPDS mood check (pregnancy, after the birth).
  tier = TIER.NUDGE;
  // After the birth it stops after week 52 (12 months, NICE CG192), as the
  // stage page's mood card.
  const moodOver = mode === 'postpartum' && moodCheckWindowOver(s.postpartumWeeks);
  const birth = mode === 'postpartum' ? s.postpartumBirth ?? null : null;
  // Postpartum with no birth date (the read answered: none on file): a
  // check on file may be a pregnancy one, so none counts; the prompt shows
  // with a note asking for the date, also after a check (a nudge to add it).
  // Birth read not answered yet (loading / failed, both undefined): no row.
  const birthPending = mode === 'postpartum' && s.postpartumBirth === undefined && s.postpartumWeeks === undefined;
  const birthUnknown = mode === 'postpartum' && !birthPending && !birth && s.postpartumWeeks == null;
  if (MOOD_STAGES.includes(mode) && s.lastMoodCheck !== undefined && !moodOver && !birthPending) {
    // After the birth only a check taken since the birth counts; before the
    // first one, the prompt waits until 14 days after the birth.
    const last = birthUnknown || (birth && s.lastMoodCheck && startOfDay(s.lastMoodCheck) < startOfDay(birth)) ? null : s.lastMoodCheck;
    if (last === null && birth && daysBetween(birth, now) < MOOD_CHECK_EVERY_DAYS) {
      // Too early after the birth: no prompt yet.
    } else if (last === null) {
      items.push({
        id: 'mood-check', label: 'Take the 2-minute mood check', target: `${STAGE_PAGE}#mood-check`,
        ...(birthUnknown ? { note: MOOD_BIRTH_DATE_NOTE } : {}),
      });
    } else {
      // After the birth: monthly from week 13, as the stage page's mood card.
      const every = mode === 'postpartum' ? moodCheckEveryDays(s.postpartumWeeks) : MOOD_CHECK_EVERY_DAYS;
      if (daysBetween(last, now) >= every) {
        items.push({ id: 'mood-check', label: every === 30 ? 'Mood check due (monthly)' : 'Mood check due (every 2 weeks)', target: `${STAGE_PAGE}#mood-check` });
      }
    }
  }
  // Gentle weekly mood prompt for the stages without the EPDS check: a
  // week since she last ticked a mood; someone who never ticks one sees
  // it on Mondays only, so it stays weekly rather than daily.
  if (!MOOD_STAGES.includes(mode) && s.lastMoodLog !== undefined) {
    const last = s.lastMoodLog;
    const due = last === null ? now.getDay() === MONDAY : daysBetween(last, now) >= MOOD_LOG_EVERY_DAYS;
    if (due) items.push({ id: 'mood-weekly', label: 'How has your mood been this week?', target: 'sheet:log' });
  }
  // Optional monthly breast-awareness reminder (she switched it on).
  if (s.breastCheck) {
    items.push({ id: 'breast-check', label: "Monthly breast check: know what's normal for you", target: `${STAGE_PAGE}#breast-awareness` });
  }
  // 6. Unfinished setup, as one row
  if (s.setup && s.setup.done < s.setup.total) {
    items.push(
      s.setup.nameMissing
        ? { id: 'setup', label: 'Add your name', target: `${ME}#profile` }
        : { id: 'setup', label: `Finish setting up (${s.setup.done} of ${s.setup.total} done)`, target: s.setup.nextTarget ?? RECORDS },
    );
  }

  // Stable sort: by group, then the order added.
  return ranked
    .map((r, i) => ({ r, i }))
    .sort((a, b) => a.r.tier - b.r.tier || a.i - b.i)
    .map(({ r }) => ({ id: r.id, label: r.label, target: r.target, ...(r.note ? { note: r.note } : {}) }));
}

export const NOTHING_TODAY = 'Nothing needs you today';
export const TODAY_CHECKING = "Checking what's due today…";
export const TODAY_LOAD_FAILED = "We couldn't check what's due today just now. We'll try again in a few minutes.";
export const TODAY_PARTLY_LOADED = "Some of today's items couldn't be loaded just now.";

/**
 * The line under (or instead of) the Today rows. "Nothing needs you today"
 * only once every read has answered: before that, or when one failed, an
 * empty list says nothing about her day (QA 2026-12-22, Today rows).
 */
export function todayListNote(rowCount: number, loadState: TodaySignals['loadState']): string | null {
  const state = loadState ?? 'ready';
  if (rowCount === 0) return state === 'ready' ? NOTHING_TODAY : state === 'loading' ? TODAY_CHECKING : TODAY_LOAD_FAILED;
  return state === 'failed' ? TODAY_PARTLY_LOADED : null;
}

export interface PrimaryAction {
  label: string;
  target: Target;
}

export function primaryActionFor(
  mode: LifeStage,
  opts: { weeksPregnant?: number | null; dailyPill?: boolean } = {},
): PrimaryAction {
  const log: PrimaryAction = { label: 'Log today', target: 'sheet:log' };
  switch (mode) {
    case 'contraception':
      return opts.dailyPill === false ? log : { label: "Log today's pill", target: `${STAGE_PAGE}#contraception` };
    case 'ivf':
      return { label: 'Log medication', target: 'sheet:medicines' };
    case 'pregnancy': {
      const w = opts.weeksPregnant ?? 0;
      if (w >= 37) return { label: 'Time contractions', target: `${STAGE_PAGE}#contraction-timer` };
      if (w >= 28) return { label: 'Count kicks', target: `${STAGE_PAGE}#kick-counter` };
      return log;
    }
    case 'postpartum':
      return { label: 'Log a feed', target: '/dashboard/baby?tab=feed' };
    case 'menopause':
    case 'post-menopause':
      return { label: 'Log symptoms', target: 'sheet:log' };
    default:
      return log;
  }
}

/**
 * The quiet "Log today" link under the filled button, for the stages
 * whose filled button opens something else (pregnancy from week 28 = kick
 * counter / contraction timer, a daily pill, a baby feed). Every stage
 * thus keeps one tap from Home into today's mood/symptom log. null when
 * the filled button already opens a Log sheet.
 */
export function secondaryActionFor(
  mode: LifeStage,
  opts: { weeksPregnant?: number | null; dailyPill?: boolean } = {},
): PrimaryAction | null {
  return primaryActionFor(mode, opts).target.startsWith('sheet:') ? null : { label: 'Log today', target: 'sheet:log' };
}

export interface MoreRow {
  label: string;
  target: Target;
}

export function moreFor(mode: LifeStage, opts: { weeksPregnant?: number | null } = {}): MoreRow[] {
  const guides: MoreRow = { label: 'Guides', target: `${STAGE_PAGE}#guides` };
  const meds: MoreRow = { label: 'Medicines', target: `${STAGE_PAGE}#medicines` };
  const rows: MoreRow[] = (() => {
    switch (mode) {
      case 'pre-menstrual':
        return [{ label: 'What to expect', target: STAGE_PAGE }, { label: 'Your results', target: RECORDS }, meds];
      case 'menstrual-cycle':
        return [{ label: 'Calendar', target: `${STAGE_PAGE}#cycle-calendar` }, { label: 'Charts & history', target: RECORDS_CHARTS }, guides, meds];
      case 'conception':
        return [{ label: 'Calendar', target: `${STAGE_PAGE}#cycle-calendar` }, { label: 'Ovulation & charts', target: RECORDS_CHARTS }, guides, meds];
      case 'contraception':
        return [{ label: 'Your method', target: `${STAGE_PAGE}#contraception` }, { label: 'Your results', target: RECORDS }, guides, meds];
      case 'ivf':
        return [{ label: 'Your IVF timeline', target: `${STAGE_PAGE}#ivf-tracker` }, { label: 'Your results', target: RECORDS }, guides, meds];
      case 'pregnancy': {
        const late = (opts.weeksPregnant ?? 0) >= 32;
        return [
          { label: 'Weight & blood pressure', target: `${STAGE_PAGE}#weight` },
          { label: 'Vaccinations', target: `${STAGE_PAGE}#vaccinations` },
          late ? { label: 'Labour & birth', target: '/dashboard/birth' } : { label: 'Mood check', target: `${STAGE_PAGE}#mood-check` },
          guides,
        ];
      }
      case 'postpartum':
        // No "Baby tracker" row: the hero's own link already says it.
        return [
          { label: 'Your recovery', target: `${STAGE_PAGE}#recovery` },
          { label: 'Mood check', target: `${STAGE_PAGE}#mood-check` },
          { label: 'Birth details', target: '/dashboard/birth' },
          meds,
        ];
      case 'menopause':
      case 'post-menopause':
        return [
          { label: 'Symptom calendar', target: `${STAGE_PAGE}#symptoms` },
          { label: 'Blood pressure', target: `${STAGE_PAGE}#blood-pressure` },
          guides,
          meds,
        ];
      default:
        return [guides, meds];
    }
  })();
  return rows.slice(0, MAX_MORE);
}
