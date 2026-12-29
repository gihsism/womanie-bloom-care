// QA round 4 review (2026-12-24): pregnancy week and days left counted in
// 24-hour steps from "due date − 280 × 24 h", so they were a day off across
// the clock changes (and "days left" floored part of today away).
process.env.TZ = 'Europe/Zurich';

import { describe, it, expect, vi, afterEach } from 'vitest';
import { getModeStats } from './DashboardHeader';

afterEach(() => { vi.useRealTimers(); });
const at = (d: Date) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(d); };
const stat = (title: string, due: Date) => getModeStats('pregnancy', 14, due).find(s => s.title === title)!.value;

describe('getModeStats pregnancy at the clock changes', () => {
  it('spring: due Mon 5 Apr 2027, at 00:30 on 29 Mar: 7 days left, week 39+0', () => {
    at(new Date(2027, 2, 29, 0, 30));
    expect(stat('Due Date', new Date(2027, 3, 5))).toBe('7 days');
    expect(stat('Week', new Date(2027, 3, 5))).toBe('39+0');
  });
  it('autumn: due 10 Jan 2027, on 26 Oct 2026: 76 days left, week 29+1', () => {
    at(new Date(2026, 9, 26, 0, 30));
    expect(stat('Due Date', new Date(2027, 0, 10))).toBe('76 days');
    expect(stat('Week', new Date(2027, 0, 10))).toBe('29+1');
  });
});
