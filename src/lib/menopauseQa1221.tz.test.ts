// QA 2026-12-21 (menopause) #7: a phone in New York. Stored period dates are
// calendar days; new Date('2026-12-21') is UTC midnight = 20 Dec 19:00 here.
process.env.TZ = 'America/New_York';

import { describe, it, expect } from 'vitest';
import { lastPeriodTracker } from './menopauseTracker';
import { lastPeriodMonths } from './bodyMap';

describe('#7 days / months since the last period count local calendar days', () => {
  it('a period logged today at 20:00 is "today", not 1 day ago', () => {
    expect(lastPeriodTracker('2026-12-21', new Date(2026, 11, 21, 20, 0))?.daysSince).toBe(0);
  });
  it('Home hero: 12 months are reached on the 21st, not the evening before', () => {
    expect(lastPeriodMonths('2025-12-21', new Date(2026, 11, 20, 20, 0))).toBe(11);
    expect(lastPeriodMonths('2025-12-21', new Date(2026, 11, 21, 8, 0))).toBe(12);
  });
});
