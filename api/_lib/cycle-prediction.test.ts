import { describe, it, expect } from 'vitest';
import {
  computeCyclePrediction,
  type PeriodRecord,
  type PredictionHealthContext,
} from './cycle-prediction';

/** Add `n` days to a yyyy-MM-dd string. */
function addStr(iso: string, n: number): string {
  const [y, mo, d] = iso.split('-').map(Number);
  const dt = new Date(y, mo - 1, d + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Period record starting at `start`, ending +4 days (5-day period). */
const p = (start: string): PeriodRecord => ({
  period_start_date: start,
  period_end_date: addStr(start, 4),
  cycle_length: 28,
});

/** Build a chain of period records from an initial start and successive cycle lengths. */
function buildPeriods(firstStart: string, cycleLengths: number[]): PeriodRecord[] {
  const records: PeriodRecord[] = [p(firstStart)];
  let cur = firstStart;
  for (const len of cycleLengths) {
    cur = addStr(cur, len);
    records.push(p(cur));
  }
  return records;
}

/** Minimal health context — all flags clear, no lab data. */
const ctx = (overrides: Partial<PredictionHealthContext> = {}): PredictionHealthContext => ({
  age: 30,
  labs: {},
  tshOutOfRange: null,
  highFsh: null,
  menopausalFsh: null,
  pcosLhFshPattern: null,
  highProlactin: null,
  highTestosterone: null,
  ...overrides,
});

const NOW = new Date(2026, 7, 1); // 2026-08-01, after all test periods

// 4 periods, 3 × 28-day cycles, SD = 0 → tier 4, baseWindow = 1
const REGULAR_28 = buildPeriods('2026-01-01', [28, 28, 28]);

describe('tier assignment', () => {
  it('tier 1 — no data at all, falls back to 28-day population default', () => {
    const r = computeCyclePrediction({ periodRecords: [], daySignals: {} }, NOW);
    expect(r.tier).toBe(1);
    expect(r.averageCycleLength).toBe(28);
    expect(r.confidenceLevel).toBe('low');
  });

  it('tier 2 — no periods, onboarding estimates given', () => {
    const r = computeCyclePrediction({
      periodRecords: [],
      daySignals: {},
      onboardingEstimates: { cycleLength: 30, periodLength: 6, lastPeriodStart: '2026-07-01' },
    }, NOW);
    expect(r.tier).toBe(2);
    expect(r.averageCycleLength).toBe(30);
  });

  it('tier 3 — fewer than 3 valid cycle gaps', () => {
    // 3 records → 2 valid gaps → tier 3
    const r = computeCyclePrediction({ periodRecords: buildPeriods('2026-01-01', [28, 28]), daySignals: {} }, NOW);
    expect(r.tier).toBe(3);
  });

  it('tier 4 — 3+ valid cycle gaps, uses weighted average', () => {
    const r = computeCyclePrediction({ periodRecords: REGULAR_28, daySignals: {} }, NOW);
    expect(r.tier).toBe(4);
    expect(r.averageCycleLength).toBe(28);
    expect(r.cyclesCounted).toBe(3);
  });
});

describe('risk factors', () => {
  it('TSH out of range — widens confidence window and adds riskFactor message', () => {
    const r = computeCyclePrediction({
      periodRecords: REGULAR_28,
      daySignals: {},
      healthContext: ctx({ tshOutOfRange: true, labs: { tsh: { value: 5.2, unit: 'mIU/L', dateRecorded: null } } }),
    }, NOW);
    expect(r.confidenceWindow).toBe(2); // 1 (SD=0, regular) + 1
    expect(r.riskFactors.some(s => s.includes('TSH'))).toBe(true);
  });

  it('high FSH (non-menopausal) — widens confidence window and adds diminished-reserve message', () => {
    const r = computeCyclePrediction({
      periodRecords: REGULAR_28,
      daySignals: {},
      healthContext: ctx({ highFsh: true, labs: { fsh: { value: 12, unit: 'IU/L', dateRecorded: null } } }),
    }, NOW);
    expect(r.confidenceWindow).toBe(2);
    expect(r.riskFactors.some(s => s.includes('diminished ovarian reserve'))).toBe(true);
  });

  it('menopausal FSH — uses menopausal message, not diminished-reserve message', () => {
    const r = computeCyclePrediction({
      periodRecords: REGULAR_28,
      daySignals: {},
      healthContext: ctx({ menopausalFsh: true, highFsh: true, labs: { fsh: { value: 42, unit: 'IU/L', dateRecorded: null } } }),
    }, NOW);
    expect(r.riskFactors.some(s => s.includes('menopausal range'))).toBe(true);
    expect(r.riskFactors.some(s => s.includes('diminished ovarian reserve'))).toBe(false);
  });

  it('PCOS LH/FSH pattern — widens confidence window by 2 and adds PCOS message', () => {
    const r = computeCyclePrediction({
      periodRecords: REGULAR_28,
      daySignals: {},
      healthContext: ctx({ pcosLhFshPattern: true }),
    }, NOW);
    expect(r.confidenceWindow).toBe(3); // 1 (regular) + 2
    expect(r.riskFactors.some(s => s.includes('PCOS'))).toBe(true);
  });

  it('high prolactin — adds riskFactor message', () => {
    const r = computeCyclePrediction({
      periodRecords: REGULAR_28,
      daySignals: {},
      healthContext: ctx({ highProlactin: true, labs: { prolactin: { value: 35, unit: 'ng/mL', dateRecorded: null } } }),
    }, NOW);
    expect(r.riskFactors.some(s => s.includes('Prolactin'))).toBe(true);
  });

  it('high testosterone — adds riskFactor message', () => {
    const r = computeCyclePrediction({
      periodRecords: REGULAR_28,
      daySignals: {},
      healthContext: ctx({ highTestosterone: true, labs: { testosterone_total: { value: 90, unit: 'ng/dL', dateRecorded: null } } }),
    }, NOW);
    expect(r.riskFactors.some(s => s.includes('testosterone'))).toBe(true);
  });

  it('clean health context — no risk factors', () => {
    const r = computeCyclePrediction({ periodRecords: REGULAR_28, daySignals: {}, healthContext: ctx() }, NOW);
    expect(r.riskFactors).toHaveLength(0);
  });
});

describe('age adjustment', () => {
  // 5 periods, 4 cycles [34, 32, 26, 24]: mean ≈ 29, SD ≈ 4.1 (above 3-day threshold, below 5-day)
  const VARIABLE = buildPeriods('2026-01-01', [24, 26, 32, 34]);

  it('SD > 3 → irregular without age context', () => {
    const r = computeCyclePrediction({ periodRecords: VARIABLE, daySignals: {}, healthContext: ctx({ age: 35 }) }, NOW);
    expect(r.ageAdjusted).toBe(false);
    expect(r.isRegular).toBe(false);
  });

  it('SD < 5 → regular at age 40+ (perimenopausal threshold)', () => {
    const r = computeCyclePrediction({ periodRecords: VARIABLE, daySignals: {}, healthContext: ctx({ age: 40 }) }, NOW);
    expect(r.ageAdjusted).toBe(true);
    expect(r.isRegular).toBe(true);
  });
});

describe('anomaly detection', () => {
  it('flags a period that is overdue (> avgCycleLength days since end and > 45)', () => {
    const recs = [{ period_start_date: '2026-01-01', period_end_date: '2026-01-05', cycle_length: 28 }];
    const now = new Date(2026, 1, 20); // 2026-02-20: 46 days after Jan 5
    const r = computeCyclePrediction({ periodRecords: recs, daySignals: {} }, now);
    expect(r.currentCycleAnomaly).toBe(true);
    expect(r.anomalyMessage).toMatch(/days late/);
  });

  it('no anomaly when the period ended recently', () => {
    const recs = [{ period_start_date: '2026-01-01', period_end_date: '2026-01-05', cycle_length: 28 }];
    const now = new Date(2026, 0, 30); // 2026-01-30: 25 days after Jan 5, below 45-day floor
    const r = computeCyclePrediction({ periodRecords: recs, daySignals: {} }, now);
    expect(r.currentCycleAnomaly).toBe(false);
  });
});

describe('cycle trend', () => {
  it('detects lengthening when recent cycles are longer than older ones', () => {
    // 7 periods: 3 × 28-day, then 3 × 34-day cycles
    const recs = buildPeriods('2026-01-01', [28, 28, 28, 34, 34, 34]);
    const r = computeCyclePrediction({ periodRecords: recs, daySignals: {} }, new Date(2026, 10, 1));
    expect(r.cycleTrend).toBe('lengthening');
  });
});

describe('manual overrides', () => {
  it('cycleLength override wins over the computed weighted average', () => {
    // REGULAR_28 weighted average = 28; override to 35
    const r = computeCyclePrediction({
      periodRecords: REGULAR_28,
      daySignals: {},
      manualOverrides: { cycleLength: 35 },
    }, NOW);
    expect(r.averageCycleLength).toBe(35);
  });
});

describe('pregnancy break', () => {
  it('gap crossing a declared break is silently skipped, not counted as excluded', () => {
    const recs = [
      p('2026-01-01'),
      p('2026-04-15'), // 104-day gap from period 1 (too long; crosses break)
      p('2026-05-13'), // 28-day gap from period 2 (normal)
    ];
    const withBreak = computeCyclePrediction({
      periodRecords: recs,
      daySignals: {},
      breaks: [{ start: '2026-01-15', end: '2026-04-10' }],
    }, NOW);
    const withoutBreak = computeCyclePrediction({ periodRecords: recs, daySignals: {} }, NOW);

    expect(withBreak.excludedCycles).toBe(0);   // gap silently skipped by break
    expect(withoutBreak.excludedCycles).toBe(1); // 104-day gap counted as out-of-range
  });
});
