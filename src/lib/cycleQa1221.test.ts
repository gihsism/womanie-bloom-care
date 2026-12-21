import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { computeCyclePhase } from './cycle-phase';
import { periodLateBy, periodTiming, storedCycleLength, periodDaysUntilWithOvulation } from './periodLate';
import { cycleQuestion } from './chatSuggestions';
import { getCurrentCycleDay, getPredictionMessage } from '@/hooks/useCyclePrediction';
import { computeCyclePrediction, type CyclePrediction, type PeriodRecord } from '../../api/_lib/cycle-prediction';

// QA 2026-12-21, period / cycle tracking (docs/qa-2026-12-21-cycle.md).

const tz = process.env.TZ;
afterAll(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; });
afterEach(() => { vi.useRealTimers(); });

describe('AI chat cycle phase (computeCyclePhase)', () => {
  it('a period that has not come on its predicted day is late, not "currently menstruating"', () => {
    // Last start 1 Dec, 28-day cycle: due 29 Dec. On 31 Dec (cycle day 31)
    // the % wrap made it cycle day 3 and told the AI she is menstruating.
    const r = computeCyclePhase([{ period_start_date: '2026-12-01', cycle_length: 28 }], new Date(2026, 11, 31, 12).getTime());
    expect(r).not.toBeNull();
    expect(r!.phase).toBe('late');
    expect(r!.daysSinceLastPeriod).toBe(30);
    expect(r!.daysToNextPeriod).toBe(0);
    expect(r!.summary).not.toMatch(/menstruating/i);
    expect(r!.summary).toMatch(/cycle day 31/i);
    expect(r!.summary).toMatch(/2 days ago/);
  });

  describe('counts local calendar days (Zurich)', () => {
    beforeAll(() => { process.env.TZ = 'Europe/Zurich'; });
    afterAll(() => { process.env.TZ = 'UTC'; });
    it('at 00:30 on 15 Dec a period that started 1 Dec is cycle day 15, not 14', () => {
      const r = computeCyclePhase([{ period_start_date: '2026-12-01', cycle_length: 28 }], new Date(2026, 11, 15, 0, 30).getTime());
      expect(r!.daysSinceLastPeriod).toBe(14);
      expect(r!.summary).toMatch(/Cycle day 15 of ~28/);
    });
  });

  describe('counts local calendar days (New York)', () => {
    beforeAll(() => { process.env.TZ = 'America/New_York'; });
    afterAll(() => { process.env.TZ = 'UTC'; });
    it('at 21:00 on 14 Dec it is still cycle day 14, not 15', () => {
      const r = computeCyclePhase([{ period_start_date: '2026-12-01', cycle_length: 28 }], new Date(2026, 11, 14, 21, 0).getTime());
      expect(r!.daysSinceLastPeriod).toBe(13);
    });
  });
});

describe('calendar cycle day (getCurrentCycleDay)', () => {
  it('keeps counting past the predicted day instead of wrapping to day 3', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 31, 9));
    expect(getCurrentCycleDay(new Date(2026, 11, 1))).toBe(31);
  });

  it('never wraps (the calendar says "No period logged" past 14 days late)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 1, 15, 9)); // 76 days after 1 Dec
    expect(getCurrentCycleDay(new Date(2026, 11, 1))).toBe(77);
  });

  it('a start in the future gives 0', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 1, 9));
    expect(getCurrentCycleDay(new Date(2026, 11, 3))).toBe(0);
  });

  describe('across the spring DST change (Zurich)', () => {
    beforeAll(() => { process.env.TZ = 'Europe/Zurich'; });
    afterAll(() => { process.env.TZ = 'UTC'; });
    it('turns over at local midnight', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2027, 2, 30, 0, 30)); // DST began 28 Mar
      expect(getCurrentCycleDay(new Date(2027, 2, 20))).toBe(11);
    });
  });
});

