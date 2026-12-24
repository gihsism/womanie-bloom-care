// The private calendar feed (Me -> Calendar): one iCalendar file per user,
// fetched by Apple Calendar / Google Calendar / Outlook from
// GET /api/calendar/feed?token=<secret> (api/_routes/calendar/feed.ts).
//
// Pure (no DB, no network) so the rules are unit-tested. Every date comes
// from the code the app itself uses, so the calendar matches Home:
//   - visits: her appointments (not cancelled), timed, Europe/Zurich;
//   - period and fertile window: computeCyclePrediction
//     (api/_lib/cycle-prediction.ts, the same function Home's dial and the
//     cycle calendar run), next 3 cycles, cycle and trying-to-conceive stages;
//   - check-ups: screenings due again (api/_lib/screenings.ts, menopause
//     stages), pregnancy vaccination windows (api/_lib/pregnancy-vaccines.ts),
//     baby vaccination ages (api/_lib/baby-vaccines.ts);
//   - pill: new pack every 28 days from the pack start she set on the
//     contraception card, and the pill-free week from pack day 22 (as the
//     card's "Pack day n/28"); no break for a progestogen-only pill.
//
// Privacy rules (hard, see calendar-feed.test.ts):
//   - titles are discreet unless she switched on "Show details":
//     "Womanie: appointment" / "Womanie: reminder";
//   - never a lab value, a diagnosis, a visit note or a doctor's specialty,
//     even with details on; a doctor's name and a baby's name only with
//     details on;
//   - only categories she switched on.

import { createHash, randomBytes } from 'node:crypto';
import { addDays } from 'date-fns';
import { computeCyclePrediction, type DaySignal, type PeriodRecord } from './cycle-prediction.js';
import { SCREENING_SCHEDULE, parseScreeningRecords, screeningStatus, type ScreeningScope } from './screenings.js';
import { PREGNANCY_VACCINES, gestationalDay, gestationalWeek, rsvFitsDueDate, windowPassed, type VaccineState } from './pregnancy-vaccines.js';
import { BABY_VACCINE_AGES_MONTHS, addMonthsLocal } from './baby-vaccines.js';
import { appText } from './pill-reminder.js';
import { appDataValue, wallClock } from './push-schedule.js';
import {
  ZURICH_VTIMEZONE, escapeIcsText, formatIcsDate, formatIcsLocal, formatIcsUtc, joinIcsLines,
} from './ics.js';
import { DEFAULT_CALENDAR_PREFS, CALENDAR_PREF_KEYS, parseCalendarPrefs, type CalendarPrefs } from './calendar-prefs.js';

export const FEED_TIMEZONE = 'Europe/Zurich';

export { DEFAULT_CALENDAR_PREFS, CALENDAR_PREF_KEYS, parseCalendarPrefs, type CalendarPrefs };

/** Stages where a period / fertile-window prediction is shown (cycle and trying to conceive). */
export const CYCLE_FEED_STAGES = new Set(['menstrual-cycle', 'conception']);
/** Predicted cycles in the feed (the next one is the one Home shows). */
export const FEED_CYCLES = 3;
/** Home's MAX_LATE_DAYS (src/lib/todayItems.ts): later than this, no predictions. */
export const FEED_MAX_LATE_DAYS = 14;
/** Pill packs ahead (the current one included). */
export const FEED_PILL_PACKS = 4;
/** Visits in the feed: from this many days back, so last week's visit stays put. */
export const VISIT_LOOKBACK_DAYS = 90;
/** Progestogen-only pills are taken every day: no pill-free week. */
const NO_BREAK_PILLS = new Set(['pop-desogestrel', 'pop-traditional', 'pop-drospirenone']);

export interface FeedAppointment {
  id: string;
  scheduled_at: string | Date;
  duration: number | null;
  consultation_type: string | null;
  status: string | null;
  doctor_name: string | null;
  doctor_title: string | null;
  practice_address: string | null;
}

export interface FeedInput {
  userId: string;
  prefs: CalendarPrefs;
  lifeStage: string | null;
  /** The real instant; dates are read in Europe/Zurich. */
  now: Date;
  /** Site origin for links back into the app, e.g. https://womanie.info */
  origin: string;
  appointments: FeedAppointment[];
  periods: Array<{ period_start_date: string | Date; period_end_date: string | Date | null; cycle_length: number | null }>;
  /** Her daily signs of the last ~400 days (notes, discharge): LH / temperature for the ovulation model. */
  signals: Array<{ signal_date: string | Date; notes: string | null; discharge: string | null }>;
  /** user_app_data values by key: screenings, preg_vaccinations, contraception:method / packStartDate / pillType. */
  appData: Record<string, unknown>;
  pregnancyDueDate: string | null;
  babies: Array<{ id: string; name: string | null; birth_date: string | null; lastVaccineAt?: string | Date | null }>;
}

