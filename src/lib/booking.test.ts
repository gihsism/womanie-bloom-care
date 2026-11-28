import { describe, it, expect } from 'vitest';
import { bookingFailure, formatPrice, formatVisitWhen, formatPracticeShortDate, formatPracticeDate, formatVisitShort, practiceDayLabel, recentlyBooked, visitTypeLabel } from './booking';

describe('bookingFailure', () => {
  it('maps a 409 and the server codes', () => {
    expect(bookingFailure(409, undefined)).toBe('slot_taken');
    expect(bookingFailure(409, 'slot_taken')).toBe('slot_taken');
    expect(bookingFailure(400, 'bookings_off')).toBe('bookings_off');
    expect(bookingFailure(400, 'not_bookable')).toBe('bookings_off');
    expect(bookingFailure(404, undefined)).toBe('bookings_off');
    expect(bookingFailure(400, 'past')).toBe('past');
    expect(bookingFailure(400, 'outside_hours')).toBe('outside_hours');
    expect(bookingFailure(500, undefined)).toBe('other');
    expect(bookingFailure(0, undefined)).toBe('other');
  });
});

describe('formatPrice', () => {
  it('hides an unset price but shows a free visit', () => {
    expect(formatPrice(null, 'CHF')).toBeNull();
    expect(formatPrice(undefined, 'CHF')).toBeNull();
    expect(formatPrice(0, 'CHF')).toBe('Free');
    expect(formatPrice(120, 'CHF')).toBe('CHF 120');
    expect(formatPrice(99.5, 'EUR')).toBe('EUR 99.50');
    expect(formatPrice(80, null)).toBe('CHF 80');
  });
});

describe('visit time wording', () => {
  // 09:00 UTC on 6 Jan 2099 = 10:00 Zurich (winter).
  const at = new Date('2099-01-06T09:00:00Z');
  it('reads the time in Swiss time, labelled only for viewers abroad', () => {
    expect(formatVisitWhen(at, false)).toBe('Tuesday 6 January 2099 at 10:00');
    expect(formatVisitWhen(at, true)).toBe('Tuesday 6 January 2099 at 10:00 (Swiss time)');
    expect(formatPracticeShortDate(at)).toBe('Tue 6 Jan');
  });
  it('labels visit types', () => {
    expect(visitTypeLabel('video')).toBe('Video call');
    expect(visitTypeLabel('in_person')).toBe('In person');
    expect(visitTypeLabel(null)).toBe('In person');
  });
});

describe('recentlyBooked', () => {
  const now = new Date('2099-01-05T12:00:00Z');
  const row = (over: Record<string, unknown>) => ({
    id: 'a', scheduled_at: '2099-01-06T09:00:00Z', status: 'scheduled', booked_at: '2099-01-05T11:00:00Z', ...over,
  });
  it('keeps upcoming active visits booked in the last 7 days, soonest first', () => {
    const r = recentlyBooked([
      row({ id: 'later', scheduled_at: '2099-01-09T09:00:00Z' }),
      row({ id: 'soon' }),
    ], now);
    expect(r.map(x => x.id)).toEqual(['soon', 'later']);
  });
  it('skips cancelled, past, old or undated bookings', () => {
    expect(recentlyBooked([
      row({ status: 'cancelled' }),
      row({ scheduled_at: '2099-01-04T09:00:00Z' }),
      row({ booked_at: '2098-12-20T09:00:00Z' }),
      row({ booked_at: null }),
      row({ booked_at: 'garbage' }),
    ], now)).toEqual([]);
  });
  it('treats a missing status as scheduled', () => {
    expect(recentlyBooked([row({ status: null })], now)).toHaveLength(1);
  });
});

describe('visit day labels in Swiss time (Visits list)', () => {
  // 2026-12-01 is a Tuesday.
  const now = new Date('2026-12-01T10:00:00Z'); // 11:00 Zurich, Tue

  it('names the Swiss calendar day, whatever the device zone', () => {
    // 00:30 Wednesday in Zurich (still Tuesday 23:30 UTC / in London).
    expect(practiceDayLabel(new Date('2026-12-01T23:30:00Z'), now)).toBe('Tomorrow');
    // 17:00 Tuesday Zurich (already Wednesday 01:00 in Tokyo): still today.
    expect(practiceDayLabel(new Date('2026-12-01T16:00:00Z'), now)).toBe('Today');
    expect(practiceDayLabel(new Date('2026-12-03T08:00:00Z'), now)).toBe('Thursday');
  });

  it("never uses today's weekday name for a visit a week ahead", () => {
    // Saturday 20:00 Zurich; the visit is next Saturday at 07:00.
    const sat = new Date('2026-12-05T19:00:00Z');
    expect(practiceDayLabel(new Date('2026-12-12T06:00:00Z'), sat)).toBe('12 Dec 2026');
    expect(practiceDayLabel(new Date('2026-12-11T06:00:00Z'), sat)).toBe('Friday');
  });

  it('writes a short visit date and time in Swiss time, labelled abroad', () => {
    // 23:30 UTC on 1 Dec = 00:30 on 2 Dec in Zurich.
    expect(formatVisitShort(new Date('2026-12-01T23:30:00Z'), false)).toBe('2 Dec 2026 at 00:30');
    expect(formatVisitShort(new Date('2026-12-01T23:30:00Z'), true)).toBe('2 Dec 2026 at 00:30 (Swiss time)');
  });

  it('writes the Swiss date as d MMM yyyy, across the DST switch', () => {
    expect(formatPracticeDate(new Date('2026-09-15T08:00:00Z'))).toBe('15 Sep 2026');
    // 29 Mar 2026: clocks go forward at 02:00 in Zurich.
    expect(formatPracticeDate(new Date('2026-03-28T23:30:00Z'))).toBe('29 Mar 2026');
    // 25 Oct 2026: clocks go back at 03:00; 23:30 UTC is already the 26th.
    expect(formatPracticeDate(new Date('2026-10-25T23:30:00Z'))).toBe('26 Oct 2026');
    expect(practiceDayLabel(new Date('2026-10-26T06:00:00Z'), new Date('2026-10-25T22:30:00Z'))).toBe('Tomorrow');
  });
});
