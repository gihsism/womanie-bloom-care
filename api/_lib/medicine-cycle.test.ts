import { describe, expect, it } from 'vitest';
import { cycleDayOf, scheduleLabel, scheduleOf, takenOnCycleDay } from './medicine-cycle';

describe('medicine-cycle', () => {
  it('cycle day counts from the last logged start (day 1) and goes stale after 60 days', () => {
    expect(cycleDayOf('2026-12-01', '2026-12-01')).toBe(1);
    expect(cycleDayOf('2026-11-20', '2026-12-07')).toBe(18);
    expect(cycleDayOf('2026-08-01', '2026-12-07')).toBeNull();
    expect(cycleDayOf(null, '2026-12-07')).toBeNull();
    expect(cycleDayOf('2026-12-08', '2026-12-07')).toBeNull();
  });
  it('every day when no schedule, and when the cycle day is unknown', () => {
    expect(takenOnCycleDay({}, 9)).toBe(true);
    expect(takenOnCycleDay({ cycle_day_from: 1, cycle_day_to: 5 }, null)).toBe(true);
  });
  it('period days and "until my period"', () => {
    const period = { cycle_day_from: 1, cycle_day_to: 5 };
    expect(takenOnCycleDay(period, 5)).toBe(true);
    expect(takenOnCycleDay(period, 6)).toBe(false);
    const luteal = { cycle_day_from: 15, cycle_day_to: null };
    expect(takenOnCycleDay(luteal, 14)).toBe(false);
    expect(takenOnCycleDay(luteal, 15)).toBe(true);
    expect(takenOnCycleDay(luteal, 33)).toBe(true); // a late period: still until it starts
  });
  it('cleans junk and labels the schedule', () => {
    expect(scheduleOf({ cycle_day_from: 0 })).toBeNull();
    expect(scheduleOf({ cycle_day_from: 10, cycle_day_to: 4 })).toEqual({ from: 10, to: null });
    expect(scheduleLabel({ cycle_day_from: 1, cycle_day_to: 5 })).toBe('Cycle days 1 to 5');
    expect(scheduleLabel({ cycle_day_from: 15, cycle_day_to: null })).toBe('From cycle day 15 until your period');
    expect(scheduleLabel({})).toBeNull();
  });
});
