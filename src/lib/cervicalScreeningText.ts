// Words for the cervical screening card, kept out of lib/cervicalScreening.ts
// so Home (which only needs the due rule) downloads less.
import type { TestResult, TestType } from './cervicalScreening';

/** Which test fits her age, in words (SGGG 2026). */
export function testForAge(age: number | null): string {
  if (age === null) return 'From 21 to 29 a cell test (Pap smear); from 30 a Pap smear or an HPV test, not both together.';
  if (age < 30) return 'At your age the test is a cell test (Pap smear).';
  return 'From 30 the test is a Pap smear or an HPV test, not both together.';
}

export const TEST_LABEL: Record<TestType, string> = { pap: 'Pap smear', hpv: 'HPV test', both: 'Pap smear and HPV test' };
export const RESULT_LABEL: Record<TestResult, string> = { normal: 'Normal', abnormal: 'Not normal', unknown: 'Result not known yet' };
