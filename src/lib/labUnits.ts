// Lab results in the unit the lab used. Swiss labs mostly report SI units
// (mmol/L, nmol/L, pmol/L, g/L), US sources conventional ones (mg/dL,
// ng/mL, pg/mL, g/dL). The app's insight rules were written with
// conventional thresholds, so every value is brought to the conventional
// unit before it is compared (toConventional). The sentence she reads
// still shows her own value and unit (shownValue).
//
// Factors (to the conventional unit) are the standard molar conversions:
//   hemoglobin  g/L x 0.1 -> g/dL; mmol/L x 1.611
//   vitamin D   nmol/L / 2.496 -> ng/mL
//   B12         pmol/L x 1.355 -> pg/mL
//   folate      nmol/L / 2.266 -> ng/mL
//   testosterone nmol/L x 28.84 -> ng/dL
//   estradiol   pmol/L / 3.671 -> pg/mL
//   progesterone nmol/L / 3.18 -> ng/mL
//   AMH         pmol/L / 7.14 -> ng/mL
//   prolactin   mIU/L / 21.2 -> ng/mL (WHO standard 84/500)
//   cholesterol, LDL, HDL  mmol/L x 38.67 -> mg/dL
//   triglycerides mmol/L x 88.57 -> mg/dL
//   calcium     mmol/L x 4.008 -> mg/dL
//   magnesium   mmol/L x 2.431 -> mg/dL
//   ApoB        g/L x 100 -> mg/dL
//   PTH         pmol/L x 9.43 -> pg/mL (ng/L = pg/mL)
//   CTX         ng/L (= pg/mL) / 1000 -> ng/mL
//   CRP         mg/dL x 10 -> mg/L
//   ALT, AST    µkat/L x 60 -> U/L
//   iron        µmol/L x 5.585 -> µg/dL
// Units that are the same number (ferritin µg/L = ng/mL, TSH mU/L =
// µIU/mL, FSH/LH IU/L = mIU/mL, hCG IU/L = mIU/mL) need nothing.
//
// No unit on the result: only where the two units cannot be confused
// (e.g. a hemoglobin of 128 can only be g/L, a total cholesterol of 5.2
// only mmol/L) is the unit inferred; otherwise the number is taken as
// conventional, as before.

export type LabMarker =
  | 'hemoglobin' | 'vitaminD' | 'b12' | 'folate' | 'testosterone' | 'estradiol' | 'progesterone'
  | 'amh' | 'prolactin' | 'cholesterol' | 'ldl' | 'hdl' | 'triglycerides' | 'calcium' | 'magnesium'
  | 'apoB' | 'pth' | 'ctx' | 'crp' | 'alt' | 'ast' | 'iron';

interface Rule {
  /** The conventional unit the thresholds use. */
  unit: string;
  /** [unit test on the normalised unit, factor to the conventional unit] */
  from: Array<[(u: string) => boolean, number]>;
  /** No unit given: this number can only be in the SI unit (factor siFactor). */
  inferSi?: (v: number) => boolean;
  siFactor?: number;
}

const has = (...parts: string[]) => (u: string) => parts.some(p => u.includes(p));
const is = (...units: string[]) => (u: string) => units.includes(u);
const MMOL_CHOL = 38.67;

