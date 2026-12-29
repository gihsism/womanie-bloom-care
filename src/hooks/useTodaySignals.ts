import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { differenceInWeeks, format, isToday, subDays } from 'date-fns';
import { practiceDaysBetween } from '@/lib/practiceTime';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { useNotificationPrefs } from '@/hooks/useNotificationPrefs';
import { onHealthDataChange } from '@/lib/data-events';
import type { TodaySignals } from '@/lib/todayItems';
import { RECORDS } from '@/lib/todayItems';
import type { PeriodData } from '@/hooks/useStageProfile';
import type { LifeStage } from '@/components/dashboard/DashboardHeader';
import { dueReminders } from '@/lib/medicine';
import { cycleDayOf, takenOnCycleDay } from '@/lib/medicineCycle';
import { supplyReminders, type SupplyMed } from '@/lib/medicineSupply';
import { parsePillStatus, pillPackDay, lastHormonePillDay } from '@/lib/pillLog';
import { PREG_VACCINES_KEY, gestationalWeek, vaccinesDueNow, type VaccineState } from '@/lib/pregnancyVaccines';
import { useAccountDataVersion } from '@/lib/account-data';
import { babyVaccineReminders, type BabyForVaccines } from '@/lib/babyVaccines';
import { postnatalCheckDue, pickBirthDate, POSTNATAL_MILESTONE_ID } from '@/lib/postnatalCheck';
import { currentFlagged, labFlag } from '@/lib/labFlags';
import { contraceptionRows, isMethodId, METHOD_DATES_KEY, parseMethodDates } from '@/lib/contraceptionSchedule';
import { hasAnyDate, ivfTodayDates, localDateTime, parseIvfPlan, recentWarningKind, IVF_PLAN_LOCAL_KEY, WARNING_SIGN_HOURS, type IvfPlan, type SymptomEntry } from '@/lib/ivfJourney';
import { assessCheckin, parseCheckins, RECOVERY_CHECKINS_KEY } from '@/lib/postpartumRecovery';
import { deviceTz } from '@/components/dashboard/ivf/ivfFormat';
import { isVisitAhead } from '@/lib/visitAhead';
import { questionsToBringCount } from '@/lib/visitQuestions';
import { currentFertileWindow, ttcTodayTasks } from '@/lib/ttc';
import { SCREENINGS_KEY, parseScreeningRecords, screeningsDueForHome } from '@/lib/screenings';
import type { SignalLike } from '@/lib/ovulation';

type FlagRow = { id: string; title: string; status: string | null; data_type: string | null; date_recorded: string | null; created_at?: string | null };

/** A result the lab marked critical stays an urgent Home row this many days after its reading date. */
export const URGENT_LAB_DAYS = 30;
const DAY_MS = 86_400_000;

/**
 * The tests whose latest reading the lab marked critical, for the urgent
 * row: only readings within URGENT_LAB_DAYS of their date (date_recorded,
 * else the upload date); a reading with no date at all stays urgent.
 * Older ones are still in the "results to talk to your doctor about"
 * count (decision 2026-12-22, review of the Today rows QA).
 */
export function urgentLabTitles(urgent: ReadonlyArray<{ title: string; at: number | null }>, now: number): string[] {
  return urgent.filter(u => u.at == null || now - u.at <= (URGENT_LAB_DAYS + 1) * DAY_MS).map(u => u.title);
}

const readingTime = (r: FlagRow): number | null => {
  for (const d of [r.date_recorded, r.created_at]) {
    const t = d ? Date.parse(d) : NaN;
    if (Number.isFinite(t)) return t;
  }
  return null;
};

