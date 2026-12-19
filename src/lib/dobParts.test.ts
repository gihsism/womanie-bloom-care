import { describe, it, expect } from 'vitest';
import { dobInFuture, todayYmd, withDobPart, ymdInFuture } from './dobParts';

const ymd = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

describe('withDobPart (onboarding date of birth)', () => {
  it('typing day 31 in February keeps February (was 3 March)', () => {
    expect(ymd(withDobPart(new Date(1990, 1, 19), 'day', 31))).toBe('1990-2-28');
  });

  it('picking February when the date is on the 31st keeps February', () => {
    expect(ymd(withDobPart(new Date(1990, 0, 31), 'month', 1))).toBe('1990-2-28');
  });

  it('first part picked on the 31st of a month (today) does not skip a month', () => {
    const now = new Date(2026, 11, 31);
    expect(ymd(withDobPart(undefined, 'month', 10, now))).toBe('2026-11-30');
  });

  it('29 February survives a leap year and is clamped in a common year', () => {
    const leap = withDobPart(new Date(1992, 1, 1), 'day', 29);
    expect(ymd(leap)).toBe('1992-2-29');
    expect(ymd(withDobPart(leap, 'year', 1991))).toBe('1991-2-28');
  });

  it('dobInFuture: later today-or-before is fine, tomorrow is not', () => {
    const now = new Date(2026, 11, 19, 23, 30);
    expect(dobInFuture(new Date(2026, 11, 19, 0, 0), now)).toBe(false);
    expect(dobInFuture(new Date(1990, 4, 12), now)).toBe(false);
    expect(dobInFuture(new Date(2026, 11, 20), now)).toBe(true);
    expect(dobInFuture(undefined, now)).toBe(false);
  });

  it('ymdInFuture / todayYmd work on yyyy-mm-dd in local time', () => {
    const now = new Date(2026, 11, 19, 23, 30);
    expect(todayYmd(now)).toBe('2026-12-19');
    expect(ymdInFuture('2026-12-19', now)).toBe(false);
    expect(ymdInFuture('2026-12-20', now)).toBe(true);
    expect(ymdInFuture('1990-04-12', now)).toBe(false);
    expect(ymdInFuture('', now)).toBe(false);
    expect(ymdInFuture(null, now)).toBe(false);
  });

  it('a normal change only touches its own part', () => {
    expect(ymd(withDobPart(new Date(1990, 4, 12), 'year', 1985))).toBe('1985-5-12');
    expect(ymd(withDobPart(new Date(1990, 4, 12), 'day', 3))).toBe('1990-5-3');
  });
});
