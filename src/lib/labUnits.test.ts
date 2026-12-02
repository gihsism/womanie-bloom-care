import { describe, it, expect } from 'vitest';
import { lpaHigh, normUnit, shownValue, toConventional, type LabMarker } from './labUnits';

const conv = (m: LabMarker, v: number, u: string | null) => toConventional(m, v, u).value;

describe('Swiss SI units to the conventional units the insights compare against', () => {
  // [marker, Swiss value, Swiss unit, expected conventional value]
  const cases: Array<[LabMarker, number, string, number]> = [
    ['hemoglobin', 120, 'g/L', 12],
    ['hemoglobin', 7.45, 'mmol/L', 12],
    ['vitaminD', 50, 'nmol/L', 20],
    ['vitaminD', 75, 'nmol/l', 30],
    ['b12', 147.6, 'pmol/L', 200],
    ['folate', 11.3, 'nmol/L', 5],
    ['testosterone', 1.73, 'nmol/L', 50],
    ['testosterone', 0.5, 'ng/mL', 50],
    ['estradiol', 110, 'pmol/L', 30],
    ['progesterone', 31.8, 'nmol/L', 10],
    ['amh', 7.85, 'pmol/L', 1.1],
    ['prolactin', 615, 'mIU/L', 29],
    ['prolactin', 615, 'mU/l', 29],
    ['cholesterol', 5.2, 'mmol/L', 201],
    ['ldl', 3.36, 'mmol/L', 130],
    ['hdl', 1.29, 'mmol/L', 50],
    ['triglycerides', 1.69, 'mmol/L', 150],
    ['calcium', 2.12, 'mmol/L', 8.5],
    ['magnesium', 0.7, 'mmol/L', 1.7],
    ['apoB', 1.0, 'g/L', 100],
    ['pth', 6.9, 'pmol/L', 65],
    ['ctx', 500, 'ng/L', 0.5],
    ['ctx', 500, 'pg/mL', 0.5],
    ['crp', 0.3, 'mg/dL', 3],
    ['alt', 0.58, 'µkat/L', 35],
    ['ast', 0.58, 'ukat/l', 35],
    ['iron', 14, 'µmol/L', 78],
  ];
  for (const [m, v, u, expected] of cases) {
    it(`${m}: ${v} ${u} = about ${expected}`, () => {
      expect(conv(m, v, u)).toBeCloseTo(expected, expected < 2 ? 1 : 0);
      expect(toConventional(m, v, u).converted).toBe(true);
    });
  }

  it('conventional units and same-number units are left as they are', () => {
    for (const [m, u] of [['vitaminD', 'ng/mL'], ['ldl', 'mg/dL'], ['estradiol', 'pg/mL'], ['amh', 'ng/mL'], ['prolactin', 'µg/L'], ['crp', 'mg/L'], ['hemoglobin', 'g/dL']] as Array<[LabMarker, string]>) {
      expect(toConventional(m, 42, u)).toEqual({ value: 42, unit: expect.any(String), converted: false });
    }
  });

  it('no unit: inferred only where the two units cannot be confused, else taken as conventional', () => {
    expect(conv('hemoglobin', 128, null)).toBeCloseTo(12.8);
    expect(conv('hemoglobin', 12.8, null)).toBe(12.8);
    expect(conv('cholesterol', 5.2, '')).toBeCloseTo(201, 0);
    expect(conv('cholesterol', 201, '')).toBe(201);
    expect(conv('ldl', 3.4, null)).toBeCloseTo(131, 0);
    expect(conv('hdl', 1.3, null)).toBeCloseTo(50, 0);
    expect(conv('calcium', 2.3, null)).toBeCloseTo(9.2, 1);
    expect(conv('apoB', 0.9, null)).toBe(90);
    expect(conv('ctx', 450, null)).toBeCloseTo(0.45);
    // Overlapping ranges: no guess.
    expect(conv('vitaminD', 45, null)).toBe(45);
    expect(conv('b12', 300, null)).toBe(300);
    expect(conv('estradiol', 150, null)).toBe(150);
  });

  it('unit spelling: case, spaces and µ / μ / u', () => {
    expect(normUnit(' µmol / L ')).toBe('umol/l');
    expect(normUnit('μkat/L')).toBe('ukat/l');
    expect(conv('vitaminD', 50, 'NMOL/L')).toBeCloseTo(20, 0);
  });
});

describe('her value as on the report', () => {
  it('keeps her unit; without one, the conventional unit unless it was inferred as SI', () => {
    expect(shownValue(62, 'nmol/L', 'vitaminD')).toBe('62 nmol/L');
    expect(shownValue(25, null, 'vitaminD')).toBe('25 ng/mL');
    expect(shownValue(5.2, null, 'cholesterol')).toBe('5.2');
    expect(shownValue(3, null)).toBe('3');
  });
});

describe('Lp(a) in its own unit', () => {
  it('high from 125 nmol/L or 50 mg/dL', () => {
    expect(lpaHigh(124, 'nmol/L')).toBe(false);
    expect(lpaHigh(125, 'nmol/L')).toBe(true);
    expect(lpaHigh(60, 'mg/dL')).toBe(true); // read as 60 nmol/L before: missed
    expect(lpaHigh(49, 'mg/dl')).toBe(false);
    expect(lpaHigh(130, null)).toBe(true);
  });
});

// Research round 23 (2026-12-02): each molar factor re-derived from the
// molar mass (g/mol) of the analyte, independently of the table:
// conventional = SI x molar mass x (unit scale). Within 0.5%.
describe('every molar factor matches the molar mass of the analyte', () => {
  const near = (a: number, b: number) => expect(Math.abs(a / b - 1)).toBeLessThan(0.005);
  it.each([
    ['vitaminD', 'nmol/L', 400.64 / 1000],      // 25-OH vitamin D3 -> ng/mL
    ['b12', 'pmol/L', 1355.4 / 1000],           // cyanocobalamin -> pg/mL
    ['folate', 'nmol/L', 441.4 / 1000],         // folic acid -> ng/mL
    ['testosterone', 'nmol/L', 288.42 / 10],    // -> ng/dL
    ['estradiol', 'pmol/L', 272.38 / 1000],     // -> pg/mL
    ['progesterone', 'nmol/L', 314.46 / 1000],  // -> ng/mL
    ['cholesterol', 'mmol/L', 386.65 / 10],     // -> mg/dL
    ['triglycerides', 'mmol/L', 885.7 / 10],    // triolein -> mg/dL
    ['calcium', 'mmol/L', 40.078 / 10],         // -> mg/dL
    ['magnesium', 'mmol/L', 24.305 / 10],       // -> mg/dL
    ['iron', 'umol/L', 55.845 / 10],            // -> µg/dL
    ['hemoglobin', 'mmol/L', 16114.5 / 10000],  // haem monomer -> g/dL
    ['pth', 'pmol/L', 9425 / 1000],             // PTH 1-84 -> pg/mL
  ] as Array<[LabMarker, string, number]>)('%s %s', (m, u, f) => near(toConventional(m, 1, u).value, f));
  it('AMH 1 ng/mL = 7.14 pmol/L (140 kDa); prolactin 1 ng/mL = 21.2 mIU/L (WHO 84/500); ALT 1 µkat/L = 60 U/L', () => {
    near(toConventional('amh', 7.14, 'pmol/L').value, 1);
    near(toConventional('prolactin', 21.2, 'mIU/L').value, 1);
    near(toConventional('alt', 1, 'ukat/L').value, 60);
  });
});
