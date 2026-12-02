import { describe, it, expect } from 'vitest';
import { fastingGlucoseHigh, glucoseMmolL, hba1cPercent, homaIR, insulinMicroUnits, isHba1cIfcc, withUnit } from './bloodSugar';

describe('fasting glucose in any unit', () => {
  it('Swiss mmol/L: high from 5.6', () => {
    expect(fastingGlucoseHigh(5.5, 'mmol/L')).toBe(false);
    expect(fastingGlucoseHigh(5.6, 'mmol/L')).toBe(true);
    expect(fastingGlucoseHigh(6.4, 'mmol/l')).toBe(true);
  });
  it('US mg/dL keeps the old rule (above 100)', () => {
    expect(fastingGlucoseHigh(100, 'mg/dL')).toBe(false);
    expect(fastingGlucoseHigh(101, 'mg/dl')).toBe(true);
  });
  it('no unit: inferred from the size of the number', () => {
    expect(fastingGlucoseHigh(5.9, null)).toBe(true);
    expect(fastingGlucoseHigh(5.2, '')).toBe(false);
    expect(fastingGlucoseHigh(104, null)).toBe(true);
    expect(fastingGlucoseHigh(92, undefined)).toBe(false);
  });
  it('converts to mmol/L', () => {
    expect(glucoseMmolL(5.4, 'mmol/L')).toBe(5.4);
    expect(glucoseMmolL(90.08, 'mg/dL')).toBeCloseTo(5.0, 2);
    expect(glucoseMmolL(90.08, null)).toBeCloseTo(5.0, 2);
  });
});

describe('HbA1c in % or mmol/mol', () => {
  it('converts IFCC mmol/mol to %, one decimal', () => {
    expect(hba1cPercent(39, 'mmol/mol')).toBe(5.7);
    expect(hba1cPercent(42, 'mmol/mol')).toBe(6.0);
    expect(hba1cPercent(48, null)).toBe(6.5); // inferred: no % value is above 20
    expect(hba1cPercent(5.9, '%')).toBe(5.9);
    expect(hba1cPercent(6.1, null)).toBe(6.1);
  });
  it('knows which unit was used', () => {
    expect(isHba1cIfcc(39, 'mmol/mol')).toBe(true);
    expect(isHba1cIfcc(5.8, '%')).toBe(false);
    expect(isHba1cIfcc(44, '')).toBe(true);
  });
});

describe('HOMA-IR in any unit', () => {
  it('gives the same result for mg/dL and the equivalent mmol/L', () => {
    const us = homaIR(10, 'µU/mL', 90.08, 'mg/dL');
    expect(us).toBeCloseTo((10 * 90.08) / 405, 2); // the old mg/dL formula
    expect(homaIR(10, 'mU/L', 5.0, 'mmol/L')).toBeCloseTo(us, 2);
  });
  it('insulin in pmol/L is converted (6 pmol/L = 1 µU/mL)', () => {
    expect(insulinMicroUnits(60, 'pmol/L')).toBe(10);
    expect(homaIR(60, 'pmol/L', 5.0, 'mmol/L')).toBeCloseTo(10 * 5 / 22.5, 3);
  });
});

it('shows a value with the lab unit', () => {
  expect(withUnit(5.9, 'mmol/L')).toBe('5.9 mmol/L');
  expect(withUnit(104, null)).toBe('104');
});
