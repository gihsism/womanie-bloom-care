import { describe, it, expect } from 'vitest';
import { calendarDayLabel } from './calendarDayLabel';

// Cycle calendar day buttons: a screen reader heard only "12", with no
// month, no "today" and none of what the colours show.

describe('calendarDayLabel', () => {
  const d = new Date(2026, 10, 28);

  it('names the day and month, and today', () => {
    expect(calendarDayLabel(d, { type: 'regular', isToday: true })).toBe('Sat 28 Nov, today');
    expect(calendarDayLabel(d, { type: 'regular', isToday: false })).toBe('Sat 28 Nov');
  });

  it('says what the colour means, in the legend words, estimates as estimates', () => {
    expect(calendarDayLabel(d, { type: 'period', isToday: false })).toBe('Sat 28 Nov, period');
    expect(calendarDayLabel(d, { type: 'predicted-active-period', isToday: false })).toBe('Sat 28 Nov, period (expected)');
    expect(calendarDayLabel(d, { type: 'predicted-period', isToday: false })).toBe('Sat 28 Nov, predicted period');
    expect(calendarDayLabel(d, { type: 'predicted-period-band', isToday: false })).toBe('Sat 28 Nov, predicted period window');
    expect(calendarDayLabel(d, { type: 'fertile', isToday: false })).toBe('Sat 28 Nov, fertile window (estimate)');
    expect(calendarDayLabel(d, { type: 'ovulation', isToday: false })).toBe('Sat 28 Nov, ovulation');
    expect(calendarDayLabel(d, { type: 'predicted-ovulation', isToday: false })).toBe('Sat 28 Nov, ovulation (estimate)');
    expect(calendarDayLabel(d, { type: 'pms', isToday: false })).toBe('Sat 28 Nov, PMS days (estimate)');
  });

  it('mentions a log on that day', () => {
    expect(calendarDayLabel(d, { type: 'period', isToday: true, logged: true })).toBe('Sat 28 Nov, today, period, log saved');
    // The coloured dots in words (A11Y 2026-12-22).
    expect(calendarDayLabel(d, { type: 'regular', isToday: false, logged: true, loggedKinds: ['symptoms', 'mood'] })).toBe('Sat 28 Nov, log saved: symptoms, mood');
  });
});
