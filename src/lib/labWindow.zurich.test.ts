// QA round 4 review (2026-12-24): due date − 280 × 24 h landed at 01:00
// or 23:00 local across a clock change instead of local midnight.
process.env.TZ = 'Europe/Zurich';

import { describe, it, expect } from 'vitest';
import { pregnancyStart } from './labWindow';

describe('pregnancyStart at the clock changes (QA round 4 review, 2026-12-24)', () => {
  it('is local midnight 280 calendar days before the due date', () => {
    expect(pregnancyStart(new Date(2027, 0, 10))).toEqual(new Date(2026, 3, 5)); // across 25 Oct 2026
    expect(pregnancyStart(new Date(2027, 9, 10))).toEqual(new Date(2027, 0, 3)); // across 28 Mar 2027
  });
});
