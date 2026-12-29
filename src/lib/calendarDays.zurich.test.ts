// QA round 4 review (2026-12-24): one calendar-day helper for every
// "days between" in the app, checked on a phone in Zurich at both clock
// changes (28 Mar 2027: 23-hour day; 25 Oct 2026: 25-hour day).
process.env.TZ = 'Europe/Zurich';

import { describe, it, expect } from 'vitest';
import { addCalendarDays, calendarDaysBetween, cycleDayOn } from './calendarDays';

describe('calendarDaysBetween', () => {
  it('spring: 14 Mar to 00:30 on 29 Mar is 15 days (24-hour steps gave 14)', () => {
    expect(calendarDaysBetween(new Date(2027, 2, 14), new Date(2027, 2, 29, 0, 30))).toBe(15);
    expect(calendarDaysBetween('2027-03-14', new Date(2027, 2, 29, 0, 30))).toBe(15);
  });
  it('autumn: 20 Oct to 23:30 on 25 Oct is 5 days; to 00:30 on 26 Oct is 6', () => {
    expect(calendarDaysBetween(new Date(2026, 9, 20), new Date(2026, 9, 25, 23, 30))).toBe(5);
    expect(calendarDaysBetween('2026-10-20', new Date(2026, 9, 26, 0, 30))).toBe(6);
  });
  it('a date-only string is that local day, not UTC midnight', () => {
    // UTC parsing put "2027-03-30" at 02:00 local: 00:30 looked like the day before.
    expect(calendarDaysBetween('2027-03-30', new Date(2027, 2, 30, 0, 30))).toBe(0);
  });
  it('NaN for unreadable input', () => {
    expect(calendarDaysBetween('junk', new Date())).toBeNaN();
  });
});

describe('addCalendarDays', () => {
  it('steps over both clock changes on local midnights (24 h steps repeated 25 Oct)', () => {
    const days = Array.from({ length: 5 }, (_, i) => addCalendarDays(new Date(2026, 9, 23), i).getDate());
    expect(days).toEqual([23, 24, 25, 26, 27]);
    expect(addCalendarDays(new Date(2027, 2, 27), 2)).toEqual(new Date(2027, 2, 29));
  });
  it('280 days before a January due date is local midnight in April', () => {
    expect(addCalendarDays(new Date(2027, 0, 10), -280)).toEqual(new Date(2026, 3, 5));
  });
});

describe('cycleDayOn', () => {
  it('spring: period from 14 Mar, 00:30 on 29 Mar is day 16 of 28', () => {
    expect(cycleDayOn(new Date(2027, 2, 14), 28, new Date(2027, 2, 29, 0, 30))).toBe(16);
  });
  it('autumn: period from 20 Oct 2026, 23:30 on 1 Nov is day 13', () => {
    expect(cycleDayOn(new Date(2026, 9, 20), 28, new Date(2026, 10, 1, 23, 30))).toBe(13);
  });
  it('wraps into the next cycle', () => {
    expect(cycleDayOn('2027-01-01', 28, '2027-01-29')).toBe(1);
  });
});