/** fetch() of a JSON endpoint; null when it fails, is not ok, or takes longer than the timeout. */
export async function fetchJsonOrNull(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<unknown> {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => ctrl?.abort(), timeoutMs);
  try {
    const r = await Promise.race([
      fetch(url, ctrl ? { signal: ctrl.signal } : undefined),
      new Promise<null>(resolve => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    if (!r || !r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
export const FETCH_TIMEOUT_MS = 15_000;

// Reads the few facts Home's "Today" list ranks (lib/todayItems.ts):
// visits (today / within a week, with the number of her own "Questions to
// bring" for each, table visit_questions), recent doctor notes, results outside
// the range (latest reading per test), getting-started progress, the next predicted period, and the
// stage tasks: medicines due (medications + today's med_dose ticks), a
// medicine whose course or pack ends within 3 days,
// an unticked contraceptive pill, pregnancy vaccinations in their window
// and the 2-weekly EPDS mood check; postpartum, a baby at a common
// vaccination age (babies + baby_vaccine events); other stages, the last
// mood ticked in the daily log (weekly mood prompt). Contraception, other
// methods: ring / patch change days, injection, IUD check and IUD /
// implant replacement from the dates she entered; no method yet -> the
// choose-a-method row. IVF: her clinic dates today / tomorrow; no date
// and no phase yet (no row: the hero asks). Urgent rows (first on the
// list): results the lab marked critical (latest reading per test); IVF,
// a warning sign logged in the two-week-wait log in the last 48 h;
// postpartum, red flags in a recovery check-in saved today or yesterday.
// Trying to conceive: today's ovulation test (fertile window, someone who
// tests) and temperature (someone who charts) not logged yet. Menopause
// stages: a screening she logged before that is due again.
// Read-only; the same endpoints and tables the old Home cards used
// (the visit banner and list, DoctorNotesCard, useAttentionCount,
// GettingStarted).

const NOTE_WINDOW_MS = 14 * 86_400_000;

type LoadKey = 'core' | 'meds' | 'pill' | 'extras' | 'ivfLog';

/**
 * Home's Today list state from the reads' answers: 'loading' until every
 * read this stage needs has answered once (for this stage), 'failed' when
 * one of them failed (its rows may be missing), else 'ready'.
 */
export function todayLoadState(
  mode: string | null | undefined,
  status: Partial<Record<LoadKey, { mode: string | null; ok: boolean }>>,
): 'loading' | 'ready' | 'failed' {
  const need: Array<[LoadKey, boolean]> = [['core', false], ['meds', false], ['extras', true]];
  if (mode === 'contraception') need.push(['pill', true]);
  if (mode === 'ivf') need.push(['ivfLog', true]);
  let loading = false;
  for (const [key, perStage] of need) {
    const e = status[key];
    if (!e || (perStage && e.mode !== (mode ?? null))) loading = true;
    else if (!e.ok) return 'failed';
  }
  return loading ? 'loading' : 'ready';
}

interface Appt { id?: string | number; scheduled_at: string; status: string | null; duration: number | null }
type QuestionRow = { appointment_id: string; questions: unknown };

// Same per-device "Hide" the old Getting started card offered.
function setupHidden(userId: string): boolean {
  try { return localStorage.getItem(`womanie_getting_started_hidden_${userId}`) === '1'; } catch { return false; }
}

function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Last EPDS date from the mood-check history (newest first); null = never taken. */
export function lastMoodCheckFrom(history: unknown): Date | null {
  if (!Array.isArray(history)) return null;
  const dates = history
    .map(r => (r && typeof r === 'object' ? (r as { date?: unknown }).date : null))
    .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  if (!dates.length) return null;
  const [y, m, d] = dates[dates.length - 1].split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Last local day with a mood ticked in the daily log; null = none in the rows. */
export function lastMoodLogFrom(rows: unknown): Date | null {
  if (!Array.isArray(rows)) return null;
  let best: string | null = null;
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const { signal_date, mood } = r as { signal_date?: unknown; mood?: unknown };
    let m = mood;
    if (typeof m === 'string') { try { m = JSON.parse(m); } catch { m = null; } }
    if (!Array.isArray(m) || m.length === 0) continue;
    const day = String(signal_date ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    if (best === null || day > best) best = day;
  }
  if (!best) return null;
  const [y, mo, d] = best.split('-').map(Number);
  return new Date(y, mo - 1, d);
}

export function periodDaysUntil(period: PeriodData | null, now = new Date()): number | null {
  if (!period || !period.cycleLength) return null;
  const start = new Date(period.lastPeriodStart.getFullYear(), period.lastPeriodStart.getMonth(), period.lastPeriodStart.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const next = start.getTime() + period.cycleLength * 86_400_000;
  return Math.round((next - today.getTime()) / 86_400_000);
}

/**
 * Home's two visit rows at `now`: the visit still ahead today (in progress
 * counts, as on Visits) and the next one after today, "today" being the
 * Swiss day as on Visits. Read again on a
 * minute tick, so a visit that ended drops off and tomorrow's visit turns
 * into today's after midnight while Home stays open.
 */
export function visitRowsAt(appts: readonly Appt[], now: number): {
  appointmentToday: Date | null; nextVisit: Date | null;
  /** The two visits' ids (for their "Questions to bring"); null when there is none or it has no id. */
  appointmentTodayId: string | null; nextVisitId: string | null;
} {
  const active = appts.filter(a => (a.status ?? '').toLowerCase() !== 'cancelled');
  const byTime = (a: Appt, b: Appt) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at);
  const nowDate = new Date(now);
  // The Swiss day, as on Visits (abroad the phone's day can differ).
  const sameDay = (a: Appt) => practiceDaysBetween(nowDate, new Date(a.scheduled_at)) === 0;
  // A visit still running is today's, whatever day it started: one that
  // began at 23:45 and runs past midnight stays on Home as it stays "now"
  // on Visits (QA 2026-12-25: it vanished from Home at midnight, and as
  // the "next" visit it also hid the real next one).
  const running = (a: Appt) => Date.parse(a.scheduled_at) <= now;
  const today = active.filter(a => (sameDay(a) || running(a)) && isVisitAhead(a, now)).sort(byTime)[0];
  const next = active.filter(a => !sameDay(a) && !running(a) && isVisitAhead(a, now)).sort(byTime)[0];
  return {
    appointmentToday: today ? new Date(today.scheduled_at) : null,
    nextVisit: next ? new Date(next.scheduled_at) : null,
    appointmentTodayId: today?.id != null ? String(today.id) : null,
    nextVisitId: next?.id != null ? String(next.id) : null,
  };
}

/**
 * The visit part of Home's load, from the two responses: every visit
 * (cancelled ones too: their unasked questions come back), the visits
 * still on (not cancelled) for the rows, and her question lists, [] when
 * the read failed (the rows then show no count).
 */
export function visitStateFrom(
  apptResp: unknown,
  questionsRes: { data?: unknown; error?: unknown } | null | undefined,
): { allVisits: Appt[]; activeVisits: Appt[]; questionRows: QuestionRow[] } {
  const raw = (apptResp as { appointments?: unknown } | null | undefined)?.appointments;
  const allVisits = Array.isArray(raw) ? (raw as Appt[]) : [];
  return {
    allVisits,
    activeVisits: allVisits.filter(a => (a.status ?? '').toLowerCase() !== 'cancelled'),
    questionRows: !questionsRes?.error && Array.isArray(questionsRes?.data) ? (questionsRes.data as QuestionRow[]) : [],
  };
}

/** The Questions-to-bring card's device ticks for an unsaved list (VisitPrepCard); {} when unreadable. */
export function readPrepChecked(userId: string): Record<string, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem(`womanie_visit_prep_checked_${userId}`) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

/**
 * Her own questions waiting for Home's two visit rows
 * (lib/visitQuestions.ts). `allVisits` includes cancelled and past ones:
 * their unasked questions come back for the next visit, as on Visits.
 */
export function visitQuestionCounts(
  rows: readonly QuestionRow[],
  allVisits: readonly Appt[],
  ids: { appointmentTodayId: string | null; nextVisitId: string | null },
  now: number,
  checked: Readonly<Record<string, boolean>> = {},
): { appointmentTodayQuestions: number; nextVisitQuestions: number } {
  const visits = allVisits.filter((v): v is Appt & { id: string | number } => v.id != null);
  return {
    appointmentTodayQuestions: questionsToBringCount(rows, visits, ids.appointmentTodayId, now, checked),
    nextVisitQuestions: questionsToBringCount(rows, visits, ids.nextVisitId, now, checked),
  };
}

interface Med extends SupplyMed { id: string; name: string; reminder_times: string[] | string | null; cycle_day_from?: number | null; cycle_day_to?: number | null }

export function useTodaySignals(
  period: PeriodData | null,
  profileName: string | null | undefined,
  stage: { mode?: LifeStage | null; pregnancyDueDate?: Date | null; ivfPhase?: string | null } = {},
): TodaySignals {
  const { user } = useAuth();
  const prefs = useNotificationPrefs();
  const [s, setS] = useState<Omit<TodaySignals, 'periodDaysUntil'>>({});
  // Start times of her visits that are not cancelled (for the postnatal-check row).
  const [visitTimes, setVisitTimes] = useState<Date[] | null>(null);
  // Her visits that are not cancelled (Home's "Visit today" / "Visit on ..." rows).
  const [visits, setVisits] = useState<Appt[]>([]);
  // Every visit (cancelled and past too) and her "Questions to bring" lists,
  // for the question count on the visit rows.
  const [allVisits, setAllVisits] = useState<Appt[]>([]);
  const [questionRows, setQuestionRows] = useState<QuestionRow[]>([]);
  // Goes up once a minute: the visit rows are re-read against the clock.
  const [minute, setMinute] = useState(0);
  // undefined until the birth read answered (loading, or every read so far
  // failed): Home must not treat that as "no birth date" (review 95f1bf01).
  const [birthDate, setBirthDate] = useState<Date | null | undefined>(undefined);
  // Doctor notes' times and the critical lab readings (see load); null = not loaded yet.
  const [noteTimes, setNoteTimes] = useState<number[] | null>(null);
  const [labs, setLabs] = useState<{ flagged: number; urgent: Array<{ title: string; at: number | null }> } | null>(null);
  // medsDay / babyDay: the local day the medicine and baby vaccine rows were
  // worked out for. A failed read keeps them, but only for that day.
  const [tasks, setTasks] = useState<Pick<TodaySignals, 'medicinesDue' | 'medicinesRunningOut' | 'pill' | 'babyVaccines' | 'lastMoodLog' | 'contraceptionDue' | 'methodMissing'> & { medsDay?: string; babyDay?: string }>({});
  // Trying to conceive: tests / temperatures by day and period starts; null = not loaded.
  const [ttcData, setTtcData] = useState<{ signals: Record<string, SignalLike>; starts: string[] } | null>(null);
  // IVF: her treatment dates (ivf_plans, device copy first); null = not loaded.
  const [ivfPlan, setIvfPlan] = useState<IvfPlan | null>(null);
  // IVF: two-week-wait log entries of the last 48 h (warning signs).
  const [ivfLog, setIvfLog] = useState<SymptomEntry[]>([]);
  const { mode, pregnancyDueDate, ivfPhase } = stage;
  const uid = user?.id;
  // Which reads have answered, and whether they worked (Home must not say
  // "Nothing needs you today" before they have, or when one failed).
  // Stage-dependent reads record the stage they answered for.
  const [status, setStatus] = useState<Partial<Record<LoadKey, { mode: string | null; ok: boolean }>>>({});
  const mark = useCallback((key: LoadKey, ok: boolean, forMode: string | null) => {
    setStatus(st => (st[key]?.ok === ok && st[key]?.mode === forMode ? st : { ...st, [key]: { mode: forMode, ok } }));
  }, []);
  // For the 5-minute retry of a read that failed.
  const statusRef = useRef(status);
  statusRef.current = status;
  // The stage now on screen: a read started for an earlier stage drops its answer.
  const modeRef = useRef(mode);
  modeRef.current = mode;
  // The local day: memos below that read "today" are worked out again when it changes.
  const today = format(new Date(), 'yyyy-MM-dd');
  // Device copies of account data (synced in lib/account-data.ts).
  const vaxKey = uid ? PREG_VACCINES_KEY(uid) : null;
  const epdsKey = uid ? `womanie_epds_history_${uid}` : null;
  const recoveryKey = uid ? RECOVERY_CHECKINS_KEY(uid) : null;
  const screeningsKey = uid ? SCREENINGS_KEY(uid) : null;
  // Keys of the cervical screening and breast-awareness cards (lib/homeScreeningRows.ts).
  const accountVersion = useAccountDataVersion([screeningsKey, uid ? `womanie_cervical_${uid}` : null, uid ? `womanie_breast_awareness_${uid}` : null, uid ? `womanie_basic_info_${uid}` : null, vaxKey, epdsKey, uid ? `contraception:${uid}:method` : null, uid ? METHOD_DATES_KEY(uid) : null, uid ? `postpartum:${uid}:milestones` : null, recoveryKey, uid ? `womanie_visit_prep_checked_${uid}` : null]);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const [apptResp, notesResp, critRes, docsRes, signalsRes, questionsRes] = await Promise.all([
        // null = the read failed: that part keeps its last known state
        // (a failed refresh must not wipe a visit or an urgent result).
        // A read that takes longer than 15 s counts as failed.
        fetchJsonOrNull('/api/me/appointments'),
        fetchJsonOrNull('/api/me/doctor-notes'),
        db.from('current_extracted_data').select('id, title, status, data_type, date_recorded, created_at').eq('user_id', user.id),
        db.from('health_documents').select('id').eq('user_id', user.id).limit(1),
        db.from('daily_health_signals').select('id').eq('user_id', user.id).limit(1),
        // Best-effort: a failed read (or no table yet) leaves the rows without a count.
        Promise.resolve(db.from('visit_questions').select('appointment_id, questions').eq('user_id', user.id))
          .catch(() => ({ data: null, error: true })),
      ]);
      const apptOk = !!apptResp && Array.isArray((apptResp as { appointments?: unknown }).appointments);
      const notesOk = !!notesResp && Array.isArray((notesResp as { notes?: unknown }).notes);
      const labsOk = !critRes?.error && Array.isArray(critRes?.data);
      const setupOk = !docsRes?.error && !signalsRes?.error;
      if (apptOk) {
        const { allVisits: everyVisit, activeVisits: appts, questionRows: qRows } = visitStateFrom(apptResp, questionsRes);
        setAllVisits(everyVisit);
        setQuestionRows(qRows);
        // Today / next visit are worked out at render time (visitRowsAt), so
        // they follow the clock while Home stays open.
        setVisits(appts);
        setVisitTimes(appts.map(a => new Date(a.scheduled_at)));
      }
      const notes = (notesOk ? (notesResp as { notes: unknown[] }).notes : []) as Array<{ created_at: string | null }>;
      const hasDoc = Array.isArray(docsRes.data) && docsRes.data.length > 0;
      const hasLog = Array.isArray(signalsRes.data) && signalsRes.data.length > 0;
      const current = labsOk ? currentFlagged(critRes.data as FlagRow[]) : [];
      // The note times and the critical readings' dates are kept: the
      // 14-day and 30-day windows are worked out at render time, so they
      // move on while Home stays open.
      if (notesOk) setNoteTimes(notes.map(n => (n.created_at ? Date.parse(n.created_at) : NaN)).filter(Number.isFinite));
      if (labsOk) {
        setLabs({
          flagged: current.length,
          urgent: current.filter(r => labFlag(r.status) === 'urgent' && r.title.trim())
            .map(r => ({ title: r.title.trim(), at: readingTime(r) })),
        });
      }
      setS(prev => ({
        ...prev,
        // The name part is added at render time from the CURRENT profile
        // name: an earlier load (before the profile arrived) finishing last
        // must not show "Add your name" to someone who has one.
        ...(setupOk ? { setup: setupHidden(user.id) ? null : { done: Number(hasDoc) + Number(hasLog), total: 3, nextTarget: !hasDoc ? RECORDS : 'sheet:log' } } : {}),
      }));
      mark('core', apptOk && notesOk && labsOk, null);
    } catch {
      // Today rows are a convenience; keep the last known state.
      mark('core', false, null);
    }
  }, [user, mark]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => onHealthDataChange(load), [load]);

  // Stage tasks: medicines due today and the contraceptive pill tick.
  // Two loaders: medicines don't depend on the stage or on the synced
  // device keys, so they load once per user (plus on data changes / every
  // 5 min) instead of again when the profile's stage and the account sync
  // arrive — that used to fire the same two queries three times on Home.
  const loadMeds = useCallback(async () => {
    if (!uid) return;
    try {
      const now = new Date();
      const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const [medsRes, dosesRes, lastPeriodRes] = await Promise.all([
        // '*': ends_on / pack_size / pack_started_on exist only once migration 027 is applied.
        db.from('medications').select('*').eq('user_id', uid).eq('active', true),
        db.from('life_events').select('data, occurred_at').eq('user_id', uid).eq('kind', 'med_dose')
          .gte('occurred_at', startToday.toISOString()),
        // Last period start: medicines taken only on some cycle days (migration 030).
        db.from('period_tracking').select('period_start_date').eq('user_id', uid)
          .order('period_start_date', { ascending: false }).limit(1),
      ]);
      // A failed read keeps the last rows: without today's ticks every
      // medicine would read as due, without the list none would.
      if (medsRes?.error || dosesRes?.error || lastPeriodRes?.error) { mark('meds', false, null); return; }
      const lastStart = (Array.isArray(lastPeriodRes?.data) ? lastPeriodRes.data[0] as { period_start_date?: string } | undefined : undefined)?.period_start_date ?? null;
      const cycleDay = cycleDayOf(lastStart ? String(lastStart) : null, format(now, 'yyyy-MM-dd'));
      const taken = new Map<string, number>();
      for (const row of (Array.isArray(dosesRes.data) ? dosesRes.data : []) as Array<{ data: unknown; occurred_at: string }>) {
        if (!isToday(new Date(row.occurred_at))) continue;
        let d = row.data;
        if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = null; } }
        const id = d && typeof d === 'object' ? (d as { medication_id?: unknown }).medication_id : null;
        if (typeof id === 'string') taken.set(id, (taken.get(id) ?? 0) + 1);
      }
      const medicinesDue: Array<{ name: string; time: string }> = [];
      for (const m of (Array.isArray(medsRes.data) ? medsRes.data : []) as Med[]) {
        if (!takenOnCycleDay(m, cycleDay)) continue;
        let times = m.reminder_times;
        if (typeof times === 'string') { try { times = JSON.parse(times); } catch { times = null; } }
        const due = dueReminders(Array.isArray(times) ? times : [], taken.get(m.id) ?? 0, now);
        if (due.length) medicinesDue.push({ name: m.name, time: due[0] });
      }
      const medicinesRunningOut = supplyReminders((Array.isArray(medsRes.data) ? medsRes.data : []) as Med[], now)
        .map(r => ({ name: r.name, label: r.label }));
      setTasks(t => ({ ...t, medicinesDue, medicinesRunningOut, medsDay: format(now, 'yyyy-MM-dd') }));
      mark('meds', true, null);
    } catch {
      // Keep the last known state.
      mark('meds', false, null);
    }
  }, [uid, mark]);

  const loadPill = useCallback(async () => {
    if (!uid) return;
    try {
      const now = new Date();
      let pill: TodaySignals['pill'] = null;
      const method = readJSON<string>(`contraception:${uid}:method`);
      // Other methods: rows from the dates she entered on the method card.
      // No method yet (nothing chosen on this account): ask for it instead
      // of reminding a possibly IUD / implant user about a pill.
      const methodId = isMethodId(method) ? method : null;
      const contraceptionDue = mode === 'contraception'
        ? contraceptionRows(methodId, parseMethodDates(readJSON<unknown>(METHOD_DATES_KEY(uid)))[methodId ?? 'pill'], now)
        : [];
      const methodMissing = mode === 'contraception' && method == null;
      if (mode === 'contraception' && method === 'pill') {
        const { data, error } = await db.from('daily_health_signals').select('signal_date, notes')
          .eq('user_id', uid).gte('signal_date', format(subDays(now, 7), 'yyyy-MM-dd'));
        if (modeRef.current !== mode) return;
        // Ticks not loaded: no pill row (the card shows "—" then, not "Not logged").
        if (error) {
          setTasks(t => ({ ...t, pill: null, contraceptionDue, methodMissing }));
          mark('pill', false, mode ?? null);
          return;
        }
        const rows = (Array.isArray(data) ? data : []) as Array<{ signal_date: string; notes: string | null }>;
        const status = (day: Date) => parsePillStatus(rows.find(r => String(r.signal_date).slice(0, 10) === format(day, 'yyyy-MM-dd'))?.notes);
        const today = status(now);
        const yesterday = status(subDays(now, 1));
        // Only someone who ticks her pill (any tick in the last week) is
        // reminded about yesterday; "missed" logged counts as answered.
        const ticksRegularly = rows.some(r => parsePillStatus(r.notes) != null);
        pill = {
          reminderTime: readJSON<string>(`contraception:${uid}:reminderTime`) ?? '21:00',
          takenToday: today != null,
          takenYesterday: ticksRegularly ? yesterday != null : null,
          packDay: pillPackDay(readJSON<string>(`contraception:${uid}:packStartDate`), now),
          lastHormoneDay: lastHormonePillDay(readJSON<unknown>(`contraception:${uid}:pillType`)),
        };
      }
      if (modeRef.current !== mode) return;
      setTasks(t => ({ ...t, pill, contraceptionDue, methodMissing }));
      mark('pill', true, mode ?? null);
    } catch {
      // As a failed read: no pill row rather than an old "not ticked yet".
      if (modeRef.current !== mode) return;
      setTasks(t => ({ ...t, pill: null }));
      mark('pill', false, mode ?? null);
    }
  }, [uid, mode, mark]);

  // Postpartum: babies at a common vaccination age. Other stages (not the
  // EPDS ones): the last mood ticked in the daily log, for the weekly row.
  const loadStageExtras = useCallback(async () => {
    if (!uid || !mode) return;
    try {
      const now = new Date();
      if (mode === 'postpartum') {
        const [babiesRes, vaxRes, birthRes] = await Promise.all([
          db.from('babies').select('id, name, birth_date').eq('user_id', uid),
          db.from('life_events').select('baby_id, occurred_at').eq('user_id', uid).eq('kind', 'baby_vaccine')
            .order('occurred_at', { ascending: false }).limit(200),
          db.from('birth_records').select('birth_at').eq('user_id', uid)
            .order('created_at', { ascending: false }).limit(1),
        ]);
        if (modeRef.current !== mode) return;
        // A failed read keeps the last rows (no baby vaccine nudge from missing records).
        if (babiesRes?.error || vaxRes?.error || birthRes?.error) { mark('extras', false, mode); return; }
        const last = new Map<string, Date>();
        for (const v of (Array.isArray(vaxRes.data) ? vaxRes.data : []) as Array<{ baby_id: string | null; occurred_at: string }>) {
          if (!v.baby_id) continue;
          const at = new Date(v.occurred_at);
          const prev = last.get(v.baby_id);
          if (!prev || at > prev) last.set(v.baby_id, at);
        }
        const babies: BabyForVaccines[] = ((Array.isArray(babiesRes.data) ? babiesRes.data : []) as Array<{ id: string; name: string | null; birth_date: string | null }>)
          .map(b => ({ name: b.name, birth_date: b.birth_date ? String(b.birth_date).slice(0, 10) : null, lastVaccineAt: last.get(b.id) ?? null }));
        setTasks(t => ({ ...t, babyVaccines: babyVaccineReminders(babies, now), babyDay: format(now, 'yyyy-MM-dd'), lastMoodLog: undefined }));
        // Same sources as the stage page's recovery list: the birth record,
        // else the babies, else the date kept on this device.
        const rec = (Array.isArray(birthRes.data) ? birthRes.data[0] : null) as { birth_at?: string | null } | null;
        let deviceBirth: string | null = null;
        try { deviceBirth = localStorage.getItem(`womanie_postpartum_birth_${uid}`); } catch { /* storage blocked */ }
        setBirthDate(pickBirthDate(rec?.birth_at ?? null, babies.map(b => b.birth_date), deviceBirth));
        mark('extras', true, mode);
      } else if (mode === 'pregnancy') {
        setTasks(t => ({ ...t, babyVaccines: [], lastMoodLog: undefined }));
        mark('extras', true, mode);
      } else if (mode === 'conception') {
        // Same rows as the ovulation-test card: 200 days of tests and
        // temperatures (her luteal length is learned from earlier cycles)
        // and her period starts.
        const [sigRes, perRes] = await Promise.all([
          db.from('daily_health_signals').select('signal_date, mood, notes, discharge')
            .eq('user_id', uid).gte('signal_date', format(subDays(now, 200), 'yyyy-MM-dd')),
          db.from('period_tracking').select('period_start_date').eq('user_id', uid),
        ]);
        if (modeRef.current !== mode) return;
        // Tests not loaded: no "not logged yet" row from an empty log.
        if (sigRes?.error || perRes?.error) { mark('extras', false, mode); return; }
        const rows = (Array.isArray(sigRes.data) ? sigRes.data : []) as Array<{ signal_date: string; mood?: unknown; notes: string | null; discharge: string | null }>;
        const signals: Record<string, SignalLike> = {};
        for (const r of rows) signals[String(r.signal_date).slice(0, 10)] = { notes: r.notes, discharge: r.discharge };
        const starts = ((Array.isArray(perRes.data) ? perRes.data : []) as Array<{ period_start_date: string }>)
          .map(r => String(r.period_start_date).slice(0, 10));
        setTtcData({ signals, starts });
        const since = format(subDays(now, 35), 'yyyy-MM-dd');
        setTasks(t => ({ ...t, babyVaccines: [], lastMoodLog: lastMoodLogFrom(rows.filter(r => String(r.signal_date).slice(0, 10) >= since)) }));
        mark('extras', true, mode);
      } else {
        const { data, error } = await db.from('daily_health_signals').select('signal_date, mood')
          .eq('user_id', uid).gte('signal_date', format(subDays(now, 35), 'yyyy-MM-dd'));
        if (modeRef.current !== mode) return;
        if (error) { mark('extras', false, mode); return; }
        setTasks(t => ({ ...t, babyVaccines: [], lastMoodLog: lastMoodLogFrom(data) }));
        mark('extras', true, mode);
      }
    } catch {
      // Keep the last known state.
      mark('extras', false, mode);
    }
  }, [uid, mode, mark]);

  // IVF: the clinic dates (same source as the stage page's timeline).
  const loadIvf = useCallback(async () => {
    if (!uid || mode !== 'ivf') return;
    let local: IvfPlan | null = null;
    try {
      const raw = localStorage.getItem(IVF_PLAN_LOCAL_KEY(uid));
      if (raw) local = parseIvfPlan(raw);
    } catch { /* storage blocked */ }
    if (local) setIvfPlan(local);
    try {
      const { data, error } = await db.from('ivf_plans').select('plan').eq('user_id', uid).maybeSingle();
      const row = data as { plan: unknown } | null;
      if (!error && row) setIvfPlan(parseIvfPlan(row.plan));
      else if (!local) setIvfPlan(parseIvfPlan(null));
    } catch {
      if (!local) setIvfPlan(parseIvfPlan(null));
    }
  }, [uid, mode]);
  const loadIvfLog = useCallback(async () => {
    if (!uid || mode !== 'ivf') return;
    try {
      const since = new Date(Date.now() - WARNING_SIGN_HOURS * 3_600_000).toISOString();
      const { data, error } = await db.from('life_events').select('data, occurred_at').eq('user_id', uid)
        .eq('kind', 'tww_symptom').gte('occurred_at', since);
      if (modeRef.current !== mode) return;
      // A failed refresh keeps the warning signs already loaded (it must not
      // take a "call 144 / your clinic now" row off Home).
      if (error) { mark('ivfLog', false, mode); return; }
      setIvfLog(((Array.isArray(data) ? data : []) as Array<{ data: unknown; occurred_at: string }>).map(r => {
        let d = r.data;
        if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = null; } }
        return { occurred_at: r.occurred_at, data: (d && typeof d === 'object' ? d : {}) as SymptomEntry['data'] };
      }));
      mark('ivfLog', true, mode);
    } catch {
      // Keep the last known state.
      mark('ivfLog', false, mode);
    }
  }, [uid, mode, mark]);
  useEffect(() => { void loadIvfLog(); }, [loadIvfLog]);
  useEffect(() => onHealthDataChange(() => { void loadIvfLog(); }), [loadIvfLog]);
  useEffect(() => { void loadIvf(); }, [loadIvf]);
  useEffect(() => onHealthDataChange(() => { void loadIvf(); }), [loadIvf]);

  // `today`: read again after midnight (the rows kept for yesterday are dropped then).
  useEffect(() => { void loadMeds(); }, [loadMeds, today]);
  useEffect(() => { void loadStageExtras(); }, [loadStageExtras, today]);
  useEffect(() => onHealthDataChange(() => { void loadStageExtras(); }), [loadStageExtras]);
  // The pill method lives in an account-synced device key: re-read on sync.
  useEffect(() => { void loadPill(); }, [loadPill, accountVersion]);
  useEffect(() => onHealthDataChange(() => { void loadMeds(); void loadPill(); }), [loadMeds, loadPill]);
  // Reminder times pass while Home stays open.
  useEffect(() => {
    // A read that failed is tried again rather than waiting for new data;
    // not while the app is in the background, and once when it comes back.
    const retryFailed = () => {
      if (statusRef.current.core?.ok === false) void load();
      if (statusRef.current.extras?.ok === false) void loadStageExtras();
      if (statusRef.current.ivfLog?.ok === false) void loadIvfLog();
    };
    const t = window.setInterval(() => {
      void loadMeds(); void loadPill();
      if (!document.hidden) retryFailed();
    }, 5 * 60_000);
    const onVisible = () => { if (!document.hidden) retryFailed(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [loadMeds, loadPill, load, loadStageExtras, loadIvfLog]);
  // A visit ends, or midnight passes, while Home stays open.
  useEffect(() => {
    const t = window.setInterval(() => setMinute(m => m + 1), 60_000);
    return () => window.clearInterval(t);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const visitRows = useMemo(() => visitRowsAt(visits, Date.now()), [visits, minute]);
  // visitRows is new every minute tick, so the counts follow the clock too.
  const visitQuestions = useMemo(
    () => visitQuestionCounts(questionRows, allVisits, visitRows, Date.now(), uid ? readPrepChecked(uid) : {}),
    // accountVersion: the card's ticks are an account-synced device key, re-read on sync (as the memos below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [questionRows, allVisits, visitRows, uid, accountVersion],
  );

  // Pregnancy vaccinations and the EPDS mood check live in account-synced
  // device keys; re-read whenever the sync refreshes them.
  const vaccinesDue = useMemo(() => {
    if (mode !== 'pregnancy' || !vaxKey) return [];
    const state = readJSON<VaccineState>(vaxKey) ?? {};
    return vaccinesDueNow(state, gestationalWeek(pregnancyDueDate ?? null), pregnancyDueDate ?? null).map(v => v.label);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, vaxKey, pregnancyDueDate, accountVersion, s, today]);
  const lastMoodCheck = useMemo(() => {
    if ((mode !== 'pregnancy' && mode !== 'postpartum') || !epdsKey) return undefined;
    return lastMoodCheckFrom(readJSON<unknown>(epdsKey));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, epdsKey, accountVersion, s]);

  // The recovery milestone tick lives in an account-synced device key.
  const postnatal = useMemo(() => {
    if (mode !== 'postpartum' || !uid || visitTimes === null) return false;
    const ticked = readJSON<Record<string, boolean>>(`postpartum:${uid}:milestones`)?.[POSTNATAL_MILESTONE_ID] === true;
    return postnatalCheckDue({ birthDate: birthDate ?? null, visits: visitTimes, ticked });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, uid, visitTimes, birthDate, accountVersion, s, today]);

  // Menopause stages: screenings she logged that are due again (the
  // account-synced key the "Preventive screening" card writes).
  const screeningsDue = useMemo(() => {
    if ((mode !== 'menopause' && mode !== 'post-menopause') || !screeningsKey) return [];
    return screeningsDueForHome(parseScreeningRecords(readJSON<unknown>(screeningsKey)), mode)
      .map(({ name, overdue, nextDue }) => ({ name, overdue, nextDue }));
    // `s` changes on data refreshes, so a date passing while Home stays open is picked up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, screeningsKey, accountVersion, s, today]);

  // Before menopause: cervical screening due again (CervicalScreeningCard's
  // key), and the optional monthly breast-awareness reminder. Their rules
  // load after Home's first paint (lib/homeScreeningRows.ts), so Home's
  // first download stays within its size budget.
  const [screeningRows, setScreeningRows] = useState<Pick<TodaySignals, 'cervicalDue' | 'breastCheck'>>({});
  const lastStartIso = period?.lastPeriodStart ? format(period.lastPeriodStart, 'yyyy-MM-dd') : null;
  useEffect(() => {
    if (!uid || !mode) return;
    let cancelled = false;
    import('@/lib/homeScreeningRows').then(({ homeScreeningRows }) => {
      if (!cancelled) setScreeningRows(homeScreeningRows(uid, mode, lastStartIso, readJSON));
    }).catch(() => { /* no rows rather than a broken Home */ });
    return () => { cancelled = true; };
  }, [uid, mode, lastStartIso, accountVersion, s, today]);

  // Postpartum: red flags in a recovery check-in saved today or yesterday
  // (account-synced device key, same list the recovery card shows).
  const recoveryRedFlags = useMemo(() => {
    if (mode !== 'postpartum' || !recoveryKey) return [];
    const now = new Date();
    const day = (d: Date) => format(d, 'yyyy-MM-dd');
    const recent = new Set([day(now), day(subDays(now, 1))]);
    return parseCheckins(readJSON<unknown>(recoveryKey))
      .filter(e => recent.has(e.date))
      .flatMap(e => assessCheckin(e).urgent)
      .filter((f, i, all) => all.indexOf(f) === i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, recoveryKey, accountVersion, s, today]);

  const ivfWarningKind = useMemo(
    () => (mode === 'ivf' ? recentWarningKind(ivfLog, new Date()) : null),
    // `minute` ticks every minute: let a 48-hour-old sign drop off.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, ivfLog, minute],
  );

  const ivf = useMemo(() => {
    if (mode !== 'ivf' || !ivfPlan) return { ivfDates: [], ivfSetupNeeded: false };
    const now = new Date();
    const tz = deviceTz();
    return {
      ivfDates: ivfTodayDates(ivfPlan, now, tz).map(d => ({
        key: d.key, label: d.label, daysUntil: d.daysUntil,
        time: d.at ? localDateTime(new Date(d.at), tz).time : null,
      })),
      ivfSetupNeeded: !hasAnyDate(ivfPlan) && !ivfPhase,
    };
    // `s` / `tasks` change on the 5-minute refresh: re-evaluate today / tomorrow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, ivfPlan, ivfPhase, s, tasks, today]);

  // Trying to conceive: today's test / temperature still to log. Worked
  // out at render time with the current cycle length; `tasks` changes on
  // the 5-minute refresh, so it moves on after midnight too.
  const ttc = useMemo(() => {
    if (mode !== 'conception' || !ttcData) return null;
    const current = currentFertileWindow({
      periodStarts: ttcData.starts,
      lastPeriodStart: period?.lastPeriodStart ?? null,
      cycleLength: period?.cycleLength ?? 28,
      signals: ttcData.signals,
    });
    return ttcTodayTasks({ window: current?.window ?? null, signals: ttcData.signals });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, ttcData, period?.lastPeriodStart?.getTime(), period?.cycleLength, tasks, today]);

  const hasName = !!profileName?.trim();
  const { medsDay, babyDay, ...taskSignals } = tasks;
  const nowMs = Date.now();
  return {
    ...s,
    ...taskSignals,
    // Rows worked out for an earlier day (a read failed since midnight) are dropped.
    ...(medsDay !== undefined && medsDay !== today ? { medicinesDue: [], medicinesRunningOut: [] } : {}),
    ...(babyDay !== undefined && babyDay !== today ? { babyVaccines: [] } : {}),
    ...(noteTimes ? { newDoctorNotes: noteTimes.filter(t => t >= nowMs - NOTE_WINDOW_MS).length } : {}),
    ...(labs ? { flaggedResults: labs.flagged, urgentResults: urgentLabTitles(labs.urgent, nowMs) } : {}),
    // After the birth: the mood check counts from the birth (see todayItems).
    postpartumBirth: mode === 'postpartum' ? birthDate : null,
    ...ivf,
    vaccinesDue,
    screeningsDue,
    ...screeningRows,
    lastMoodCheck,
    // Same whole-week count as the stage page (PostpartumDashboard).
    postpartumWeeks: mode !== 'postpartum' ? null : birthDate === undefined ? undefined : birthDate ? differenceInWeeks(new Date(), birthDate) : null,
    postnatalCheckDue: postnatal,
    recoveryRedFlags,
    ivfWarningSign: ivfWarningKind !== null,
    ivfWarningKind,
    ttc,
    setup: s.setup ? { ...s.setup, done: s.setup.done + Number(hasName), nameMissing: !hasName } : s.setup,
    // Settings -> Reminders, the in-app switches (the phone has its own per-device ones):
    // "Visit rows in the app" hides the day-of and upcoming visit rows,
    // "Period notes in the app" the period due / late rows.
    appointmentToday: prefs.appointmentReminders ? visitRows.appointmentToday : null,
    nextVisit: prefs.appointmentReminders ? visitRows.nextVisit : null,
    ...visitQuestions,
    periodReminders: prefs.cycleReminders,
    loadState: todayLoadState(mode, status),
    periodDaysUntil: periodDaysUntil(period),
  };
}