export type FeedKind = 'visit' | 'period' | 'fertile' | 'checkup' | 'pill';

export interface FeedEvent {
  uid: string;
  kind: FeedKind;
  summary: string;
  description: string;
  location?: string;
  url: string;
  /** All-day: first day and the day AFTER the last (DTEND is exclusive), local fields. */
  allDay?: { start: Date; end: Date };
  /** Timed: real instants, written in Europe/Zurich. */
  timed?: { start: Date; end: Date };
}

const DISCREET_VISIT = 'Womanie: appointment';
const DISCREET_REMINDER = 'Womanie: reminder';

const day10 = (v: string | Date | null | undefined): string | null => {
  if (v == null) return null;
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  }
  const s = String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};
const localDate = (ymd: string): Date => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const startOfLocalDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const ymdLocal = (d: Date) => formatIcsDate(d);

/** The secret in a feed link: 32 random bytes, base64url (43 characters). */
export function newFeedToken(): string {
  return randomBytes(32).toString('base64url');
}

/** What is stored and matched: never the secret itself. */
export function hashFeedToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export const FEED_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

/** A short, stable, non-reversible id part per user (UIDs must be unique across calendars). */
export function userUidKey(userId: string): string {
  return createHash('sha256').update(`womanie-calendar:${userId}`).digest('hex').slice(0, 16);
}

