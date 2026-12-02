import { describe, it, expect } from 'vitest';
import { gestationalWeek, rsvFitsDueDate, vaccinesDueNow } from './pregnancyVaccines';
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
    expect(vaccinesDueNow({}, 33, new Date(2027, 0, 10)).map(v => v.key)).toEqual(['tdap', 'flu', 'rsv', 'covid']);
    expect(vaccinesDueNow({}, 33, new Date(2027, 6, 10)).map(v => v.key)).toEqual(['tdap', 'flu', 'covid']);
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
