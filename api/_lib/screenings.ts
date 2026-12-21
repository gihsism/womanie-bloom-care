// Preventive screenings (menopause / post-menopause): the schedule the
// "Preventive screening" card uses and the due rule, shared with Home's
// Today list. The card keeps the long descriptions (sources, Swiss
// insurance rules), so Home doesn't download them.
//
// Records live in the account-synced device key womanie_screenings_{uid}
// as { [id]: { lastDone: "YYYY-MM-DD" | null } } (lib/account-data.ts).

import { addMonths, differenceInCalendarDays, parseISO } from 'date-fns';

export type ScreeningScope = 'post-menopause' | 'menopause' | 'general';

export interface ScreeningSchedule {
  id: string;
  label: string;
  /** Plain name for a one-line Home row. */
  short: string;
  cadenceMonths: number;
  scopes: ScreeningScope[];
  /**
   * What the interval rests on (checked 2026-12-02):
   * - 'guideline': a guideline sets this interval (Swiss where one exists);
   * - 'app': no guideline sets one interval for everyone; an app reminder;
   * - 'not-routine': no routine test is recommended without symptoms.
   * Home's Today row skips 'not-routine' ones: "time to book" would read
   * as advice no guideline gives.
   */
  basis: 'guideline' | 'app' | 'not-routine';
}

export const SCREENING_SCHEDULE: ScreeningSchedule[] = [
  // Swiss cantonal programmes (swisscancerscreening.ch): every 2 years from 50 (upper age limit set by the canton); USPSTF 2024: every 2 years, 40-74.
  { id: 'mammogram', label: 'Mammogram', short: 'Mammogram', cadenceMonths: 24, scopes: ['post-menopause', 'menopause', 'general'], basis: 'guideline' },
  // No guideline sets one repeat interval; KLV Annex 1 pays a repeat at most every 2 years while the risk lasts.
  { id: 'dexa', label: 'DEXA bone density', short: 'Bone density scan', cadenceMonths: 24, scopes: ['post-menopause'], basis: 'app' },
  // KLV Art. 12e: colonoscopy every 10 years (or stool test every 2 years), 50-69; USPSTF 2021 from 45.
  { id: 'colonoscopy', label: 'Colonoscopy', short: 'Colonoscopy', cadenceMonths: 120, scopes: ['post-menopause', 'general'], basis: 'guideline' },
  // SGGG letter 97 (30 June 2026): every 3 years, 21-70; stop at 70 after normal results.
  { id: 'pap', label: 'Pap smear + HPV', short: 'Smear test', cadenceMonths: 36, scopes: ['post-menopause', 'menopause', 'general'], basis: 'guideline' },
  // Guidelines differ (ESC 2021 assesses risk, sets no repeat interval): app reminder.
  { id: 'cholesterol', label: 'Lipid panel', short: 'Cholesterol test', cadenceMonths: 60, scopes: ['post-menopause', 'menopause', 'general'], basis: 'app' },
  // USPSTF 2021: yearly from 40.
  { id: 'blood-pressure', label: 'Blood pressure', short: 'Blood pressure check', cadenceMonths: 12, scopes: ['post-menopause', 'menopause', 'general'], basis: 'guideline' },
  // USPSTF: not enough evidence for routine TSH tests without symptoms.
  { id: 'thyroid', label: 'Thyroid (TSH)', short: 'Thyroid test', cadenceMonths: 60, scopes: ['post-menopause', 'menopause', 'general'], basis: 'not-routine' },
  // ADA: about every 3 years from 35; USPSTF 2021: 35-70 with overweight.
  { id: 'diabetes', label: 'Diabetes (HbA1c)', short: 'Diabetes test', cadenceMonths: 36, scopes: ['post-menopause', 'menopause', 'general'], basis: 'guideline' },
];

export const SCREENINGS_KEY = (uid: string) => `womanie_screenings_${uid}`;

export interface ScreeningRecord { lastDone: string | null }

/** The card shows "Due in N days" from this many days before the due date. */
export const DUE_SOON_DAYS = 60;
/** Home's row starts nearer the date: time to book, not a far-off note. */
export const HOME_DUE_DAYS = 30;

export type ScreeningStatus = 'never' | 'overdue' | 'due-soon' | 'up-to-date';

export function screeningStatus(rec: ScreeningRecord | undefined, cadenceMonths: number, today = new Date()): {
  status: ScreeningStatus; lastDone: Date | null; nextDue: Date | null; daysUntilDue: number;
} {
  if (!rec?.lastDone) return { status: 'never', lastDone: null, nextDue: null, daysUntilDue: 0 };
  const last = parseISO(rec.lastDone);
  if (Number.isNaN(last.getTime())) return { status: 'never', lastDone: null, nextDue: null, daysUntilDue: 0 };
  const next = addMonths(last, cadenceMonths);
  // Calendar days (QA 2026-12-21): differenceInDays counted full 24 h from
  // the time of day, so the afternoon before the due day said "due in 0 days".
  const days = differenceInCalendarDays(next, today);
  const status = days < 0 ? 'overdue' : days <= DUE_SOON_DAYS ? 'due-soon' : 'up-to-date';
  return { status, lastDone: last, nextDue: next, daysUntilDue: days };
}

/** The stored records; junk is dropped. */
export function parseScreeningRecords(raw: unknown): Record<string, ScreeningRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, ScreeningRecord> = {};
  for (const [id, rec] of Object.entries(raw as Record<string, unknown>)) {
    const lastDone = rec && typeof rec === 'object' ? (rec as { lastDone?: unknown }).lastDone : null;
    out[id] = { lastDone: typeof lastDone === 'string' && /^\d{4}-\d{2}-\d{2}/.test(lastDone) ? lastDone.slice(0, 10) : null };
  }
  return out;
}

/**
 * Screenings for Home: ones she has logged before that are due again
 * (overdue, or due within HOME_DUE_DAYS). A screening she never logged is
 * left to the card: the app does not know whether it applies to her. A
 * test with no routine recommendation (thyroid) stays on the card only.
 * Overdue first, then the soonest.
 */
export function screeningsDueForHome(
  records: Record<string, ScreeningRecord>,
  scope: ScreeningScope,
  today = new Date(),
): Array<{ id: string; name: string; overdue: boolean; nextDue: Date }> {
  return SCREENING_SCHEDULE
    .filter(s => s.scopes.includes(scope) && s.basis !== 'not-routine')
    .map(s => ({ s, st: screeningStatus(records[s.id], s.cadenceMonths, today) }))
    .filter(({ st }) => st.nextDue && st.daysUntilDue <= HOME_DUE_DAYS)
    .sort((a, b) => a.st.daysUntilDue - b.st.daysUntilDue)
    .map(({ s, st }) => ({ id: s.id, name: s.short, overdue: st.daysUntilDue < 0, nextDue: st.nextDue! }));
}