describe('one rule for "late" (periodTiming)', () => {
  it('a period moved later by this cycle\'s ovulation is not late while that day is ahead', () => {
    const now = new Date(2026, 11, 31, 9); // 2 days past 1 Dec + 28
    expect(periodTiming('2026-12-01', 28, now)?.lateBy).toBe(2);
    expect(periodTiming('2026-12-01', 28, now, new Date(2027, 0, 3))?.lateBy).toBe(0);
    // ...but once that day has passed too, she is late again (by the stored rule).
    expect(periodTiming('2026-12-01', 28, now, new Date(2026, 11, 30))?.lateBy).toBe(2);
  });
  it('past 14 days late is stale, not late', () => {
    expect(periodTiming('2026-12-01', 28, new Date(2027, 0, 13))).toEqual({ daysSince: 43, lateBy: 0, stale: true });
    expect(periodTiming('2026-12-01', 28, new Date(2027, 0, 12))).toEqual({ daysSince: 42, lateBy: 14, stale: false });
  });
  it('AI chat, calendar and Home read the same stored length', () => {
    expect(storedCycleLength(32)).toBe(32);
    expect(storedCycleLength(null)).toBe(28);
    const r = computeCyclePhase([{ period_start_date: '2026-12-01', cycle_length: 32 }], new Date(2027, 0, 4, 9).getTime());
    expect(r?.phase).toBe('late');
    expect(periodLateBy('2026-12-01', storedCycleLength(32), new Date(2027, 0, 4, 9))).toBe(2);
  });
  it('Home counts to the ovulation-based day instead of "late"', () => {
    const now = new Date(2026, 11, 31, 9);
    expect(periodDaysUntilWithOvulation(-2, { periodFromOvulation: true, predictedPeriodStart: new Date(2027, 0, 3) }, now)).toBe(3);
    expect(periodDaysUntilWithOvulation(-2, { periodFromOvulation: false, predictedPeriodStart: new Date(2027, 0, 26) }, now)).toBe(-2);
    expect(periodDaysUntilWithOvulation(null, null, now)).toBeNull();
  });
  it('the prediction flags a period worked out from this cycle\'s LH surge', () => {
    // 28-day cycles; this cycle (started 1 Dec) had its first positive LH on 25 Dec (late ovulation, 26 Dec).
    const p = computeCyclePrediction({
      periodRecords: [{ period_start_date: '2026-12-01', period_end_date: '2026-12-05', cycle_length: 28 }],
      daySignals: { '2026-12-25': { date: '2026-12-25', symptoms: [], intercourse: [], mood: [], discharge: 'none', notes: 'LH test: positive' } },
    }, new Date(2026, 11, 31, 9));
    expect(p.periodFromOvulation).toBe(true);
    expect(p.predictedPeriodStart.getTime()).toBe(new Date(2027, 0, 9).getTime());
    expect(periodTiming('2026-12-01', 28, new Date(2026, 11, 31, 9), p.predictedPeriodStart)?.lateBy).toBe(0);
  });
});

describe('AI chat suggestion when late', () => {
  it('asks what could cause a late period', () => {
    expect(cycleQuestion('late', 'menstrual-cycle')).toBe('My period is late — what could cause it?');
    expect(cycleQuestion('no-recent-period', 'menstrual-cycle')).toBeNull();
  });
});

describe('period late on the calendar page (periodLateBy)', () => {
  it('counts days past last start + average cycle', () => {
    expect(periodLateBy('2026-12-01', 28, new Date(2026, 11, 31, 9))).toBe(2);
  });
  it('0 before or on the due day', () => {
    expect(periodLateBy('2026-12-01', 28, new Date(2026, 11, 29, 23))).toBe(0);
    expect(periodLateBy('2026-12-01', 28, new Date(2026, 11, 10))).toBe(0);
  });
  it('0 once the log is stale (beyond 14 days, as Home)', () => {
    expect(periodLateBy('2026-12-01', 28, new Date(2027, 0, 20))).toBe(0);
  });
  it('0 without data', () => {
    expect(periodLateBy(null, 28, new Date())).toBe(0);
    expect(periodLateBy('not a date', 28, new Date())).toBe(0);
    expect(periodLateBy('2026-12-01', 0, new Date())).toBe(0);
  });
  it('the prediction itself has rolled on, so the late card cannot use it', () => {
    // Why TodayStatusCard needs periodLateBy: predictedPeriodStart is moved a
    // whole cycle ahead once the due day has passed.
    const p = computeCyclePrediction({
      periodRecords: [{ period_start_date: '2026-12-01', period_end_date: '2026-12-05', cycle_length: 28 }],
      daySignals: {},
    }, new Date(2026, 11, 31, 9));
    expect(p.predictedPeriodStart.getTime()).toBe(new Date(2027, 0, 26).getTime());
  });
});