/** The events of her feed, in date order. */
export function buildFeedEvents(input: FeedInput): FeedEvent[] {
  const { prefs, origin } = input;
  const stage = input.lifeStage ?? 'menstrual-cycle';
  const key = userUidKey(input.userId);
  const nowWall = wallClock(input.now, FEED_TIMEZONE);
  const today = startOfLocalDay(nowWall);
  const events: FeedEvent[] = [];
  const reminder = (detail: string) => (prefs.details ? detail : DISCREET_REMINDER);
  const allDay = (start: Date, days: number) => ({ start: startOfLocalDay(start), end: addDays(startOfLocalDay(start), Math.max(1, days)) });

  // Visits.
  if (prefs.visits) {
    const from = input.now.getTime() - VISIT_LOOKBACK_DAYS * 86_400_000;
    for (const a of input.appointments) {
      if ((a.status ?? '').toLowerCase() === 'cancelled') continue;
      const start = new Date(a.scheduled_at);
      if (Number.isNaN(start.getTime()) || start.getTime() < from) continue;
      const minutes = Number(a.duration) > 0 && Number(a.duration) <= 480 ? Number(a.duration) : 30;
      const video = a.consultation_type === 'video';
      const doctor = [a.doctor_title, a.doctor_name].map(s => s?.trim()).filter(Boolean).join(' ');
      events.push({
        uid: `visit-${a.id}`,
        kind: 'visit',
        summary: prefs.details ? `Visit${doctor ? ` with ${doctor}` : ''}` : DISCREET_VISIT,
        description: `${video ? 'Video consultation' : 'In-person visit'} booked in Womanie. Details, the prep sheet and changes: ${origin}/dashboard/appointments`,
        location: video ? 'Video call (open Womanie)' : (a.practice_address?.trim() || undefined),
        url: `${origin}/dashboard/appointments`,
        timed: { start, end: new Date(start.getTime() + minutes * 60_000) },
      });
    }
  }

  // Period and fertile window: Home's own prediction, from a logged period on.
  if ((prefs.period || prefs.fertile) && CYCLE_FEED_STAGES.has(stage)) {
    const periodRecords: PeriodRecord[] = input.periods
      .map(p => ({ start: day10(p.period_start_date), end: day10(p.period_end_date), len: p.cycle_length }))
      .filter((p): p is { start: string; end: string | null; len: number | null } => !!p.start)
      .map(p => ({ period_start_date: p.start, period_end_date: p.end, cycle_length: Number(p.len) || 28 }));
    if (periodRecords.length > 0) {
      const daySignals: Record<string, DaySignal> = {};
      for (const s of input.signals) {
        const date = day10(s.signal_date);
        if (!date) continue;
        daySignals[date] = { date, symptoms: [], intercourse: [], mood: [], discharge: s.discharge || 'none', notes: s.notes || '' };
      }
      const p = computeCyclePrediction({ periodRecords, daySignals }, nowWall);
      const lastStart = periodRecords.map(r => r.period_start_date).sort().at(-1)!;
      const anchor = lastStart.replace(/-/g, '');
      // More than 14 days late Home says "No period logged for N days" and
      // predicts nothing (src/lib/periodLate.ts, periodTiming). The
      // prediction has rolled on by whole cycles by then, so the feed kept
      // putting a period and a fertile window in her phone calendar that
      // Home no longer shows (QA 2026-12-24). Same rule: newest start +
      // its stored length (15-90, else 28), or the ovulation-based start.
      const newest = periodRecords.find(r => r.period_start_date === lastStart)!;
      const stored = newest.cycle_length >= 15 && newest.cycle_length <= 90 ? Math.round(newest.cycle_length) : 28;
      const [ly, lm, ld] = lastStart.split('-').map(Number);
      const expected = p.ovulationBasedStart ? startOfLocalDay(p.ovulationBasedStart) : addDays(new Date(ly, lm - 1, ld), stored);
      const lateBy = Math.round((today.getTime() - expected.getTime()) / 86_400_000);
      const cycles = lateBy > FEED_MAX_LATE_DAYS ? 0 : FEED_CYCLES;
      for (let k = 0; k < cycles; k++) {
        const shift = k * p.averageCycleLength;
        if (prefs.period) {
          events.push({
            uid: `${key}-period-${anchor}-${k}`,
            kind: 'period',
            summary: reminder('Period expected'),
            description: `A prediction from the periods you logged in Womanie. It updates when you log your next period. ${origin}/dashboard`,
            url: `${origin}/dashboard`,
            allDay: allDay(addDays(p.predictedPeriodStart, shift), p.averagePeriodLength),
          });
        }
        if (prefs.fertile) {
          const start = addDays(p.fertileWindowStart, shift);
          const days = Math.round((startOfLocalDay(p.fertileWindowEnd).getTime() - startOfLocalDay(p.fertileWindowStart).getTime()) / 86_400_000) + 1;
          events.push({
            uid: `${key}-fertile-${anchor}-${k}`,
            kind: 'fertile',
            summary: reminder('Fertile window'),
            description: `A prediction from the periods and signs you logged in Womanie. Not a method of contraception. ${origin}/dashboard`,
            url: `${origin}/dashboard`,
            allDay: allDay(start, days),
          });
        }
      }
    }
  }

  // Check-ups and vaccinations.
  if (prefs.checkups) {
    const stageUrl = `${origin}/dashboard/stage`;
    if (stage === 'menopause' || stage === 'post-menopause') {
      const records = parseScreeningRecords(appDataValue(input.appData['screenings']));
      const since = addDays(today, -365);
      for (const s of SCREENING_SCHEDULE) {
        if (!s.scopes.includes(stage as ScreeningScope) || s.basis === 'not-routine') continue;
        const st = screeningStatus(records[s.id], s.cadenceMonths, nowWall);
        if (!st.nextDue || st.nextDue < since) continue;
        events.push({
          uid: `${key}-screening-${s.id}-${ymdLocal(st.nextDue)}`,
          kind: 'checkup',
          summary: reminder(`${s.short} due`),
          description: `Due again, counted from the date you logged your last one in Womanie. ${stageUrl}#screening`,
          url: `${stageUrl}#screening`,
          allDay: allDay(st.nextDue, 1),
        });
      }
    }
    if (stage === 'pregnancy' && input.pregnancyDueDate) {
      const dueStr = day10(input.pregnancyDueDate);
      const due = dueStr ? localDate(dueStr) : null;
      const week = gestationalWeek(due, nowWall);
      if (due && week != null) {
        const state = (appDataValue(input.appData['preg_vaccinations']) ?? {}) as VaccineState;
        const dayNow = gestationalDay(due, nowWall);
        const conception = addDays(due, -280);
        for (const v of PREGNANCY_VACCINES) {
          // Any-time vaccinations (flu) have no date to put in a calendar;
          // COVID-19 is only as indicated (BAG 2026), never a date for everyone.
          if (v.windowStartWeek <= 0 || v.cadence === 'as-indicated') continue;
          const st = state && typeof state === 'object' ? state[v.key] : undefined;
          if (st?.receivedDate || st?.declined) continue;
          if (v.key === 'rsv' && !rsvFitsDueDate(due)) continue;
          if (windowPassed(v, week, dayNow)) continue;
          events.push({
            uid: `${key}-pregvax-${v.key}-${dueStr!.replace(/-/g, '')}`,
            kind: 'checkup',
            summary: reminder(`${v.label} vaccination window opens`),
            description: `${v.windowText ?? `Weeks ${v.windowStartWeek}-${v.windowEndWeek}`}. Talk to your doctor or midwife. ${stageUrl}`,
            url: stageUrl,
            allDay: allDay(addDays(conception, v.windowStartWeek * 7), 1),
          });
        }
      }
    }
    if (stage === 'postpartum') {
      for (const b of input.babies) {
        const birthStr = day10(b.birth_date);
        if (!birthStr) continue;
        const birth = localDate(birthStr);
        const last = b.lastVaccineAt ? new Date(b.lastVaccineAt) : null;
        for (const months of BABY_VACCINE_AGES_MONTHS) {
          const at = addMonthsLocal(birth, months);
          if (at < addDays(today, -21)) continue;
          if (last && !Number.isNaN(last.getTime()) && last >= addDays(at, -14)) continue;
          const age = months === 12 ? '1 year' : `${months} months`;
          const name = b.name?.trim() || 'Baby';
          events.push({
            uid: `${key}-babyvax-${b.id}-${months}`,
            kind: 'checkup',
            summary: reminder(`${name}: vaccinations around ${age}`),
            description: `A common vaccination age in the Swiss plan. Check the vaccination booklet with your paediatrician. ${origin}/dashboard/baby`,
            url: `${origin}/dashboard/baby`,
            allDay: allDay(at, 1),
          });
        }
      }
    }
  }

  // Pill packs.
  if (prefs.pill && stage === 'contraception') {
    const method = appText(input.appData['contraception:method']);
    const packStart = day10(appText(input.appData['contraception:packStartDate']));
    const pillType = appText(input.appData['contraception:pillType']);
    if (packStart && (method === null || method === 'pill')) {
      const first = localDate(packStart);
      const elapsed = Math.floor((today.getTime() - first.getTime()) / 86_400_000);
      const current = elapsed > 0 ? Math.floor(elapsed / 28) : 0;
      const url = `${origin}/dashboard/stage#contraception`;
      for (let n = current; n < current + FEED_PILL_PACKS; n++) {
        const start = addDays(first, n * 28);
        events.push({
          uid: `${key}-pill-pack-${ymdLocal(start)}`,
          kind: 'pill',
          summary: reminder('New pill pack'),
          description: `Pack day 1, counted in 28-day packs from the pack start you set in Womanie. ${url}`,
          url,
          allDay: allDay(start, 1),
        });
        if (!NO_BREAK_PILLS.has(pillType ?? '')) {
          // Combined 24/4 (added 2026-12-21): 24 hormone pills, then 4 without from day 25.
          const hormoneDays = pillType === 'combined-24-4' ? 24 : 21;
          const pause = addDays(start, hormoneDays);
          events.push({
            uid: `${key}-pill-break-${ymdLocal(pause)}`,
            kind: 'pill',
            summary: reminder('Pill-free days start'),
            description: `Pack day ${hormoneDays + 1}: the ${28 - hormoneDays} pill-free (or placebo) days, as on your contraception card in Womanie. ${url}`,
            url,
            allDay: allDay(pause, 28 - hormoneDays),
          });
        }
      }
    }
  }

  const at = (e: FeedEvent) => (e.timed ? e.timed.start.getTime() : e.allDay!.start.getTime());
  return events.sort((a, b) => at(a) - at(b) || a.uid.localeCompare(b.uid));
}

