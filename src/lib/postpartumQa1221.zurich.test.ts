// QA 2026-12-21 (postpartum) #5: a phone in Zurich across the October
// clock change. The baby-vaccination row on Home counted its window in
// 24-hour steps, so a 25-hour day moved the window edges by a day.
process.env.TZ = 'Europe/Zurich';

import { describe, it, expect } from 'vitest';
import { babyVaccineReminders } from './babyVaccines';

describe('#5 baby vaccination row: window in calendar days', () => {
  it('2-month visit on 27 Oct: the row shows from 24 Oct (3 days before), across the 25 Oct clock change', () => {
    const r = babyVaccineReminders([{ name: 'Mia', birth_date: '2026-08-27' }], new Date(2026, 9, 24, 10, 0));
    expect(r).toEqual([{ name: 'Mia', age: '2 months' }]);
  });
  it('2-month visit on 10 Oct: the row still shows on 31 Oct (day 21 after)', () => {
    const r = babyVaccineReminders([{ name: 'Mia', birth_date: '2026-08-10' }], new Date(2026, 9, 31, 10, 0));
    expect(r).toEqual([{ name: 'Mia', age: '2 months' }]);
    expect(babyVaccineReminders([{ name: 'Mia', birth_date: '2026-08-10' }], new Date(2026, 10, 1, 10, 0))).toEqual([]);
  });
  it('a vaccination logged 14 days before the visit counts as done across the clock change', () => {
    // Visit 27 Oct; logged 13 Oct (14 calendar days before).
    const r = babyVaccineReminders([{ name: 'Mia', birth_date: '2026-08-27', lastVaccineAt: new Date(2026, 9, 13, 9, 0) }], new Date(2026, 9, 27, 10, 0));
    expect(r).toEqual([]);
  });
});
