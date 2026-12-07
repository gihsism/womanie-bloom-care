// Fertility and contraception after the birth. Pure functions,
// unit-tested; the card is PostpartumContraceptionCard.
//
// Source: NHS "Sex and contraception after birth" and the FSRH guideline
// "Contraception After Pregnancy" (2017, amended 2020), which the NHS page
// follows (read 2026-12-07):
// - Pregnancy is possible from about 3 weeks after the birth, even while
//   breastfeeding and before periods return.
// - Breastfeeding works as contraception (lactational amenorrhoea, LAM)
//   only while all three hold: exclusively breastfeeding (no formula,
//   solids or dummy; no long gaps, night feeds kept), baby under 6
//   months, no periods (not even spotting).
// - From the birth, also while breastfeeding: implant, injection,
//   progestogen-only pill, condoms; IUD / IUS within 48 hours of the
//   birth, otherwise from 4 weeks.
// - Combined pill, ring or patch: from 3 weeks if not breastfeeding and no
//   blood-clot risk factors; usually from 6 weeks if breastfeeding.
// - Diaphragm or cap: from about 6 weeks (re-fit if used before).
// - NHS suggests waiting at least 12 months before the next pregnancy.

export const FERTILE_FROM_WEEKS = 3;
export const LAM_MAX_WEEKS = 26; // under 6 months

export interface LamAnswers {
  exclusive: boolean; // only breast milk, feeds day and night
  noPeriods: boolean; // no period or spotting since the birth
}

/** LAM can be relied on only while every condition holds; unknown baby age = not confirmed. */
export function lamWorks(a: LamAnswers, babyWeeks: number | null): boolean {
  return a.exclusive && a.noPeriods && babyWeeks !== null && babyWeeks < LAM_MAX_WEEKS;
}

export interface MethodRow {
  name: string;
  /** "Now" or "From week N" (whole weeks since the birth), for her situation. */
  when: string;
  ready: boolean | null; // null = birth date unknown
  note?: string;
}

function at(fromWeek: number, weeks: number | null): { when: string; ready: boolean | null } {
  if (fromWeek === 0) return { when: 'From the birth', ready: true };
  return { when: weeks !== null && weeks >= fromWeek ? 'Now' : `From week ${fromWeek}`, ready: weeks === null ? null : weeks >= fromWeek };
}

export function methodRows(weeks: number | null, breastfeeding: boolean): MethodRow[] {
  const combined = breastfeeding ? 6 : 3;
  return [
    { name: 'Implant', ...at(0, weeks) },
    { name: 'Injection', ...at(0, weeks) },
    { name: 'Progestogen-only pill', ...at(0, weeks) },
    { name: 'Condoms', ...at(0, weeks) },
    { name: 'Coil (IUD or hormonal IUS)', ...at(4, weeks), note: 'Or within 48 hours of the birth' },
    {
      name: 'Combined pill, ring or patch', ...at(combined, weeks),
      note: breastfeeding ? 'Usually from 6 weeks while breastfeeding' : 'If you have no blood-clot risk factors',
    },
    { name: 'Diaphragm or cap', ...at(6, weeks), note: 'Have it re-fitted if you used one before' },
  ];
}

/** Whole weeks since the birth, or null. */
export function weeksSince(birthIso: string | null | undefined, now = new Date()): number | null {
  if (!birthIso || !/^\d{4}-\d{2}-\d{2}/.test(birthIso)) return null;
  const [y, m, d] = birthIso.slice(0, 10).split('-').map(Number);
  const days = Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / 86_400_000);
  return days >= 0 ? Math.floor(days / 7) : null;
}

export function contraceptionQuestions(breastfeeding: boolean): Array<{ id: string; text: string }> {
  return [
    { id: 'pp-contra:which', text: `Which contraception suits me now${breastfeeding ? ' that I am breastfeeding' : ''}, and from when can I start it?` },
    { id: 'pp-contra:spacing', text: 'How long do you advise waiting before another pregnancy, for my recovery?' },
  ];
}
