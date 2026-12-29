// QA round 4 (2026-12-24): the doctor's "Before the visit" cycle day, on a
// device in Zurich just after midnight (UTC is still the day before).
process.env.TZ = 'Europe/Zurich';

import { describe, it, expect } from 'vitest';
import { cycleDay } from './doctorPatient';

describe('cycleDay after midnight in Zurich', () => {
  it('period started 10 Dec: 00:30 on 11 Dec is day 2 (was day 1)', () => {
    const now = new Date(2026, 11, 11, 0, 30).getTime();
    expect(cycleDay([{ period_start_date: '2026-12-10' }], 'menstrual-cycle', now)).toBe(2);
  });
  it('a period logged for today counts at 00:30 (was ignored as future)', () => {
    const now = new Date(2026, 11, 11, 0, 30).getTime();
    expect(cycleDay([{ period_start_date: '2026-11-12' }, { period_start_date: '2026-12-11' }], 'menstrual-cycle', now)).toBe(1);
  });
  it('summer time: 01:30 on 30 Mar 2027, period from 14 Mar is day 17', () => {
    expect(cycleDay([{ period_start_date: '2027-03-14' }], 'menstrual-cycle', new Date(2027, 2, 30, 1, 30).getTime())).toBe(17);
  });
});
