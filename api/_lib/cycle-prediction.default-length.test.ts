import { describe, it, expect } from 'vitest';
import { format } from 'date-fns';
import { computeCyclePrediction } from './cycle-prediction';

// QA 2026-12-10: a new account logged one period (3 Dec). Home's dial and
// "Next 3 cycles" (useCycleModel: no estimates passed) said "Day 8 of 29,
// next period around 1 Jan"; the cycle calendar on the same page (28-day
// default passed as an estimate) said 31 Dec. One period, no settings: both
// must use the same 28-day default.
describe('first logged period, no settings', () => {
  const now = new Date(2026, 11, 10, 9, 0, 0);
  const periodRecords = [{ period_start_date: '2026-12-03', period_end_date: null, cycle_length: 28 }];

  it('predicts with the 28-day default, the same as the calendar', () => {
    const home = computeCyclePrediction({ periodRecords, daySignals: {} }, now);
    const calendar = computeCyclePrediction(
      { periodRecords, daySignals: {}, onboardingEstimates: { cycleLength: 28, periodLength: 5, lastPeriodStart: '2026-12-03' } },
      now,
    );
    expect(home.averageCycleLength).toBe(28);
    expect(format(home.predictedPeriodStart, 'yyyy-MM-dd')).toBe('2026-12-31');
    expect(format(home.predictedPeriodStart, 'yyyy-MM-dd')).toBe(format(calendar.predictedPeriodStart, 'yyyy-MM-dd'));
  });

  it('with no period logged at all, also defaults to 28 days', () => {
    expect(computeCyclePrediction({ periodRecords: [], daySignals: {} }, now).averageCycleLength).toBe(28);
  });
});
