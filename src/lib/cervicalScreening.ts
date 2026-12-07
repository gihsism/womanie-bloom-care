// Cervical screening (smear / HPV test) for the stages before menopause:
// her tests with their results, and when the next one is due. Pure
// functions, unit-tested; the card is CervicalScreeningCard, Home's Today
// row comes from cervicalDueForHome().
//
// Schedule: SGGG expert letter 97 (30 June 2026), as already used by the
// menopause "Preventive screening" card (api/_lib/screenings.ts): every
// 3 years from 21 to 70 when results are normal; a cell test (Pap) from
// 21 to 29, a Pap or an HPV test from 30, not both together. After an
// abnormal result the interval is whatever her gynaecologist set, so the
// app asks for that date instead of guessing one.
//
// Storage: account-synced device key womanie_cervical_{uid} (list of
// tests). Saving also sets "pap" in womanie_screenings_{uid}, so the
// menopause card knows the last test after a stage change.

import { addMonths, differenceInCalendarDays, parseISO } from 'date-fns';

export const AGE_FROM = 21;
export const AGE_TO = 70;
export const INTERVAL_MONTHS = 36;
export const DUE_SOON_DAYS = 60;
export const HOME_DUE_DAYS = 30;
/** Stages with this card (menopause stages use the Preventive screening card). */
export const CERVICAL_STAGES = ['menstrual-cycle', 'conception', 'contraception', 'ivf'];

export type TestType = 'pap' | 'hpv' | 'both';
export type TestResult = 'normal' | 'abnormal' | 'unknown';

export interface CervicalTest {
  date: string; // YYYY-MM-DD
  test: TestType;
  result: TestResult;
  /** Next check date her gynaecologist gave (after an abnormal result, or any other plan). */
  followUp?: string | null;
}

export const cervicalKey = (uid: string) => `womanie_cervical_${uid}`;

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Stored list, oldest first, junk dropped. */
export function parseTests(raw: unknown): CervicalTest[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is CervicalTest => !!t && typeof t === 'object' && isDay((t as CervicalTest).date)
      && ['pap', 'hpv', 'both'].includes((t as CervicalTest).test)
      && ['normal', 'abnormal', 'unknown'].includes((t as CervicalTest).result))
    .map(t => ({ date: t.date, test: t.test, result: t.result, followUp: isDay(t.followUp) ? t.followUp : null }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(-30);
}

export type CervicalState =
  | { kind: 'too-young' }
  | { kind: 'past-70'; last: CervicalTest | null }
  | { kind: 'none' }
  | { kind: 'follow-up-unknown'; last: CervicalTest }
  | { kind: 'scheduled'; last: CervicalTest; due: Date; days: number; status: 'overdue' | 'due-soon' | 'up-to-date'; byDoctor: boolean };

export function cervicalState(tests: CervicalTest[], age: number | null, today = new Date()): CervicalState {
  if (age !== null && age < AGE_FROM) return { kind: 'too-young' };
  const last = tests[tests.length - 1] ?? null;
  if (age !== null && age > AGE_TO && (!last || last.result !== 'abnormal')) return { kind: 'past-70', last };
  if (!last) return { kind: 'none' };
  let due: Date;
  let byDoctor = false;
  if (last.followUp) { due = parseISO(last.followUp); byDoctor = true; }
  else if (last.result === 'abnormal') return { kind: 'follow-up-unknown', last };
  else due = addMonths(parseISO(last.date), INTERVAL_MONTHS);
  const days = differenceInCalendarDays(due, today);
  const status = days < 0 ? 'overdue' : days <= DUE_SOON_DAYS ? 'due-soon' : 'up-to-date';
  return { kind: 'scheduled', last, due, days, status, byDoctor };
}

/** Which test fits her age, in words (SGGG 2026). */
export function testForAge(age: number | null): string {
  if (age === null) return 'From 21 to 29 a cell test (Pap smear); from 30 a Pap smear or an HPV test, not both together.';
  if (age < 30) return 'At your age the test is a cell test (Pap smear).';
  return 'From 30 the test is a Pap smear or an HPV test, not both together.';
}

/** Home's Today row: due within 30 days or overdue; nothing without a logged test. */
export function cervicalDueForHome(tests: CervicalTest[], age: number | null, mode: string, today = new Date()): { label: string; overdue: boolean } | null {
  if (!CERVICAL_STAGES.includes(mode)) return null;
  const s = cervicalState(tests, age, today);
  if (s.kind === 'follow-up-unknown') return null;
  if (s.kind !== 'scheduled' || s.days > HOME_DUE_DAYS) return null;
  return s.days < 0
    ? { label: s.byDoctor ? 'Your follow-up cervical check is due: time to book' : 'Cervical screening is due again: time to book', overdue: true }
    : { label: s.byDoctor ? 'Follow-up cervical check soon: time to book' : 'Cervical screening due soon: time to book', overdue: false };
}

export const TEST_LABEL: Record<TestType, string> = { pap: 'Pap smear', hpv: 'HPV test', both: 'Pap smear and HPV test' };
export const RESULT_LABEL: Record<TestResult, string> = { normal: 'Normal', abnormal: 'Not normal', unknown: 'Result not known yet' };
