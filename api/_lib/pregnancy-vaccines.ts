// Pregnancy vaccination schedule: Swiss vaccination plan 2026 (BAG/EKIF,
// Schweizerischer Impfplan 2026, chapter 1.1a RSV and 3.2b pregnancy;
// free on bag.admin.ch/de/schweizerischer-impfplan), with the ACOG 2026
// Maternal Immunization Schedule / CDC timing added where it differs.
// Checked against the plan on 2026-12-02: pertussis ideally weeks 13-26,
// catch-up later in pregnancy up to 2 weeks before the due date (so the
// window runs to the end of week 37; ACOG's 27-36 sits inside it); flu any trimester; COVID-19 2nd or 3rd
// trimester; RSV (Abrysvo) weeks 32+0 to 36+0 (BAG Bulletin "Update 2026",
// 29 Sep 2026: "zwischen der 32+0 und 36+0 SSW", at least 14 days and
// ideally 5 weeks or more before the due date), so the window closes ON day
// 36+0 (windowEndDay 252), not at the end of week 36; only when the due date
// is between early October and end of March, and only once (not again in a
// later pregnancy). Shared by the
// Pregnancy vaccinations card and Home's "Today" list. The patient's
// received / "not now" marks live in womanie_preg_vaccinations_{uid}
// (synced to the account, see lib/account-data.ts).

export interface Vaccine {
  key: string;
  label: string;
  fullName: string;
  windowStartWeek: number;
  /** Last whole week of the window (inclusive). */
  windowEndWeek: number;
  /** When the window ends on a day, not a week's end: last gestational day (inclusive; 36+0 = 252). */
  windowEndDay?: number;
  /** End of the ideal part of the window; later weeks are a catch-up. */
  idealEndWeek?: number;
  /** How the card words the window, when "Weeks a-b" would mislead. */
  windowText?: string;
  rationale: string;
  cadence: 'every-pregnancy' | 'once-per-season' | 'as-indicated';
}

export const PREGNANCY_VACCINES: Vaccine[] = [
  {
    key: 'tdap',
    label: 'Tdap',
    fullName: 'Tetanus / Diphtheria / Pertussis booster',
    windowStartWeek: 13,
    // Swiss plan: catch-up up to 2 weeks before the due date = through week 37.
    windowEndWeek: 37,
    idealEndWeek: 26,
    windowText: 'Ideally weeks 13–26; catch-up until 2 weeks before the due date',
    rationale:
      'Given every pregnancy regardless of prior shots — antibodies cross the placenta and protect baby from pertussis (whooping cough) in the first months before they can be vaccinated. In Switzerland the vaccination plan (BAG 2026) advises one dose in every pregnancy, ideally in weeks 13 to 26; if it was missed, a catch-up dose is still advised later in pregnancy, up to 2 weeks before the due date. ACOG (US) advises weeks 27 to 36.',
    cadence: 'every-pregnancy',
  },
  {
    key: 'flu',
    label: 'Flu',
    fullName: 'Seasonal influenza (inactivated)',
    windowStartWeek: 0,
    windowEndWeek: 40,
    rationale:
      'Recommended at any gestational age during flu season. Pregnant patients are at higher risk for severe flu; vaccination also passes protection to baby. In Switzerland the BAG advises it in any trimester and in the 4 weeks after birth, from mid-October until the flu season starts.',
    cadence: 'once-per-season',
  },
  {
    key: 'rsv',
    label: 'RSV (Abrysvo)',
    fullName: 'Maternal RSV (Pfizer Abrysvo)',
    windowStartWeek: 32,
    // Swiss plan: 32+0 to 36+0, so from 36+1 the window has passed.
    windowEndWeek: 36,
    windowEndDay: 36 * 7,
    windowText: 'Weeks 32+0 to 36+0',
    rationale:
      'Single-dose maternal RSV vaccine during the recommended window passes antibodies to baby. Alternative is monoclonal antibody (nirsevimab) for the infant after birth — discuss with your doctor or midwife which path fits. In Switzerland the vaccination plan (BAG 2026) advises it at weeks 32 to 36, ideally at least 5 weeks before the due date, only if your due date falls between early October and end of March, and only once: after an RSV vaccine in an earlier pregnancy, your baby gets the antibody instead. You choose between this and the antibody for your baby after birth.',
    cadence: 'once-per-season',
  },
  {
    key: 'covid',
    label: 'COVID-19',
    fullName: 'COVID-19 (current formula)',
    windowStartWeek: 0,
    windowEndWeek: 40,
    rationale:
      'ACOG (2026) recommends the current COVID-19 vaccine in any trimester. Since 2025 the CDC leaves it to a decision with your doctor. Pregnancy raises the risk of severe COVID-19. In Switzerland the vaccination plan (BAG 2026) advises it in the second or third trimester.',
    cadence: 'once-per-season',
  },
];

export interface VaccineStatus {
  receivedDate?: string; // yyyy-MM-dd
  declined?: boolean;
}

export type VaccineState = Record<string, VaccineStatus>;

export const PREG_VACCINES_KEY = (userId: string) => `womanie_preg_vaccinations_${userId}`;

/** Gestational week from the due date (null outside 0–320 days). */
export function gestationalWeek(dueDate: Date | null, now = new Date()): number | null {
  if (!dueDate) return null;
  const start = new Date(dueDate);
  start.setDate(start.getDate() - 280);
  const days = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  if (days < 0 || days > 320) return null;
  return Math.floor(days / 7);
}

/** Gestational day from the due date (36+0 = 252; null outside 0–320 days). */
export function gestationalDay(dueDate: Date | null | undefined, now = new Date()): number | null {
  if (!dueDate || Number.isNaN(dueDate.getTime())) return null;
  const start = new Date(dueDate);
  start.setDate(start.getDate() - 280);
  const days = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  return days < 0 || days > 320 ? null : days;
}

/** Past the end of the window: after its last week, or after its last day when it ends on a day. */
export function windowPassed(v: Vaccine, week: number, day: number | null): boolean {
  return week > v.windowEndWeek || (v.windowEndDay != null && day != null && day > v.windowEndDay);
}

/**
 * The maternal RSV vaccine is advised only for a due date between early
 * October and end of March (Swiss vaccination plan 2026); a baby due in
 * April to September gets the antibody in October instead. Unknown due
 * date: true (no guess).
 */
export function rsvFitsDueDate(dueDate: Date | null | undefined): boolean {
  if (!dueDate || Number.isNaN(dueDate.getTime())) return true;
  const m = dueDate.getMonth();
  return m >= 9 || m <= 2;
}

/** Vaccines in their window this week and not yet marked received or "not now". */
export function vaccinesDueNow(state: VaccineState, week: number | null, dueDate?: Date | null, now = new Date()): Vaccine[] {
  if (week == null) return [];
  const day = gestationalDay(dueDate, now);
  return PREGNANCY_VACCINES.filter(v =>
    !state[v.key]?.receivedDate && !state[v.key]?.declined && week >= v.windowStartWeek && !windowPassed(v, week, day)
    && (v.key !== 'rsv' || rsvFitsDueDate(dueDate)));
}
