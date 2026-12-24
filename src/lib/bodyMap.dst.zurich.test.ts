// QA round 4 (2026-12-24): a phone in Zurich across the March clock change.
// The Home cycle dial and the pill ring counted days in 24-hour steps from
// local midnights, so after the 23-hour day on 28 March 2027 every later
// day counted one short: Home said "Day 15" on day 16 and put the next
// period a day after the calendar's; the pill ring showed yesterday's pill.
process.env.TZ = 'Europe/Zurich';

import { describe, it, expect } from 'vitest';
import { cycleDial, pillRing } from './bodyMap';

describe('cycleDial across the 28 March 2027 clock change', () => {
  const start = new Date(2027, 2, 14); // period started Sun 14 Mar = day 1
  it('Mon 29 Mar is day 16, next period Sun 11 Apr (as on the calendar)', () => {
    for (const hour of [0, 9, 23]) {
      const d = cycleDial(start, 28, new Date(2027, 2, 29, hour, 30));
      expect(d.day).toBe(16);
      expect(d.daysToPeriod).toBe(13);
      expect([d.nextPeriod.getMonth(), d.nextPeriod.getDate()]).toEqual([3, 11]);
    }
  });
  it('the day before the change and the October change still count right', () => {
    expect(cycleDial(start, 28, new Date(2027, 2, 27, 12)).day).toBe(14);
    expect(cycleDial(new Date(2027, 9, 20), 28, new Date(2027, 10, 1, 8)).day).toBe(13);
  });
});

describe('pillRing across the 28 March 2027 clock change', () => {
  it('pack started Mon 22 Mar: Tue 30 Mar is pill 9, not pill 8', () => {
    const r = pillRing(new Map([['2027-03-30', 'taken']]), '2027-03-22', new Date(2027, 2, 30, 8));
    expect(r.packDay).toBe(9);
    expect(r.pills[8]).toMatchObject({ date: '2027-03-30', today: true, mark: 'taken' });
  });
});

describe('cycleDial and pillRing across the 25 Oct 2026 clock change', () => {
  it('period from 20 Oct: 23:30 on 1 Nov is day 13; pack from 22 Oct: 26 Oct is pill 5', () => {
    expect(cycleDial(new Date(2026, 9, 20), 28, new Date(2026, 10, 1, 23, 30)).day).toBe(13);
    expect(pillRing(new Map(), '2026-10-22', new Date(2026, 9, 26, 0, 30)).packDay).toBe(5);
  });
});
