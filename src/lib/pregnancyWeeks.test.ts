import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { format } from 'date-fns';
import { trimesterForWeek, trimesterLabel, dueDateFromWeek } from './pregnancyWeeks';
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
  it('the prefilled, unchanged week keeps the due date she had', () => {
    const due = new Date(2027, 4, 5);
    const week = weeksPregnantFrom(due, today.getTime())!;
    expect(format(dueDateFromWeek(week, today, due)!, 'yyyy-MM-dd')).toBe('2027-05-05');
  });
  it('20+5 saved as week 20 unchanged stays 20+5', () => {
    // 20+5 on 21 Dec 2026 -> LMP 28 Jul 2026 -> due 4 May 2027
    const due = new Date(2027, 4, 4);
    expect(weeksPregnantFrom(due, today.getTime())).toBe(20);
    expect(format(dueDateFromWeek(20, today, due)!, 'yyyy-MM-dd')).toBe('2027-05-04');
  });
  it('a new week starts that week today (N+0)', () => {
    const due = new Date(2027, 4, 4);
    expect(format(dueDateFromWeek(22, today, due)!, 'yyyy-MM-dd')).toBe('2027-04-26');
    expect(format(dueDateFromWeek(22, today, null)!, 'yyyy-MM-dd')).toBe('2027-04-26');
  });
  it('clamps to 1-42 and refuses a non-number', () => {
    expect(format(dueDateFromWeek(50, today, null)!, 'yyyy-MM-dd')).toBe('2026-12-07');
    expect(dueDateFromWeek(Number('abc'), today, null)).toBeNull();
  });
});

// Gestational age is (280 - (EDD - today)) / 7 in calendar days (ACOG
// reVITALize). weeksPregnantFrom subtracted milliseconds, so with one DST
// change between the last period and the due date (Zurich: LMP in CEST,
// due date in CET) the week turned over an hour late, at 01:00.
describe('weeksPregnantFrom across a DST change (Zurich)', () => {
  const tz = process.env.TZ;
  beforeAll(() => { process.env.TZ = 'Europe/Zurich'; });
  afterAll(() => { process.env.TZ = tz; });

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
