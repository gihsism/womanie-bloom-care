// Blood-sugar results in the unit the lab used. Swiss labs report fasting
// glucose in mmol/L (normal below 5.6) and HbA1c often in mmol/mol (IFCC)
// next to or instead of %; US sources use mg/dL and %. The lab insights
// compare against one threshold, so values are brought to mmol/L and %
// first. A missing unit is inferred from the size of the number: a fasting
// glucose under 35 can only be mmol/L (35 mg/dL would be a medical
// emergency), an HbA1c over 20 can only be mmol/mol.

/** mg/dL per mmol/L for glucose (molar mass 180.16 g/mol). */
export const GLUCOSE_MGDL_PER_MMOL = 18.016;
/** ADA: fasting glucose from 100 mg/dL = 5.6 mmol/L is above normal (prediabetes range). */
export const FASTING_GLUCOSE_HIGH_MMOL = 5.6;

const norm = (unit: string | null | undefined) => (unit ?? '').toLowerCase().replace(/\s+/g, '');

/** Fasting glucose in mmol/L, from mmol/L or mg/dL. */
export function glucoseMmolL(value: number, unit: string | null | undefined): number {
  const u = norm(unit);
  if (u.includes('mmol')) return value;
  if (u.includes('mg')) return value / GLUCOSE_MGDL_PER_MMOL;
  return value < 35 ? value : value / GLUCOSE_MGDL_PER_MMOL;
}

/** Above the normal fasting range (ADA: from 100 mg/dL / 5.6 mmol/L). */
export function fastingGlucoseHigh(value: number, unit: string | null | undefined): boolean {
  // mg/dL keeps the rule it always had (> 100); mmol/L uses 5.6, the
  // value Swiss labs print as the top of the normal fasting range.
  const u = norm(unit);
  const isMg = u.includes('mg') || (!u.includes('mmol') && value >= 35);
  return isMg ? value > 100 : value >= FASTING_GLUCOSE_HIGH_MMOL;
}

/** HbA1c in %, one decimal, from % (NGSP) or mmol/mol (IFCC): % = mmol/mol / 10.929 + 2.15. */
export function hba1cPercent(value: number, unit: string | null | undefined): number {
  const u = norm(unit);
  const isIfcc = u.includes('mmol') || (!u.includes('%') && value > 20);
  const pct = isIfcc ? value / 10.929 + 2.15 : value;
  return Math.round(pct * 10) / 10;
}

/** True when the HbA1c was reported in mmol/mol (stated or inferred). */
export function isHba1cIfcc(value: number, unit: string | null | undefined): boolean {
  const u = norm(unit);
  return u.includes('mmol') || (!u.includes('%') && value > 20);
}

/** Fasting insulin in µU/mL (= mU/L), from that or pmol/L (1 µU/mL = 6 pmol/L, the factor HOMA uses). */
export function insulinMicroUnits(value: number, unit: string | null | undefined): number {
  return norm(unit).includes('pmol') ? value / 6 : value;
}

/** HOMA-IR = insulin (µU/mL) x glucose (mmol/L) / 22.5, whatever units the lab used. */
export function homaIR(insulin: number, insulinUnit: string | null | undefined, glucose: number, glucoseUnit: string | null | undefined): number {
  return (insulinMicroUnits(insulin, insulinUnit) * glucoseMmolL(glucose, glucoseUnit)) / 22.5;
}

/** "5.9 mmol/L" / "104 mg/dL": the value with the lab's unit, as she sees it on her report. */
export function withUnit(value: number, unit: string | null | undefined): string {
  const u = (unit ?? '').trim();
  return u ? `${value} ${u}` : String(value);
}
