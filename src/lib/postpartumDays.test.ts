import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { daysSinceBirth } from './postpartumRecovery';

// Ask AI is told how long ago the birth was. The birth date kept in the
// browser is 'YYYY-MM-DD'; read as UTC midnight it sat an hour into the
// day in Zurich (and the evening before in New York), so just after
// midnight on the 7th day she was still "week 0", and the evening before
// a week in New York she was already "week 1".
const tz = process.env.TZ;
afterAll(() => { process.env.TZ = tz; });

describe('daysSinceBirth counts calendar days in her time zone', () => {
  beforeAll(() => { process.env.TZ = 'Europe/Zurich'; });
  it('just after midnight a week later is day 7', () => {
    expect(daysSinceBirth('2026-11-20', new Date(2026, 10, 27, 0, 30))).toBe(7);
  });
  it('the birth day itself is day 0; a future or unreadable date is null', () => {
    expect(daysSinceBirth('2026-11-20', new Date(2026, 10, 20, 23, 0))).toBe(0);
    expect(daysSinceBirth('2026-11-21', new Date(2026, 10, 20, 12, 0))).toBeNull();
    expect(daysSinceBirth('soon', new Date(2026, 10, 20))).toBeNull();
    expect(daysSinceBirth(null, new Date(2026, 10, 20))).toBeNull();
  });
});

describe('west of UTC', () => {
  beforeAll(() => { process.env.TZ = 'America/New_York'; });
  it('the evening of day 6 is still day 6', () => {
    expect(daysSinceBirth('2026-11-20', new Date(2026, 10, 26, 21, 0))).toBe(6);
  });
});