/** The whole feed as an iCalendar document (CRLF lines, folded at 75 octets). */
export function buildCalendarFeed(input: FeedInput): string {
  const stamp = formatIcsUtc(input.now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Womanie//Calendar feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Womanie',
    `X-WR-CALDESC:${escapeIcsText('Your visits and reminders from Womanie')}`,
    `X-WR-TIMEZONE:${FEED_TIMEZONE}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
    ...ZURICH_VTIMEZONE,
  ];
  for (const e of buildFeedEvents(input)) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@womanie.info`, `DTSTAMP:${stamp}`);
    if (e.timed) {
      lines.push(
        `DTSTART;TZID=${FEED_TIMEZONE}:${formatIcsLocal(e.timed.start, FEED_TIMEZONE)}`,
        `DTEND;TZID=${FEED_TIMEZONE}:${formatIcsLocal(e.timed.end, FEED_TIMEZONE)}`,
      );
    } else {
      lines.push(`DTSTART;VALUE=DATE:${formatIcsDate(e.allDay!.start)}`, `DTEND;VALUE=DATE:${formatIcsDate(e.allDay!.end)}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(e.summary)}`, `DESCRIPTION:${escapeIcsText(e.description)}`);
    if (e.location) lines.push(`LOCATION:${escapeIcsText(e.location)}`);
    lines.push(
      `URL:${e.url}`,
      'CLASS:PRIVATE',
      // A reminder all day must not mark her as busy; a visit does.
      `TRANSP:${e.timed ? 'OPAQUE' : 'TRANSPARENT'}`,
    );
    if (e.kind === 'visit') {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT1H', `DESCRIPTION:${escapeIcsText(e.summary)}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return joinIcsLines(lines);
}
