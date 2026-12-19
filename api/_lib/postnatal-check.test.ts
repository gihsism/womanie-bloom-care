import { describe, it, expect } from 'vitest';
import {
  postnatalCheckDue,
  pickBirthDate,
  moodCheckWindowOver,
  POSTNATAL_FROM_DAYS,
  POSTNATAL_TO_DAYS,
  MOOD_CHECK_LAST_WEEK,
} from './postnatal-check';

const daysAfterBirth = (days: number) => {
  const birth = new Date('2026-05-01T00:00:00');
  const now = new Date(birth);
  now.setDate(now.getDate() + days);
  return { birthDate: birth, now };
};

describe('postnatalCheckDue — window', () => {
  it('returns false when birthDate is null', () => {
    expect(postnatalCheckDue({ birthDate: null, visits: [], now: new Date() })).toBe(false);
  });

  it('returns false when birthDate is undefined', () => {
    expect(postnatalCheckDue({ birthDate: undefined, visits: [], now: new Date() })).toBe(false);
  });

  it('returns false when birthDate is an invalid Date (NaN)', () => {
    expect(postnatalCheckDue({ birthDate: new Date('not-a-date'), visits: [], now: new Date() })).toBe(false);
  });

  it('returns false when the milestone is ticked', () => {
    const { birthDate, now } = daysAfterBirth(42); // well inside the window
    expect(postnatalCheckDue({ birthDate, visits: [], ticked: true, now })).toBe(false);
  });

  it('returns false one day before the window opens (34 days)', () => {
    const { birthDate, now } = daysAfterBirth(POSTNATAL_FROM_DAYS - 1);
    expect(postnatalCheckDue({ birthDate, visits: [], now })).toBe(false);
  });

  it('returns true on the first day of the window (35 days)', () => {
    const { birthDate, now } = daysAfterBirth(POSTNATAL_FROM_DAYS);
    expect(postnatalCheckDue({ birthDate, visits: [], now })).toBe(true);
  });

  it('returns true in the middle of the window (42 days = 6 weeks)', () => {
    const { birthDate, now } = daysAfterBirth(42);
    expect(postnatalCheckDue({ birthDate, visits: [], now })).toBe(true);
  });

  it('returns true on the last day of the window (56 days)', () => {
    const { birthDate, now } = daysAfterBirth(POSTNATAL_TO_DAYS);
    expect(postnatalCheckDue({ birthDate, visits: [], now })).toBe(true);
  });

  it('returns false one day after the window closes (57 days)', () => {
    const { birthDate, now } = daysAfterBirth(POSTNATAL_TO_DAYS + 1);
    expect(postnatalCheckDue({ birthDate, visits: [], now })).toBe(false);
  });
});

describe('postnatalCheckDue — visit suppression', () => {
  it('returns false when a visit is logged after the birth', () => {
    const { birthDate, now } = daysAfterBirth(42);
    const visitAfterBirth = new Date(birthDate);
    visitAfterBirth.setDate(visitAfterBirth.getDate() + 10);
    expect(postnatalCheckDue({ birthDate, visits: [visitAfterBirth], now })).toBe(false);
  });

  it('returns true when the only visit is on the birth day itself (not strictly after)', () => {
    const { birthDate, now } = daysAfterBirth(42);
    // A visit at noon on the birth day — same calendar day, not after
    const visitOnBirthDay = new Date(birthDate);
    visitOnBirthDay.setHours(12);
    expect(postnatalCheckDue({ birthDate, visits: [visitOnBirthDay], now })).toBe(true);
  });

  it('returns true when the only visit precedes the birth', () => {
    const { birthDate, now } = daysAfterBirth(42);
    const visitBefore = new Date(birthDate);
    visitBefore.setDate(visitBefore.getDate() - 1);
    expect(postnatalCheckDue({ birthDate, visits: [visitBefore], now })).toBe(true);
  });

  it('ignores NaN visit dates', () => {
    const { birthDate, now } = daysAfterBirth(42);
    expect(postnatalCheckDue({ birthDate, visits: [new Date('invalid')], now })).toBe(true);
  });

  it('a future (upcoming) visit also suppresses the nudge', () => {
    const { birthDate, now } = daysAfterBirth(42);
    const upcoming = new Date(now);
    upcoming.setDate(upcoming.getDate() + 7);
    expect(postnatalCheckDue({ birthDate, visits: [upcoming], now })).toBe(false);
  });
});

describe('pickBirthDate', () => {
  // pickBirthDate returns local midnight; toISOString() would read it as the
  // day before anywhere east of UTC (it failed in Zurich).
  const pad = (n: number) => String(n).padStart(2, '0');
  const ymd = (d: Date | null | undefined) => d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : null;

  it('returns null when all inputs are absent', () => {
    expect(pickBirthDate(null, [], null)).toBeNull();
    expect(pickBirthDate(undefined, [null, undefined], undefined)).toBeNull();
  });

  it('uses birthRecordAt (ISO timestamp) first', () => {
    const result = pickBirthDate('2026-04-15T08:30:00Z', ['2026-01-01'], '2026-03-01');
    expect(ymd(result)).toBe('2026-04-15');
  });

  it('strips the time component from birthRecordAt', () => {
    const result = pickBirthDate('2026-04-15T23:59:59Z', [], null);
    // Should be midnight local, not shifted by timezone
    expect(result?.getHours()).toBe(0);
    expect(result?.getMinutes()).toBe(0);
  });

  it('falls back to the youngest baby when birthRecordAt is null', () => {
    const result = pickBirthDate(null, ['2026-03-10', '2026-11-01', '2025-07-20'], null);
    expect(ymd(result)).toBe('2026-11-01');
  });

  it('falls back to deviceDate when no birthRecord and no babies', () => {
    const result = pickBirthDate(null, [null, undefined], '2026-08-22');
    expect(ymd(result)).toBe('2026-08-22');
  });

  it('rejects malformed baby date strings', () => {
    const result = pickBirthDate(null, ['not-a-date', '20261101', '2026-99-99'], null);
    expect(result).toBeNull();
  });

  it('rejects a null baby entry mixed with a valid one', () => {
    const result = pickBirthDate(null, [null, '2026-06-15', undefined], null);
    expect(ymd(result)).toBe('2026-06-15');
  });
});

describe('moodCheckWindowOver', () => {
  it('returns false for null', () => {
    expect(moodCheckWindowOver(null)).toBe(false);
  });

  it('returns false for undefined', () => {
    expect(moodCheckWindowOver(undefined)).toBe(false);
  });

  it('returns false at exactly the last week (26)', () => {
    expect(moodCheckWindowOver(MOOD_CHECK_LAST_WEEK)).toBe(false);
  });

  it('returns true one week past the last week (27)', () => {
    expect(moodCheckWindowOver(MOOD_CHECK_LAST_WEEK + 1)).toBe(true);
  });

  it('returns false for Infinity (non-finite)', () => {
    expect(moodCheckWindowOver(Infinity)).toBe(false);
  });

  it('returns false for NaN (non-finite)', () => {
    expect(moodCheckWindowOver(NaN)).toBe(false);
  });

  it('returns false for 0 weeks', () => {
    expect(moodCheckWindowOver(0)).toBe(false);
  });
});
