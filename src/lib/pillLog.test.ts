import { describe, it, expect } from 'vitest';
import { yesterdayPillUnanswered } from './pillLog';

const now = new Date(2026, 10, 24, 18, 0); // Tue 24 Nov
const tick = (signal_date: string, s = 'on-time') => ({ signal_date, notes: `Pill: ${s}` });

describe('yesterdayPillUnanswered (the card answers Home\'s "Yesterday\'s pill not ticked")', () => {
  it('asks when she ticks regularly and yesterday has no tick', () => {
    expect(yesterdayPillUnanswered([tick('2026-11-22'), tick('2026-11-24')], null, now)).toBe(true);
  });
  it('is answered by any tick for yesterday, missed included', () => {
    expect(yesterdayPillUnanswered([tick('2026-11-22'), tick('2026-11-23', 'missed')], null, now)).toBe(false);
  });
  it('never nags someone who does not tick (nothing in the last 7 days)', () => {
    expect(yesterdayPillUnanswered([], null, now)).toBe(false);
    expect(yesterdayPillUnanswered([tick('2026-11-10')], null, now)).toBe(false);
    expect(yesterdayPillUnanswered([{ signal_date: '2026-11-22', notes: 'Tired' }], null, now)).toBe(false);
  });
  it('stays quiet in the pill-free week and on pack day 1', () => {
    expect(yesterdayPillUnanswered([tick('2026-11-22')], 23, now)).toBe(false);
    expect(yesterdayPillUnanswered([tick('2026-11-22')], 1, now)).toBe(false);
    expect(yesterdayPillUnanswered([tick('2026-11-22')], 5, now)).toBe(true);
  });
});

describe('hormone-pill days by pill type (24/4 packs, 2026-12-21)', () => {
  it('lastHormonePillDay: 21/7 21, 24/4 24, mini-pills 28 (drospirenone 24); nothing saved or unknown -> 21', async () => {
    const { lastHormonePillDay } = await import('./pillLog');
    expect(lastHormonePillDay('combined')).toBe(21);
    expect(lastHormonePillDay('combined-24-4')).toBe(24);
    expect(lastHormonePillDay('pop-drospirenone')).toBe(24);
    expect(lastHormonePillDay('pop-desogestrel')).toBe(28);
    expect(lastHormonePillDay(null)).toBe(21);
    expect(lastHormonePillDay('something')).toBe(21);
  });
  it('yesterdayPillUnanswered asks on day 23 of a 24/4 pack, not of a 21/7 pack', () => {
    const now = new Date(2026, 10, 26, 10, 0);
    const rows = [{ signal_date: '2026-11-23', notes: 'Pill: on-time' }];
    expect(yesterdayPillUnanswered(rows, 23, now)).toBe(false);
    expect(yesterdayPillUnanswered(rows, 23, now, 24)).toBe(true);
    expect(yesterdayPillUnanswered(rows, 24, now, 24)).toBe(true);
    // Day 25 is the first break day: yesterday (day 24) was the last active pill, so it still asks (review 2026-12-22, FSRH).
    expect(yesterdayPillUnanswered(rows, 25, now, 24)).toBe(true);
    expect(yesterdayPillUnanswered(rows, 26, now, 24)).toBe(false);
    expect(yesterdayPillUnanswered(rows, 1, now, 24)).toBe(false);
    expect(yesterdayPillUnanswered(rows, 1, now, 28)).toBe(true);
  });
});
