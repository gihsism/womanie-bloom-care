import { describe, expect, it } from 'vitest';
import { babyAgeDays, babyAgeText } from './babyAge';
import { dayOfLife } from './bodyMap';
import { babyAge } from '@/pages/dashboard/PrintBabySummary';

describe('baby age: birth day = day 0, one count everywhere', () => {
  it('QA 2026-12-10: born 19 Nov, seen 10 Dec = day 21 of life = 3 weeks old', () => {
    const now = new Date(2026, 11, 10, 9, 0);
    expect(babyAgeDays('2026-11-19', now)).toBe(21);
    expect(dayOfLife('2026-11-19', now)).toBe(21); // Home: "Day 21 of life."
    expect(babyAgeText(babyAgeDays('2026-11-19', now))).toBe('3 weeks old'); // Baby page
    expect(babyAge('2026-11-19', now)).toBe('3 weeks old (born 19 Nov 2026)'); // printout
  });
  it('the birth day itself is day 0, at any hour', () => {
    expect(babyAgeDays('2026-12-10', new Date(2026, 11, 10, 0, 1))).toBe(0);
    expect(babyAgeDays('2026-12-10', new Date(2026, 11, 10, 23, 59))).toBe(0);
    expect(babyAgeDays('2026-12-10', new Date(2026, 11, 11, 0, 0))).toBe(1);
    expect(babyAgeText(0)).toBe('0 days old');
    expect(babyAgeText(1)).toBe('1 day old');
  });
  it('is not shifted by a daylight-saving change', () => {
    // Clocks go back on 25 Oct 2026 and forward on 29 Mar 2026 in Switzerland.
    expect(babyAgeDays('2026-10-20', new Date(2026, 9, 27, 0, 30))).toBe(7);
    expect(babyAgeDays('2026-03-25', new Date(2026, 2, 30, 0, 30))).toBe(5);
  });
  it('handles missing, invalid and future dates', () => {
    const now = new Date(2026, 11, 10);
    expect(babyAgeDays(null, now)).toBeNull();
    expect(babyAgeDays('not a date', now)).toBeNull();
    expect(babyAgeDays('2026-12-11', now)).toBe(-1);
    expect(babyAgeText(-1)).toBeNull();
    expect(babyAgeText(null)).toBeNull();
  });
  it('switches from days to weeks at 14 and to months at 120', () => {
    expect(babyAgeText(13)).toBe('13 days old');
    expect(babyAgeText(14)).toBe('2 weeks old');
    expect(babyAgeText(119)).toBe('17 weeks old');
    expect(babyAgeText(120)).toBe('3 months old');
  });
});
