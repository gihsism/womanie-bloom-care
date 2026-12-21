import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { format } from 'date-fns';
import { trimesterForWeek, trimesterLabel, dueDateFromWeek, isBeforeToday, WEEK_RANGE_ERROR } from './pregnancyWeeks';
import { weeksPregnantFrom } from '@/hooks/useStageProfile';

// QA 2026-12-21 (pregnancy tracker). Trimesters follow ACOG FAQ156 "How
// your fetus grows during pregnancy": first to 13 weeks 6 days, second
// 14+0 to 27+6, third from 28+0. The tracker and the Home hero used
// <13 / <27, so at 13+x they said "Second" while the nutrition and
// exercise cards (and the 40-week strip) said first, and at 27+x "Third"
// while the strip and the week-28 text ("Third trimester begins") said
// second.
describe('trimesterForWeek (ACOG FAQ156)', () => {
  it('weeks 0-13 are the first trimester', () => {
    for (const w of [0, 1, 12, 13]) expect(trimesterForWeek(w)).toBe(1);
  });
  it('weeks 14-27 are the second trimester', () => {
    for (const w of [14, 20, 27]) expect(trimesterForWeek(w)).toBe(2);
  });
  it('from week 28 the third trimester, past the due date too', () => {
    for (const w of [28, 40, 42]) expect(trimesterForWeek(w)).toBe(3);
  });
  it('labels', () => {
    expect(trimesterLabel(13)).toBe('First trimester');
    expect(trimesterLabel(27)).toBe('Second trimester');
    expect(trimesterLabel(28)).toBe('Third trimester');
  });
});

// Edit > "Set by week" is prefilled with her current completed week. Saving
// it unchanged reset her to N+0 and moved the stored due date up to 6
// days earlier without her asking.
describe('dueDateFromWeek', () => {
  const today = new Date(2026, 11, 21, 15, 30);
  const ymd = (r: ReturnType<typeof dueDateFromWeek>) => ('due' in r ? format(r.due, 'yyyy-MM-dd') : r.error);
  it('20+5 saved as week 20 unchanged stays 20+5 and is not a change', () => {
    // 20+5 on 21 Dec 2026 -> due 4 May 2027
    const due = new Date(2027, 4, 4);
    expect(weeksPregnantFrom(due, today.getTime())).toBe(20);
    const r = dueDateFromWeek(20, today, due);
    expect(ymd(r)).toBe('2027-05-04');
    expect('changed' in r && r.changed).toBe(false);
  });
  it('a new week starts that week today (N+0)', () => {
    const due = new Date(2027, 4, 4);
    const r = dueDateFromWeek(22, today, due);
    expect(ymd(r)).toBe('2027-04-26');
    expect('changed' in r && r.changed).toBe(true);
    expect(ymd(dueDateFromWeek(22, today, null))).toBe('2027-04-26');
  });
  it('an unchanged prefilled 0 or 43 keeps the due date (compared before any limit)', () => {
    const early = new Date(2027, 8, 25); // 0+x on 21 Dec 2026
    expect(weeksPregnantFrom(early, today.getTime())).toBe(0);
    expect(ymd(dueDateFromWeek(0, today, early))).toBe('2027-09-25');
    const late = new Date(2026, 10, 28); // 43+2 on 21 Dec 2026
    expect(weeksPregnantFrom(late, today.getTime())).toBe(43);
    expect(ymd(dueDateFromWeek(43, today, late))).toBe('2026-11-28');
  });
  it('outside 1-42 or not a number is refused with a message, nothing computed', () => {
    for (const w of [0, 43, 50, -3, Number('abc')]) {
      expect(dueDateFromWeek(w, today, new Date(2027, 4, 4))).toEqual({ error: WEEK_RANGE_ERROR });
    }
    expect(dueDateFromWeek(50, today, null)).toEqual({ error: WEEK_RANGE_ERROR });
  });
});

describe('isBeforeToday (onboarding due-date picker)', () => {
  const now = new Date(2026, 11, 21, 15, 30);
  it('today can be picked as the due date; yesterday cannot', () => {
    expect(isBeforeToday(new Date(2026, 11, 21), now)).toBe(false);
    expect(isBeforeToday(new Date(2026, 11, 22), now)).toBe(false);
    expect(isBeforeToday(new Date(2026, 11, 20), now)).toBe(true);
  });
});

// Gestational age is (280 - (EDD - today)) / 7 in calendar days (ACOG
// reVITALize). weeksPregnantFrom subtracted milliseconds, so with one DST
// change between the last period and the due date (Zurich: LMP in CEST,
// due date in CET) the week turned over an hour late, at 01:00.
describe('weeksPregnantFrom across a DST change (Zurich)', () => {
  const tz = process.env.TZ;
  beforeAll(() => { process.env.TZ = 'Europe/Zurich'; });
  afterAll(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; });

  it('turns to week 1 at local midnight, 7 days after the LMP', () => {
    const due = new Date(2027, 0, 15); // LMP 10 Apr 2026 (CEST), due in CET
    expect(weeksPregnantFrom(due, new Date(2026, 3, 16, 23, 59).getTime())).toBe(0);
    expect(weeksPregnantFrom(due, new Date(2026, 3, 17, 0, 30).getTime())).toBe(1);
  });
  it('LMP in CET, due in CEST: week 1 starts at midnight, not 23:00 the day before', () => {
    const due = new Date(2026, 9, 20); // LMP 13 Jan 2026 (CET), due in CEST
    expect(weeksPregnantFrom(due, new Date(2026, 0, 19, 23, 30).getTime())).toBe(0);
    expect(weeksPregnantFrom(due, new Date(2026, 0, 20, 0, 30).getTime())).toBe(1);
  });
  it('before the LMP it is 0, never negative', () => {
    expect(weeksPregnantFrom(new Date(2027, 0, 15), new Date(2026, 0, 1).getTime())).toBe(0);
  });
});
