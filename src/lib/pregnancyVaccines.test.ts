import { describe, it, expect } from 'vitest';
import { gestationalDay, gestationalWeek, rsvFitsDueDate, vaccinesDueNow } from './pregnancyVaccines';
import { pillPackDay, parsePillStatus } from './pillLog';
import { lastMoodCheckFrom } from '@/hooks/useTodaySignals';

describe('pregnancy vaccines due now', () => {
  it('lists vaccines in their window that are not marked received or "not now"', () => {
    // Swiss plan 2026: pertussis ideally from week 13 (ACOG from week 27).
    expect(vaccinesDueNow({}, 12).map(v => v.key)).toEqual(['flu', 'covid']);
    expect(vaccinesDueNow({}, 20).map(v => v.key)).toEqual(['tdap', 'flu', 'covid']);
    expect(vaccinesDueNow({}, 33).map(v => v.key)).toEqual(['tdap', 'flu', 'rsv', 'covid']);
    expect(vaccinesDueNow({ tdap: { receivedDate: '2026-11-01' }, flu: { declined: true } }, 33).map(v => v.key)).toEqual(['rsv', 'covid']);
    expect(vaccinesDueNow({}, null)).toEqual([]);
  });

  it('whooping cough (Tdap): Swiss catch-up until 2 weeks before the due date, i.e. through week 37', () => {
    const tdap = (week: number) => vaccinesDueNow({}, week).some(v => v.key === 'tdap');
    expect(tdap(26)).toBe(true);
    expect(tdap(36)).toBe(true);
    expect(tdap(37)).toBe(true); // stopped at 36 before (ACOG)
    expect(tdap(38)).toBe(false); // 2 weeks before the due date
    expect(gestationalWeek(new Date(2027, 0, 15), new Date(2027, 0, 1))).toBe(38); // 14 days before due
    expect(gestationalWeek(new Date(2027, 0, 15), new Date(2026, 11, 31))).toBe(37);
  });

  it('maternal RSV only for a due date between October and March (Swiss plan 2026)', () => {
    // nowAtWeek33: fixed reference so the test is time-independent (week * 7 < windowEndDay 252).
    // Jan 10 2027 due → conception Apr 5 2026 → week 33 = Apr 5 + 231 = Nov 22 2026.
    expect(vaccinesDueNow({}, 33, new Date(2027, 0, 10), new Date(2026, 10, 22)).map(v => v.key)).toEqual(['tdap', 'flu', 'rsv', 'covid']);
    // Jul 10 2027 due → conception Oct 3 2026 → week 33 = Oct 3 + 231 = May 22 2027.
    expect(vaccinesDueNow({}, 33, new Date(2027, 6, 10), new Date(2027, 4, 22)).map(v => v.key)).toEqual(['tdap', 'flu', 'covid']);
    expect(rsvFitsDueDate(new Date(2027, 9, 1))).toBe(true);
    expect(rsvFitsDueDate(new Date(2027, 2, 31))).toBe(true);
    expect(rsvFitsDueDate(new Date(2027, 3, 1))).toBe(false);
    expect(rsvFitsDueDate(new Date(2027, 8, 30))).toBe(false);
    expect(rsvFitsDueDate(null)).toBe(true);
  });

  it('gestational week from the due date', () => {
    const now = new Date(2026, 10, 23);
    expect(gestationalWeek(new Date(2027, 0, 25), now)).toBe(31); // 63 days before due = day 217 = week 31
    expect(gestationalWeek(null, now)).toBeNull();
    expect(gestationalWeek(new Date(2028, 0, 1), now)).toBeNull();
  });

  it('RSV window is 32+0 to 36+0 (BAG Bulletin, Update 2026): due on 36+0, passed from 36+1', () => {
    const due = new Date(2027, 0, 24); // in the Oct-Mar season
    const at = (days: number) => { const d = new Date(due); d.setDate(d.getDate() - 280 + days); return d; };
    const rsv = (days: number) => {
      const now = at(days);
      return vaccinesDueNow({}, gestationalWeek(due, now), due, now).some(v => v.key === 'rsv');
    };
    expect(rsv(32 * 7 - 1)).toBe(false); // 31+6
    expect(rsv(32 * 7)).toBe(true); // 32+0
    expect(rsv(36 * 7)).toBe(true); // 36+0, last day
    expect(rsv(36 * 7 + 1)).toBe(false); // 36+1: the week-only rule said yes until 36+6
    expect(rsv(36 * 7 + 6)).toBe(false);
    expect(gestationalDay(due, at(252))).toBe(252);
    // Tdap is unchanged: catch-up through 37+6 (2 weeks before the due date)
    const tdap = (days: number) => { const now = at(days); return vaccinesDueNow({}, gestationalWeek(due, now), due, now).some(v => v.key === 'tdap'); };
    expect(tdap(37 * 7 + 6)).toBe(true);
    expect(tdap(38 * 7)).toBe(false);
  });
});

describe('pill log helpers', () => {
  it('reads the pill tick from the notes text', () => {
    expect(parsePillStatus('Tired. Pill: late')).toBe('late');
    expect(parsePillStatus('Tired')).toBeNull();
    expect(parsePillStatus(null)).toBeNull();
  });
  it('pack day cycles through 28 days', () => {
    const now = new Date(2026, 10, 23);
    expect(pillPackDay('2026-11-23', now)).toBe(1);
    expect(pillPackDay('2026-10-26', now)).toBe(1); // 28 days later = a new pack
    expect(pillPackDay('2026-11-01', now)).toBe(23);
    expect(pillPackDay(null, now)).toBeNull();
    expect(pillPackDay('2026-12-01', now)).toBeNull();
  });
});

describe('last mood check', () => {
  it('takes the newest valid date; null when never taken', () => {
    expect(lastMoodCheckFrom([{ date: '2026-11-01' }, { date: '2026-11-10' }])).toEqual(new Date(2026, 10, 10));
    expect(lastMoodCheckFrom([])).toBeNull();
    expect(lastMoodCheckFrom(null)).toBeNull();
    expect(lastMoodCheckFrom([{ nope: 1 }])).toBeNull();
  });
});
