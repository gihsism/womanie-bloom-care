import { describe, it, expect } from 'vitest';
import { forecastDaysAway } from './FertilityForecast';

// QA 2026-12-10: 'Next 3 cycles' said 'in 21 days' for 1 Jan on 10 Dec
// while Home said 22 for the same date.
describe('Next 3 cycles "in N days"', () => {
  it('counts calendar days, not elapsed 24-hour blocks', () => {
    // Seen on 10 Dec at 9:00, a period on 1 Jan is 22 days away (the floor of
    // 21.6 elapsed days said 21, while Home said 22 for the same date).
    expect(forecastDaysAway(new Date(2027, 0, 1), new Date(2026, 11, 10, 9, 0))).toBe(22);
    expect(forecastDaysAway(new Date(2026, 11, 11), new Date(2026, 11, 10, 23, 59))).toBe(1);
  });
});