const rec = (start: string): PeriodRecord => ({ period_start_date: start, period_end_date: null, cycle_length: 28 });
function starts(first: string, gaps: number[]): PeriodRecord[] {
  const [y, m, d] = first.split('-').map(Number);
  const out = [rec(first)];
  let t = new Date(y, m - 1, d);
  for (const g of gaps) {
    t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + g);
    out.push(rec(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`));
  }
  return out;
}
const ctx = (o: Record<string, unknown> = {}) => ({
  age: null, labs: {}, tshOutOfRange: null, highFsh: null, menopausalFsh: null,
  pcosLhFshPattern: null, highProlactin: null, highTestosterone: null, ...o,
});

describe('prediction window (false certainty)', () => {
  // SD ≈ 4.1 days: [24, 26, 32, 34].
  const VARIABLE = starts('2026-07-01', [24, 26, 32, 34]);
  const NOW = new Date(2026, 10, 20, 9);

  it('at 40+ the window is not narrower than the same cycles give at 35', () => {
    const at35 = computeCyclePrediction({ periodRecords: VARIABLE, daySignals: {}, healthContext: ctx({ age: 35 }) }, NOW);
    const at45 = computeCyclePrediction({ periodRecords: VARIABLE, daySignals: {}, healthContext: ctx({ age: 45 }) }, NOW);
    expect(at35.confidenceWindow).toBe(5);
    // The perimenopause note promises "a wider window than for younger users".
    expect(at45.riskFactors.some(r => /wider window/.test(r))).toBe(true);
    expect(at45.confidenceWindow).toBeGreaterThan(at35.confidenceWindow);
    expect(at45.isRegular).toBe(true); // still not labelled irregular
  });

  it('a window widened by labs (PCOS pattern) is shown as a range, not one date', () => {
    const p = computeCyclePrediction({ periodRecords: starts('2026-08-01', [28, 28, 28]), daySignals: {}, healthContext: ctx({ pcosLhFshPattern: true }) }, NOW);
    expect(p.isRegular).toBe(true);
    expect(p.confidenceWindow).toBe(3);
    expect(getPredictionMessage(p)).toMatch(/^Expected \d+(?: \w+)?-\d+ \w+$/);
  });

  it('several left-out cycles are counted, not called "one"', () => {
    const p = computeCyclePrediction({ periodRecords: starts('2026-01-01', [28, 70, 10, 28, 28]), daySignals: {} }, NOW);
    expect(p.excludedCycles).toBe(2);
    expect(p.anomalyMessage).toMatch(/2 gaps between your period starts were left out/);
    expect(p.anomalyMessage).not.toMatch(/One of your cycles/);
  });

  // Medical review 2026-12-21 (B2): both can be real, not just a logging slip.
  it('a gap over 60 days is not called a logging mistake: cycles can stretch this long in the 40s', () => {
    const p = computeCyclePrediction({ periodRecords: starts('2026-01-01', [28, 70, 28, 28]), daySignals: {} }, NOW);
    expect(p.anomalyMessage).toMatch(/^One gap between your period starts was left out/);
    expect(p.anomalyMessage).toMatch(/can be a missed log, but cycles can genuinely stretch this long in your 40s/);
    expect(p.anomalyMessage).not.toMatch(/bleeding between periods/);
    expect(p.anomalyMessage).not.toMatch(/logged incorrectly|logged twice/);
  });

  it('bleeding under 18 days apart: may be a double entry, otherwise worth mentioning to the doctor', () => {
    const p = computeCyclePrediction({ periodRecords: starts('2026-01-01', [28, 10, 28, 28]), daySignals: {} }, NOW);
    expect(p.anomalyMessage).toMatch(/bleeding between periods is worth mentioning to your doctor/);
    expect(p.anomalyMessage).not.toMatch(/in your 40s/);
  });

  it('the 40+ note says "in your 40s", no age label', () => {
    const p = computeCyclePrediction({ periodRecords: VARIABLE, daySignals: {}, healthContext: ctx({ age: 44 }) }, NOW);
    expect(p.riskFactors).toContain('In your 40s cycles often vary more, so the prediction allows a wider window than for younger users.');
    const p52 = computeCyclePrediction({ periodRecords: VARIABLE, daySignals: {}, healthContext: ctx({ age: 52 }) }, NOW);
    expect(p52.riskFactors.some(r => r.startsWith('From your 40s on'))).toBe(true);
  });
});

// keep the type import used
export type _P = CyclePrediction;