const RULES: Record<LabMarker, Rule> = {
  hemoglobin: { unit: 'g/dL', from: [[is('g/l'), 0.1], [has('mmol'), 1.611]], inferSi: v => v > 25, siFactor: 0.1 },
  vitaminD: { unit: 'ng/mL', from: [[has('nmol'), 1 / 2.496]] },
  b12: { unit: 'pg/mL', from: [[has('pmol'), 1.355]] },
  folate: { unit: 'ng/mL', from: [[has('nmol'), 1 / 2.266]] },
  testosterone: { unit: 'ng/dL', from: [[has('nmol'), 28.84], [is('ng/ml', 'ug/l'), 100]] },
  estradiol: { unit: 'pg/mL', from: [[has('pmol'), 1 / 3.671]] },
  progesterone: { unit: 'ng/mL', from: [[has('nmol'), 1 / 3.18]] },
  amh: { unit: 'ng/mL', from: [[has('pmol'), 1 / 7.14]] },
  prolactin: { unit: 'ng/mL', from: [[has('miu', 'mu/l', 'mie'), 1 / 21.2]] },
  cholesterol: { unit: 'mg/dL', from: [[has('mmol'), MMOL_CHOL]], inferSi: v => v < 20, siFactor: MMOL_CHOL },
  ldl: { unit: 'mg/dL', from: [[has('mmol'), MMOL_CHOL]], inferSi: v => v < 15, siFactor: MMOL_CHOL },
  hdl: { unit: 'mg/dL', from: [[has('mmol'), MMOL_CHOL]], inferSi: v => v < 5, siFactor: MMOL_CHOL },
  triglycerides: { unit: 'mg/dL', from: [[has('mmol'), 88.57]], inferSi: v => v < 15, siFactor: 88.57 },
  calcium: { unit: 'mg/dL', from: [[has('mmol'), 4.008]], inferSi: v => v < 5, siFactor: 4.008 },
  magnesium: { unit: 'mg/dL', from: [[has('mmol'), 2.431]] },
  apoB: { unit: 'mg/dL', from: [[is('g/l'), 100]], inferSi: v => v < 5, siFactor: 100 },
  pth: { unit: 'pg/mL', from: [[has('pmol'), 9.43]] },
  ctx: { unit: 'ng/mL', from: [[is('ng/l', 'pg/ml'), 0.001]], inferSi: v => v > 10, siFactor: 0.001 },
  crp: { unit: 'mg/L', from: [[is('mg/dl'), 10]] },
  alt: { unit: 'U/L', from: [[has('kat'), 60]] },
  ast: { unit: 'U/L', from: [[has('kat'), 60]] },
  iron: { unit: 'µg/dL', from: [[has('mol'), 5.585]] },
};

/** Lower case, no spaces, µ/μ written as u. */
export const normUnit = (unit: string | null | undefined) =>
  (unit ?? '').toLowerCase().replace(/\s+/g, '').replace(/[µμ]/g, 'u');

/** The value in the conventional unit the insight thresholds use. */
export function toConventional(marker: LabMarker, value: number, unit: string | null | undefined): { value: number; unit: string; converted: boolean } {
  const rule = RULES[marker];
  const u = normUnit(unit);
  if (u) {
    for (const [test, factor] of rule.from) {
      if (test(u)) return { value: value * factor, unit: rule.unit, converted: true };
    }
    return { value, unit: rule.unit, converted: false };
  }
  if (rule.inferSi && rule.siFactor && rule.inferSi(value)) {
    return { value: value * rule.siFactor, unit: rule.unit, converted: true };
  }
  return { value, unit: rule.unit, converted: false };
}

/** The conventional unit of a marker (for wording a reference value). */
export const conventionalUnit = (marker: LabMarker) => RULES[marker].unit;

/**
 * Her value as she reads it on the report: "62 nmol/L". Without a unit on
 * the result, the conventional unit (or nothing when it was inferred as SI,
 * since the guess could be wrong).
 */
export function shownValue(value: number, unit: string | null | undefined, marker?: LabMarker): string {
  const u = (unit ?? '').trim();
  if (u) return `${value} ${u}`;
  if (marker && !toConventional(marker, value, unit).converted) return `${value} ${conventionalUnit(marker)}`;
  return String(value);
}

/**
 * Lp(a) has no exact conversion between mg/dL (mass) and nmol/L (particle
 * number). The risk line is compared in the lab's own unit: from 125 nmol/L
 * or 50 mg/dL (ESC/EAS 2022 consensus, the two figures it treats as
 * equivalent). No unit: taken as nmol/L, as before.
 */
export function lpaHigh(value: number, unit: string | null | undefined): boolean {
  return normUnit(unit).includes('mg') ? value >= 50 : value >= 125;
}
